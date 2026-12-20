import type { FastifyPluginAsync } from 'fastify';
import { Decimal } from 'decimal.js';
import { SyncPushSchema } from '../../shared/schemas.js';

const userSyncLocks = new Map<string, Promise<unknown>>();

async function withUserSyncLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const prev = userSyncLocks.get(userId) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => gate);
  userSyncLocks.set(userId, chained);

  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (userSyncLocks.get(userId) === chained) {
      userSyncLocks.delete(userId);
    }
  }
}

function isIncomingNewerOrEqual(incoming: Date, existing: Date): boolean {
  return incoming.getTime() >= existing.getTime();
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === 'P2002'
  );
}

function toPositiveOrNull(val: string | number | null | undefined, decimals: number): string | null {
  if (val == null) return null;
  try {
    const d = new Decimal(val);
    if (!d.isFinite() || d.lte(0)) return null;
    return d.toFixed(decimals);
  } catch {
    return null;
  }
}

function toNonNegativeOrNull(val: string | number | null | undefined, decimals: number): string | null {
  if (val == null) return null;
  try {
    const d = new Decimal(val);
    if (!d.isFinite()) return null;
    return d.lt(0) ? new Decimal(0).toFixed(decimals) : d.toFixed(decimals);
  } catch {
    return null;
  }
}

function toNonNegative(val: string | number, decimals: number): string {
  try {
    const d = new Decimal(val);
    if (!d.isFinite() || d.lt(0)) return new Decimal(0).toFixed(decimals);
    return d.toFixed(decimals);
  } catch {
    return new Decimal(0).toFixed(decimals);
  }
}

function normalizePackagesUsed(item: {
  packagesUsed?: string | number | null;
  totalQuantity?: string | number | null;
  variantSize?: string | number | null;
}): string | null {
  if (item.packagesUsed == null) return null;
  try {
    const parsed = new Decimal(item.packagesUsed);
    if (parsed.isFinite() && parsed.gt(0)) {
      return parsed.toFixed(6);
    }
  } catch {
    // fallback below
  }
  if (item.totalQuantity != null && item.variantSize != null) {
    try {
      const qty = new Decimal(item.totalQuantity);
      const size = new Decimal(item.variantSize);
      if (qty.isFinite() && size.isFinite() && qty.gt(0) && size.gt(0)) {
        return qty.div(size).toFixed(6);
      }
    } catch {
      // ignore
    }
  }
  return '0.000000';
}

export const syncRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    '/sync/push',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const parsed = SyncPushSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: 'Lote de sincronización inválido', details: parsed.error.flatten() });
      }

      const userId = request.user.id;
      const payload = parsed.data;
      const prisma = fastify.prisma;

      const applied = {
        products: 0,
        productVariants: 0,
        crops: 0,
        applications: 0,
        investments: 0,
      };
      const skipped: Array<{ entityType: string; id: string; reason: string }> = [];

      await withUserSyncLock(userId, async () => {
        // Cachés por petición para reducir round-trips repetidos sobre WAN
        const productOwnerCache = new Map<string, { userId: string | null; unitType: string } | null>();
        const cropOwnerCache = new Map<string, string | null>();
        const appExistsCache = new Map<string, boolean>();
        const variantExistsCache = new Map<string, boolean>();

        const getProductInfo = async (id: string) => {
          if (productOwnerCache.has(id)) return productOwnerCache.get(id) ?? null;
          const row = await prisma.product.findUnique({
            where: { id },
            select: { userId: true, unitType: true },
          });
          const info = row ? { userId: row.userId, unitType: row.unitType } : null;
          productOwnerCache.set(id, info);
          return info;
        };

        const getCropOwner = async (id: string) => {
          if (cropOwnerCache.has(id)) return cropOwnerCache.get(id) ?? null;
          const row = await prisma.crop.findUnique({ where: { id }, select: { userId: true } });
          const owner = row?.userId ?? null;
          cropOwnerCache.set(id, owner);
          return owner;
        };

        const hasApplication = async (id: string) => {
          if (appExistsCache.has(id)) return appExistsCache.get(id) ?? false;
          const row = await prisma.application.findUnique({ where: { id }, select: { id: true } });
          const ok = Boolean(row);
          appExistsCache.set(id, ok);
          return ok;
        };

        const hasVariant = async (id: string) => {
          if (variantExistsCache.has(id)) return variantExistsCache.get(id) ?? false;
          const row = await prisma.productVariant.findUnique({ where: { id }, select: { id: true } });
          const ok = Boolean(row);
          variantExistsCache.set(id, ok);
          return ok;
        };

        // 1. Productos propios
        for (const item of payload.products) {
          try {
            const incomingUpdatedAt = new Date(item.updatedAt);
            const data = {
              name: item.name,
              category: item.category,
              unitType: item.unitType,
              activeIngredient: item.activeIngredient ?? null,
              recommendedDose: item.recommendedDose ?? null,
              isActive: item.isActive,
              updatedAt: incomingUpdatedAt,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            };

            const existing = await prisma.product.findUnique({ where: { id: item.id } });
            if (existing) {
              if (existing.userId !== userId) {
                skipped.push({ entityType: 'product', id: item.id, reason: 'forbidden_owner' });
                continue;
              }
              if (!isIncomingNewerOrEqual(incomingUpdatedAt, existing.updatedAt)) {
                skipped.push({ entityType: 'product', id: item.id, reason: 'stale' });
                continue;
              }
              await prisma.product.update({ where: { id: item.id }, data });
            } else {
              try {
                await prisma.product.create({
                  data: { id: item.id, userId, ...data, createdAt: new Date(item.createdAt) },
                });
              } catch (err) {
                if (!isUniqueViolation(err)) throw err;
                const raceRow = await prisma.product.findUnique({ where: { id: item.id } });
                if (!raceRow || raceRow.userId !== userId) {
                  skipped.push({ entityType: 'product', id: item.id, reason: 'forbidden_owner' });
                  continue;
                }
                if (!isIncomingNewerOrEqual(incomingUpdatedAt, raceRow.updatedAt)) {
                  skipped.push({ entityType: 'product', id: item.id, reason: 'stale' });
                  continue;
                }
                await prisma.product.update({ where: { id: item.id }, data });
              }
            }
            productOwnerCache.set(item.id, { userId, unitType: item.unitType });
            applied.products += 1;
          } catch (err) {
            request.log.error({ err, entityType: 'product', id: item.id }, 'Error sincronizando producto');
            skipped.push({ entityType: 'product', id: item.id, reason: 'db_error' });
          }
        }

        // 2. Variantes de productos propios
        for (const item of payload.productVariants) {
          try {
            const parentProduct = await getProductInfo(item.productId);
            if (!parentProduct || parentProduct.userId !== userId) {
              skipped.push({
                entityType: 'productVariant',
                id: item.id,
                reason: 'forbidden_parent_product',
              });
              continue;
            }

            const safeSize = toPositiveOrNull(item.sizeValue, 4);
            if (!safeSize) {
              skipped.push({
                entityType: 'productVariant',
                id: item.id,
                reason: 'invalid_size',
              });
              continue;
            }

            const incomingUpdatedAt = new Date(item.updatedAt);
            const data = {
              sku: item.sku ?? null,
              label: item.label,
              unitType: item.unitType ?? parentProduct.unitType,
              sizeValue: safeSize,
              pvpPrice: toNonNegativeOrNull(item.pvpPrice, 2),
              netPrice: toNonNegativeOrNull(item.netPrice, 2),
              referencePrice: toNonNegativeOrNull(item.referencePrice, 2),
              updatedAt: incomingUpdatedAt,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            };

            const existing = await prisma.productVariant.findUnique({ where: { id: item.id } });
            if (existing) {
              if (existing.productId !== item.productId) {
                skipped.push({
                  entityType: 'productVariant',
                  id: item.id,
                  reason: 'mismatch_product',
                });
                continue;
              }
              if (!isIncomingNewerOrEqual(incomingUpdatedAt, existing.updatedAt)) {
                skipped.push({ entityType: 'productVariant', id: item.id, reason: 'stale' });
                continue;
              }
              await prisma.productVariant.update({ where: { id: item.id }, data });
            } else {
              try {
                await prisma.productVariant.create({
                  data: {
                    id: item.id,
                    productId: item.productId,
                    ...data,
                    createdAt: new Date(item.createdAt),
                  },
                });
              } catch (err) {
                if (!isUniqueViolation(err)) throw err;
                const raceRow = await prisma.productVariant.findUnique({ where: { id: item.id } });
                if (!raceRow || raceRow.productId !== item.productId) {
                  skipped.push({
                    entityType: 'productVariant',
                    id: item.id,
                    reason: 'mismatch_product',
                  });
                  continue;
                }
                if (!isIncomingNewerOrEqual(incomingUpdatedAt, raceRow.updatedAt)) {
                  skipped.push({ entityType: 'productVariant', id: item.id, reason: 'stale' });
                  continue;
                }
                await prisma.productVariant.update({ where: { id: item.id }, data });
              }
            }
            variantExistsCache.set(item.id, true);
            applied.productVariants += 1;
          } catch (err) {
            request.log.error(
              { err, entityType: 'productVariant', id: item.id },
              'Error sincronizando variante'
            );
            skipped.push({ entityType: 'productVariant', id: item.id, reason: 'db_error' });
          }
        }

        // 3. Cultivos / Siembras
        for (const item of payload.crops) {
          try {
            const incomingUpdatedAt = new Date(item.updatedAt);
            const safeArea = toPositiveOrNull(item.areaValue, 4);
            const data = {
              name: item.name,
              projectType: item.projectType,
              location: item.location ?? null,
              latitude: item.latitude != null ? String(item.latitude) : null,
              longitude: item.longitude != null ? String(item.longitude) : null,
              cropType: item.cropType ?? null,
              areaValue: safeArea,
              areaUnit: safeArea ? item.areaUnit ?? null : null,
              status: item.status,
              startedAt: new Date(item.startedAt),
              updatedAt: incomingUpdatedAt,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            };

            const existing = await prisma.crop.findUnique({ where: { id: item.id } });
            if (existing) {
              if (existing.userId !== userId) {
                skipped.push({ entityType: 'crop', id: item.id, reason: 'forbidden_owner' });
                continue;
              }
              if (!isIncomingNewerOrEqual(incomingUpdatedAt, existing.updatedAt)) {
                skipped.push({ entityType: 'crop', id: item.id, reason: 'stale' });
                continue;
              }
              await prisma.crop.update({ where: { id: item.id }, data });
            } else {
              try {
                await prisma.crop.create({
                  data: { id: item.id, userId, ...data, createdAt: new Date(item.createdAt) },
                });
              } catch (err) {
                if (!isUniqueViolation(err)) throw err;
                const raceRow = await prisma.crop.findUnique({ where: { id: item.id } });
                if (!raceRow || raceRow.userId !== userId) {
                  skipped.push({ entityType: 'crop', id: item.id, reason: 'forbidden_owner' });
                  continue;
                }
                if (!isIncomingNewerOrEqual(incomingUpdatedAt, raceRow.updatedAt)) {
                  skipped.push({ entityType: 'crop', id: item.id, reason: 'stale' });
                  continue;
                }
                await prisma.crop.update({ where: { id: item.id }, data });
              }
            }
            cropOwnerCache.set(item.id, userId);
            applied.crops += 1;
          } catch (err) {
            request.log.error({ err, entityType: 'crop', id: item.id }, 'Error sincronizando siembra');
            skipped.push({ entityType: 'crop', id: item.id, reason: 'db_error' });
          }
        }

        // 4. Aplicaciones / Fumigaciones por tanques
        for (const item of payload.applications) {
          try {
            const cropOwner = await getCropOwner(item.cropId);
            if (cropOwner !== userId) {
              skipped.push({ entityType: 'application', id: item.id, reason: 'forbidden_crop' });
              continue;
            }

            const safeTanks = toPositiveOrNull(item.tanksCount, 2);
            const safeCap = toPositiveOrNull(item.tankCapacityLiters, 2);
            if (!safeTanks || !safeCap) {
              skipped.push({ entityType: 'application', id: item.id, reason: 'invalid_tanks' });
              continue;
            }

            const incomingUpdatedAt = new Date(item.updatedAt);
            const data = {
              cropId: item.cropId,
              title: item.title,
              tanksCount: safeTanks,
              tankCapacityLiters: safeCap,
              occurredAt: new Date(item.occurredAt),
              notes: item.notes ?? null,
              updatedAt: incomingUpdatedAt,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            };

            const existing = await prisma.application.findUnique({ where: { id: item.id } });
            if (existing) {
              if (existing.userId !== userId) {
                skipped.push({ entityType: 'application', id: item.id, reason: 'forbidden_owner' });
                continue;
              }
              if (!isIncomingNewerOrEqual(incomingUpdatedAt, existing.updatedAt)) {
                skipped.push({ entityType: 'application', id: item.id, reason: 'stale' });
                continue;
              }
              await prisma.application.update({ where: { id: item.id }, data });
            } else {
              try {
                await prisma.application.create({
                  data: { id: item.id, userId, ...data, createdAt: new Date(item.createdAt) },
                });
              } catch (err) {
                if (!isUniqueViolation(err)) throw err;
                const raceRow = await prisma.application.findUnique({ where: { id: item.id } });
                if (!raceRow || raceRow.userId !== userId) {
                  skipped.push({ entityType: 'application', id: item.id, reason: 'forbidden_owner' });
                  continue;
                }
                if (!isIncomingNewerOrEqual(incomingUpdatedAt, raceRow.updatedAt)) {
                  skipped.push({ entityType: 'application', id: item.id, reason: 'stale' });
                  continue;
                }
                await prisma.application.update({ where: { id: item.id }, data });
              }
            }
            appExistsCache.set(item.id, true);
            applied.applications += 1;
          } catch (err) {
            request.log.error(
              { err, entityType: 'application', id: item.id },
              'Error sincronizando aplicación'
            );
            skipped.push({ entityType: 'application', id: item.id, reason: 'db_error' });
          }
        }

        // 5. Inversiones
        for (const item of payload.investments) {
          try {
            const cropOwner = await getCropOwner(item.cropId);
            if (cropOwner !== userId) {
              skipped.push({ entityType: 'investment', id: item.id, reason: 'forbidden_crop' });
              continue;
            }

            const safeApplicationId =
              item.applicationId && (await hasApplication(item.applicationId))
                ? item.applicationId
                : null;
            const safeProductId =
              item.productId && (await getProductInfo(item.productId)) ? item.productId : null;
            const safeVariantId =
              item.productVariantId && (await hasVariant(item.productVariantId))
                ? item.productVariantId
                : null;

            const incomingUpdatedAt = new Date(item.updatedAt);
            const data = {
              cropId: item.cropId,
              applicationId: safeApplicationId,
              entryType: item.entryType,
              occurredAt: new Date(item.occurredAt),
              notes: item.notes ?? null,
              productId: safeProductId,
              productVariantId: safeVariantId,
              productNameSnapshot: item.productNameSnapshot ?? null,
              unitType: item.unitType ?? null,
              variantSize: toPositiveOrNull(item.variantSize, 4),
              unitPrice: toNonNegativeOrNull(item.unitPrice, 2),
              packagesUsed: normalizePackagesUsed(item),
              dosePerTank: toPositiveOrNull(item.dosePerTank, 4),
              totalQuantity: toPositiveOrNull(item.totalQuantity, 4),
              totalCost: toNonNegative(item.totalCost, 2),
              costPerUnit: toNonNegativeOrNull(item.costPerUnit, 6),
              customLabel: item.customLabel ?? null,
              updatedAt: incomingUpdatedAt,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            };

            const existing = await prisma.investment.findUnique({ where: { id: item.id } });
            if (existing) {
              if (existing.userId !== userId) {
                skipped.push({ entityType: 'investment', id: item.id, reason: 'forbidden_owner' });
                continue;
              }
              if (!isIncomingNewerOrEqual(incomingUpdatedAt, existing.updatedAt)) {
                skipped.push({ entityType: 'investment', id: item.id, reason: 'stale' });
                continue;
              }
              await prisma.investment.update({ where: { id: item.id }, data });
            } else {
              try {
                await prisma.investment.create({
                  data: { id: item.id, userId, ...data, createdAt: new Date(item.createdAt) },
                });
              } catch (err) {
                if (!isUniqueViolation(err)) throw err;
                const raceRow = await prisma.investment.findUnique({ where: { id: item.id } });
                if (!raceRow || raceRow.userId !== userId) {
                  skipped.push({ entityType: 'investment', id: item.id, reason: 'forbidden_owner' });
                  continue;
                }
                if (!isIncomingNewerOrEqual(incomingUpdatedAt, raceRow.updatedAt)) {
                  skipped.push({ entityType: 'investment', id: item.id, reason: 'stale' });
                  continue;
                }
                await prisma.investment.update({ where: { id: item.id }, data });
              }
            }
            applied.investments += 1;
          } catch (err) {
            request.log.error(
              { err, entityType: 'investment', id: item.id },
              'Error sincronizando inversión'
            );
            skipped.push({ entityType: 'investment', id: item.id, reason: 'db_error' });
          }
        }
      });

      return {
        applied,
        skipped,
        serverTime: new Date().toISOString(),
      };
    }
  );

  fastify.get<{ Querystring: { since?: string } }>(
    '/sync/pull',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const sinceRaw = request.query.since;
      const since = sinceRaw ? new Date(sinceRaw) : null;
      if (sinceRaw && (!since || Number.isNaN(since.getTime()))) {
        return reply.code(400).send({ error: 'Parámetro since inválido (ISO-8601 requerido)' });
      }

      const userId = request.user.id;
      const serverTime = new Date().toISOString();

      const [products, productVariants, crops, applications, investments] = await Promise.all([
        fastify.prisma.product.findMany({
          where: { userId, ...(since ? { updatedAt: { gt: since } } : {}) },
          orderBy: { updatedAt: 'asc' },
        }),
        fastify.prisma.productVariant.findMany({
          where: { product: { userId }, ...(since ? { updatedAt: { gt: since } } : {}) },
          orderBy: { updatedAt: 'asc' },
        }),
        fastify.prisma.crop.findMany({
          where: { userId, ...(since ? { updatedAt: { gt: since } } : {}) },
          orderBy: { updatedAt: 'asc' },
        }),
        fastify.prisma.application.findMany({
          where: { userId, ...(since ? { updatedAt: { gt: since } } : {}) },
          orderBy: { updatedAt: 'asc' },
        }),
        fastify.prisma.investment.findMany({
          where: { userId, ...(since ? { updatedAt: { gt: since } } : {}) },
          orderBy: { updatedAt: 'asc' },
        }),
      ]);

      return {
        serverTime,
        products,
        productVariants,
        crops,
        applications,
        investments,
      };
    }
  );
};

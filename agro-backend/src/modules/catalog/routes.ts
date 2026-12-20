import crypto from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import {
  CreateProductSchema,
  CreateVariantSchema,
  UpdateProductSchema,
} from '../../shared/schemas.js';
import { ensureUserProfile } from '../../shared/profile.js';

function parseSinceQuery(since?: string): Date | null {
  if (!since) return null;
  const date = new Date(since);
  return Number.isNaN(date.getTime()) ? null : date;
}

export const catalogRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get<{ Querystring: { since?: string } }>(
    '/catalog/sync',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const sinceRaw = request.query.since;
      const since = parseSinceQuery(sinceRaw);
      if (sinceRaw && !since) {
        return reply.code(400).send({ error: 'Parámetro since inválido (ISO-8601 requerido)' });
      }

      const serverTime = new Date().toISOString();
      const userId = request.user.id;

      const products = await fastify.prisma.product.findMany({
        where: {
          OR: [{ userId: null }, { userId }],
          ...(since ? { updatedAt: { gt: since } } : {}),
        },
        orderBy: { updatedAt: 'asc' },
      });

      const variants = await fastify.prisma.productVariant.findMany({
        where: {
          product: {
            OR: [{ userId: null }, { userId }],
          },
          ...(since ? { updatedAt: { gt: since } } : {}),
        },
        orderBy: { updatedAt: 'asc' },
      });

      return {
        serverTime,
        products,
        productVariants: variants,
      };
    }
  );

  fastify.post('/products', { preHandler: [fastify.authenticate, fastify.requireApproved] }, async (request, reply) => {
    const parsed = CreateProductSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }

    await ensureUserProfile(fastify.prisma, request.user);

    const { id, name, category, unitType, activeIngredient, recommendedDose, variants } = parsed.data;
    const productId = id ?? crypto.randomUUID();

    const created = await fastify.prisma.product.create({
      data: {
        id: productId,
        userId: request.user.id,
        name,
        category,
        unitType,
        activeIngredient: activeIngredient ?? null,
        recommendedDose: recommendedDose ?? null,
        variants: variants?.length
          ? {
              create: variants.map((v) => ({
                id: v.id ?? crypto.randomUUID(),
                sku: v.sku ?? null,
                label: v.label,
                unitType: v.unitType ?? unitType,
                sizeValue: String(v.sizeValue),
                pvpPrice: v.pvpPrice != null ? String(v.pvpPrice) : null,
                netPrice: v.netPrice != null ? String(v.netPrice) : null,
                referencePrice: v.referencePrice != null ? String(v.referencePrice) : null,
              })),
            }
          : undefined,
      },
      include: { variants: true },
    });

    return reply.code(201).send({ product: created });
  });

  fastify.patch<{ Params: { id: string } }>(
    '/products/:id',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const parsed = UpdateProductSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Datos inválidos', details: parsed.error.flatten() });
      }

      const existing = await fastify.prisma.product.findUnique({
        where: { id: request.params.id },
      });

      if (!existing || existing.deletedAt) {
        return reply.code(404).send({ error: 'Producto no encontrado' });
      }
      if (existing.userId !== request.user.id) {
        return reply.code(403).send({ error: 'Solo puedes editar tus propios productos' });
      }

      const updated = await fastify.prisma.product.update({
        where: { id: existing.id },
        data: parsed.data,
        include: { variants: { where: { deletedAt: null } } },
      });

      return { product: updated };
    }
  );

  fastify.post<{ Params: { id: string } }>(
    '/products/:id/variants',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const parsed = CreateVariantSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Datos inválidos', details: parsed.error.flatten() });
      }

      const product = await fastify.prisma.product.findUnique({
        where: { id: request.params.id },
      });

      if (!product || product.deletedAt) {
        return reply.code(404).send({ error: 'Producto no encontrado' });
      }
      if (product.userId !== request.user.id) {
        return reply.code(403).send({
          error: 'Solo puedes agregar presentaciones a tus propios productos',
        });
      }

      const variant = await fastify.prisma.productVariant.create({
        data: {
          id: parsed.data.id ?? crypto.randomUUID(),
          productId: product.id,
          sku: parsed.data.sku ?? null,
          label: parsed.data.label,
          unitType: parsed.data.unitType ?? product.unitType,
          sizeValue: String(parsed.data.sizeValue),
          pvpPrice: parsed.data.pvpPrice != null ? String(parsed.data.pvpPrice) : null,
          netPrice: parsed.data.netPrice != null ? String(parsed.data.netPrice) : null,
          referencePrice:
            parsed.data.referencePrice != null ? String(parsed.data.referencePrice) : null,
        },
      });

      return reply.code(201).send({ variant });
    }
  );
};

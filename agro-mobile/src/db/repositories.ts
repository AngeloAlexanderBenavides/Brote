import { Decimal } from 'decimal.js';
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from './client';
import { LP_AGRICOLA_CATALOG } from './defaultCatalog';
import {
  applications,
  crops,
  investments,
  productVariants,
  products,
  syncMeta,
  syncQueue,
} from './schema';
import type {
  ServerApplication,
  ServerCrop,
  ServerInvestment,
  ServerProduct,
  ServerProductVariant,
  SyncPullResponse,
  SyncPushPayload,
} from '../lib/api';
import {
  calculateProductCuadre,
  calculateTankProductCuadre,
  type UnitType,
} from '../lib/cuadre';
import { generateUuid } from '../lib/uuid';

export type ProductRow = typeof products.$inferSelect;
export type ProductVariantRow = typeof productVariants.$inferSelect;
export type CropRow = typeof crops.$inferSelect;
export type ApplicationRow = typeof applications.$inferSelect;
export type InvestmentRow = typeof investments.$inferSelect;
export type SyncQueueRow = typeof syncQueue.$inferSelect;

export interface ProductWithVariants extends ProductRow {
  variants: ProductVariantRow[];
}

export interface CropWithTotals extends CropRow {
  totalInvested: string;
  investmentCount: number;
  tanksTotal: string;
}

export interface ApplicationWithInvestments extends ApplicationRow {
  investments: InvestmentRow[];
  totalCost: string;
}

export type SyncEntityType =
  | 'product'
  | 'product_variant'
  | 'crop'
  | 'application'
  | 'investment';

function enqueueSync(
  entityType: SyncEntityType,
  entityId: string,
  operation: 'upsert' | 'delete',
  payload: Record<string, unknown>
): void {
  const now = new Date().toISOString();
  db.insert(syncQueue)
    .values({
      id: generateUuid(),
      entityType,
      entityId,
      operation,
      payloadJson: JSON.stringify(payload),
      status: 'pending',
      retryCount: 0,
      lastError: null,
      createdAt: now,
    })
    .run();
}

export function getSyncMeta(key: string): string | null {
  const row = db.select().from(syncMeta).where(eq(syncMeta.key, key)).get();
  return row?.value ?? null;
}

export function setSyncMeta(key: string, value: string): void {
  db.insert(syncMeta)
    .values({ key, value })
    .onConflictDoUpdate({
      target: syncMeta.key,
      set: { value },
    })
    .run();
}

export function getPendingSyncCount(): number {
  const row = db
    .select({ count: sql<number>`count(*)` })
    .from(syncQueue)
    .where(or(eq(syncQueue.status, 'pending'), eq(syncQueue.status, 'failed')))
    .get();
  return Number(row?.count ?? 0);
}

/**
 * Siembra de forma local e idempotente el catálogo real LP AGRICOLA (225 productos / 535 variantes).
 * Reemplaza los antiguos 10 productos de prueba si todavía están presentes.
 */
export function ensureFallbackCatalogIfEmpty(): void {
  const version = getSyncMeta('lp_catalog_version');
  if (version === 'lp-2026-12-v1') return;

  const legacyDummyIds = Array.from(
    { length: 10 },
    (_, i) => `11111111-1111-4111-8111-${String(i + 1).padStart(12, '0')}`
  );

  // Eliminar productos dummy antiguos que no estén referenciados por inversiones
  for (const legacyId of legacyDummyIds) {
    const used = db
      .select({ count: sql<number>`count(*)` })
      .from(investments)
      .where(eq(investments.productId, legacyId))
      .get();
    if (Number(used?.count ?? 0) === 0) {
      db.delete(products).where(eq(products.id, legacyId)).run();
    }
  }

  const epochIso = '2026-12-01T00:00:00.000Z';
  for (const prod of LP_AGRICOLA_CATALOG) {
    db.insert(products)
      .values({
        id: prod.id,
        userId: null,
        name: prod.name,
        category: prod.category,
        unitType: prod.unitType,
        activeIngredient: prod.activeIngredient,
        recommendedDose: prod.recommendedDose,
        isActive: true,
        createdAt: epochIso,
        updatedAt: epochIso,
        deletedAt: null,
      })
      .onConflictDoUpdate({
        target: products.id,
        set: {
          name: prod.name,
          category: prod.category,
          unitType: prod.unitType,
          activeIngredient: prod.activeIngredient,
          recommendedDose: prod.recommendedDose,
          isActive: true,
          deletedAt: null,
        },
      })
      .run();

    for (const v of prod.variants) {
      db.insert(productVariants)
        .values({
          id: v.id,
          productId: prod.id,
          sku: v.sku,
          label: v.label,
          unitType: v.unitType,
          sizeValue: v.sizeValue,
          pvpPrice: v.pvpPrice,
          netPrice: v.netPrice,
          referencePrice: v.referencePrice,
          createdAt: epochIso,
          updatedAt: epochIso,
          deletedAt: null,
        })
        .onConflictDoUpdate({
          target: productVariants.id,
          set: {
            sku: v.sku,
            label: v.label,
            unitType: v.unitType,
            sizeValue: v.sizeValue,
            pvpPrice: v.pvpPrice,
            netPrice: v.netPrice,
            referencePrice: v.referencePrice,
            deletedAt: null,
          },
        })
        .run();
    }
  }

  setSyncMeta('lp_catalog_version', 'lp-2026-12-v1');
}

function upsertProductFromServer(p: ServerProduct): void {
  db.insert(products)
    .values({
      id: p.id,
      userId: p.userId ?? null,
      name: p.name,
      category: p.category,
      unitType: p.unitType,
      activeIngredient: p.activeIngredient ?? null,
      recommendedDose: p.recommendedDose ?? null,
      isActive: p.isActive,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      deletedAt: p.deletedAt ?? null,
    })
    .onConflictDoUpdate({
      target: products.id,
      set: {
        userId: p.userId ?? null,
        name: p.name,
        category: p.category,
        unitType: p.unitType,
        activeIngredient: p.activeIngredient ?? null,
        recommendedDose: p.recommendedDose ?? null,
        isActive: p.isActive,
        updatedAt: p.updatedAt,
        deletedAt: p.deletedAt ?? null,
      },
    })
    .run();
}

function upsertVariantFromServer(v: ServerProductVariant): void {
  db.insert(productVariants)
    .values({
      id: v.id,
      productId: v.productId,
      sku: v.sku ?? null,
      label: v.label,
      unitType: v.unitType ?? null,
      sizeValue: String(v.sizeValue),
      pvpPrice: v.pvpPrice != null ? String(v.pvpPrice) : null,
      netPrice: v.netPrice != null ? String(v.netPrice) : null,
      referencePrice: v.referencePrice != null ? String(v.referencePrice) : null,
      createdAt: v.createdAt,
      updatedAt: v.updatedAt,
      deletedAt: v.deletedAt ?? null,
    })
    .onConflictDoUpdate({
      target: productVariants.id,
      set: {
        sku: v.sku ?? null,
        label: v.label,
        unitType: v.unitType ?? null,
        sizeValue: String(v.sizeValue),
        pvpPrice: v.pvpPrice != null ? String(v.pvpPrice) : null,
        netPrice: v.netPrice != null ? String(v.netPrice) : null,
        referencePrice: v.referencePrice != null ? String(v.referencePrice) : null,
        updatedAt: v.updatedAt,
        deletedAt: v.deletedAt ?? null,
      },
    })
    .run();
}

function upsertCropFromServer(c: ServerCrop): void {
  db.insert(crops)
    .values({
      id: c.id,
      userId: c.userId,
      name: c.name,
      projectType: c.projectType ?? 'siembra',
      location: c.location ?? null,
      latitude: c.latitude != null ? String(c.latitude) : null,
      longitude: c.longitude != null ? String(c.longitude) : null,
      cropType: c.cropType ?? null,
      areaValue: c.areaValue != null ? String(c.areaValue) : null,
      areaUnit: c.areaUnit ?? null,
      status: c.status,
      startedAt: c.startedAt,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      deletedAt: c.deletedAt ?? null,
    })
    .onConflictDoUpdate({
      target: crops.id,
      set: {
        name: c.name,
        projectType: c.projectType ?? 'siembra',
        location: c.location ?? null,
        latitude: c.latitude != null ? String(c.latitude) : null,
        longitude: c.longitude != null ? String(c.longitude) : null,
        cropType: c.cropType ?? null,
        areaValue: c.areaValue != null ? String(c.areaValue) : null,
        areaUnit: c.areaUnit ?? null,
        status: c.status,
        startedAt: c.startedAt,
        updatedAt: c.updatedAt,
        deletedAt: c.deletedAt ?? null,
      },
    })
    .run();
}

function upsertApplicationFromServer(a: ServerApplication): void {
  db.insert(applications)
    .values({
      id: a.id,
      cropId: a.cropId,
      userId: a.userId,
      title: a.title,
      tanksCount: String(a.tanksCount),
      tankCapacityLiters: String(a.tankCapacityLiters),
      occurredAt: a.occurredAt,
      notes: a.notes ?? null,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      deletedAt: a.deletedAt ?? null,
    })
    .onConflictDoUpdate({
      target: applications.id,
      set: {
        cropId: a.cropId,
        title: a.title,
        tanksCount: String(a.tanksCount),
        tankCapacityLiters: String(a.tankCapacityLiters),
        occurredAt: a.occurredAt,
        notes: a.notes ?? null,
        updatedAt: a.updatedAt,
        deletedAt: a.deletedAt ?? null,
      },
    })
    .run();
}

function upsertInvestmentFromServer(i: ServerInvestment): void {
  db.insert(investments)
    .values({
      id: i.id,
      cropId: i.cropId,
      userId: i.userId,
      applicationId: i.applicationId ?? null,
      entryType: i.entryType,
      occurredAt: i.occurredAt,
      notes: i.notes ?? null,
      productId: i.productId ?? null,
      productVariantId: i.productVariantId ?? null,
      productNameSnapshot: i.productNameSnapshot ?? null,
      unitType: i.unitType ?? null,
      variantSize: i.variantSize != null ? String(i.variantSize) : null,
      unitPrice: i.unitPrice != null ? String(i.unitPrice) : null,
      packagesUsed: i.packagesUsed != null ? String(i.packagesUsed) : null,
      dosePerTank: i.dosePerTank != null ? String(i.dosePerTank) : null,
      totalQuantity: i.totalQuantity != null ? String(i.totalQuantity) : null,
      totalCost: String(i.totalCost),
      costPerUnit: i.costPerUnit != null ? String(i.costPerUnit) : null,
      customLabel: i.customLabel ?? null,
      createdAt: i.createdAt,
      updatedAt: i.updatedAt,
      deletedAt: i.deletedAt ?? null,
    })
    .onConflictDoUpdate({
      target: investments.id,
      set: {
        cropId: i.cropId,
        applicationId: i.applicationId ?? null,
        entryType: i.entryType,
        occurredAt: i.occurredAt,
        notes: i.notes ?? null,
        productId: i.productId ?? null,
        productVariantId: i.productVariantId ?? null,
        productNameSnapshot: i.productNameSnapshot ?? null,
        unitType: i.unitType ?? null,
        variantSize: i.variantSize != null ? String(i.variantSize) : null,
        unitPrice: i.unitPrice != null ? String(i.unitPrice) : null,
        packagesUsed: i.packagesUsed != null ? String(i.packagesUsed) : null,
        dosePerTank: i.dosePerTank != null ? String(i.dosePerTank) : null,
        totalQuantity: i.totalQuantity != null ? String(i.totalQuantity) : null,
        totalCost: String(i.totalCost),
        costPerUnit: i.costPerUnit != null ? String(i.costPerUnit) : null,
        customLabel: i.customLabel ?? null,
        updatedAt: i.updatedAt,
        deletedAt: i.deletedAt ?? null,
      },
    })
    .run();
}

export function upsertCatalogFromServer(
  serverProducts: ServerProduct[],
  serverVariants: ServerProductVariant[],
  serverTime: string
): void {
  for (const p of serverProducts) upsertProductFromServer(p);
  for (const v of serverVariants) upsertVariantFromServer(v);
  setSyncMeta('last_catalog_sync_at', serverTime);
}

export function applyPullFromServer(pull: SyncPullResponse): void {
  for (const p of pull.products) upsertProductFromServer(p);
  for (const v of pull.productVariants) upsertVariantFromServer(v);
  for (const c of pull.crops) upsertCropFromServer(c);
  for (const a of pull.applications) upsertApplicationFromServer(a);
  for (const i of pull.investments) upsertInvestmentFromServer(i);
  setSyncMeta('last_user_pull_at', pull.serverTime);
}

export function getPendingSyncBatch(): { queueIds: string[]; payload: SyncPushPayload } {
  const rows = db
    .select()
    .from(syncQueue)
    .where(or(eq(syncQueue.status, 'pending'), eq(syncQueue.status, 'failed')))
    .orderBy(syncQueue.createdAt)
    .all();

  const latestByKey = new Map<string, { entityType: SyncEntityType; data: Record<string, unknown> }>();
  const queueIds: string[] = [];

  for (const row of rows) {
    queueIds.push(row.id);
    const data = JSON.parse(row.payloadJson) as Record<string, unknown>;
    latestByKey.set(`${row.entityType}:${row.entityId}`, {
      entityType: row.entityType as SyncEntityType,
      data,
    });
  }

  const payload: SyncPushPayload = {
    products: [],
    productVariants: [],
    crops: [],
    applications: [],
    investments: [],
  };

  for (const entry of latestByKey.values()) {
    if (entry.entityType === 'product') payload.products.push(entry.data);
    else if (entry.entityType === 'product_variant') payload.productVariants.push(entry.data);
    else if (entry.entityType === 'crop') payload.crops.push(entry.data);
    else if (entry.entityType === 'application') payload.applications.push(entry.data);
    else if (entry.entityType === 'investment') payload.investments.push(entry.data);
  }

  return { queueIds, payload };
}

export function markSyncItemsDone(queueIds: string[]): void {
  if (queueIds.length === 0) return;
  db.delete(syncQueue).where(inArray(syncQueue.id, queueIds)).run();
}

export function markSyncItemsFailed(queueIds: string[], errorMessage: string): void {
  if (queueIds.length === 0) return;
  db.update(syncQueue)
    .set({
      status: 'failed',
      lastError: errorMessage.slice(0, 300),
      retryCount: sql`${syncQueue.retryCount} + 1`,
    })
    .where(inArray(syncQueue.id, queueIds))
    .run();
}

export function getProductCategoryMap(): Map<string, string> {
  const rows = db.select({ id: products.id, category: products.category }).from(products).all();
  const map = new Map<string, string>();
  for (const r of rows) map.set(r.id, r.category);
  return map;
}

export function listCatalogProducts(params?: {
  search?: string;
  unitType?: 'all' | UnitType;
  category?: string;
  onlyCustom?: boolean;
  userId?: string;
}): ProductWithVariants[] {
  const userId = params?.userId;
  const rows = db
    .select()
    .from(products)
    .where(
      and(
        isNull(products.deletedAt),
        userId ? or(isNull(products.userId), eq(products.userId, userId)) : isNull(products.userId)
      )
    )
    .all();

  const variantRows = db
    .select()
    .from(productVariants)
    .where(isNull(productVariants.deletedAt))
    .all();

  const variantsByProduct = new Map<string, ProductVariantRow[]>();
  for (const v of variantRows) {
    const list = variantsByProduct.get(v.productId) ?? [];
    list.push(v);
    variantsByProduct.set(v.productId, list);
  }

  const searchTerm = (params?.search ?? '').trim().toLowerCase();
  const unitFilter = params?.unitType ?? 'all';
  const categoryFilter = params?.category ?? 'all';
  const onlyCustom = Boolean(params?.onlyCustom);

  return rows
    .filter((p) => {
      if (unitFilter !== 'all' && p.unitType !== unitFilter) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (onlyCustom && !p.userId) return false;
      if (searchTerm) {
        const hay = `${p.name} ${p.activeIngredient ?? ''} ${p.category}`.toLowerCase();
        if (!hay.includes(searchTerm)) return false;
      }
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    .map((p) => ({
      ...p,
      variants: (variantsByProduct.get(p.id) ?? []).sort(
        (va, vb) => Number(va.sizeValue) - Number(vb.sizeValue)
      ),
    }));
}

export function createCustomProductWithVariant(
  userId: string,
  input: {
    name: string;
    category: string;
    unitType: UnitType;
    variantLabel: string;
    sizeValue: string;
    referencePrice?: string | null;
    activeIngredient?: string | null;
    recommendedDose?: string | null;
  }
): { product: ProductRow; variant: ProductVariantRow } {
  const now = new Date().toISOString();
  const productId = generateUuid();
  const variantId = generateUuid();

  const sizeDec = new Decimal(input.sizeValue);
  if (!sizeDec.isFinite() || sizeDec.lte(0)) {
    throw new Error('El tamaño de presentación debe ser mayor a 0');
  }

  let refPriceFormatted: string | null = null;
  if (input.referencePrice && input.referencePrice.trim() !== '') {
    const priceDec = new Decimal(input.referencePrice.trim());
    if (!priceDec.isFinite() || priceDec.lt(0)) {
      throw new Error('El precio de referencia no puede ser negativo');
    }
    refPriceFormatted = priceDec.toFixed(2);
  }

  const productRow: ProductRow = {
    id: productId,
    userId,
    name: input.name.trim(),
    category: input.category,
    unitType: input.unitType,
    activeIngredient: input.activeIngredient?.trim() || null,
    recommendedDose: input.recommendedDose?.trim() || null,
    isActive: true,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  const variantRow: ProductVariantRow = {
    id: variantId,
    productId,
    sku: null,
    label: input.variantLabel.trim() || `Presentación ${sizeDec.toFixed(0)} ${input.unitType}`,
    unitType: input.unitType,
    sizeValue: sizeDec.toFixed(4),
    pvpPrice: refPriceFormatted,
    netPrice: null,
    referencePrice: refPriceFormatted,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  db.insert(products).values(productRow).run();
  db.insert(productVariants).values(variantRow).run();

  enqueueSync('product', productId, 'upsert', productRow);
  enqueueSync('product_variant', variantId, 'upsert', variantRow);

  return { product: productRow, variant: variantRow };
}

export function addVariantToProduct(
  productId: string,
  input: {
    label: string;
    unitType?: UnitType;
    sizeValue: string;
    referencePrice?: string | null;
  }
): ProductVariantRow {
  const now = new Date().toISOString();
  const sizeDec = new Decimal(input.sizeValue);
  if (!sizeDec.isFinite() || sizeDec.lte(0)) {
    throw new Error('El tamaño debe ser mayor a 0');
  }

  let refPriceFormatted: string | null = null;
  if (input.referencePrice && input.referencePrice.trim() !== '') {
    const priceDec = new Decimal(input.referencePrice.trim());
    if (!priceDec.isFinite() || priceDec.lt(0)) {
      throw new Error('El precio de referencia no puede ser negativo');
    }
    refPriceFormatted = priceDec.toFixed(2);
  }

  const variantRow: ProductVariantRow = {
    id: generateUuid(),
    productId,
    sku: null,
    label: input.label.trim(),
    unitType: input.unitType ?? 'ml',
    sizeValue: sizeDec.toFixed(4),
    pvpPrice: refPriceFormatted,
    netPrice: null,
    referencePrice: refPriceFormatted,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  db.insert(productVariants).values(variantRow).run();
  enqueueSync('product_variant', variantRow.id, 'upsert', variantRow);

  return variantRow;
}

export function listCropsWithTotals(userId: string): CropWithTotals[] {
  const cropRows = db
    .select()
    .from(crops)
    .where(and(eq(crops.userId, userId), isNull(crops.deletedAt)))
    .orderBy(desc(crops.updatedAt))
    .all();

  const invRows = db
    .select()
    .from(investments)
    .where(and(eq(investments.userId, userId), isNull(investments.deletedAt)))
    .all();

  const appRows = db
    .select()
    .from(applications)
    .where(and(eq(applications.userId, userId), isNull(applications.deletedAt)))
    .all();

  const totalsMap = new Map<string, { sum: Decimal; count: number }>();
  for (const inv of invRows) {
    const current = totalsMap.get(inv.cropId) ?? { sum: new Decimal(0), count: 0 };
    current.sum = current.sum.plus(new Decimal(inv.totalCost));
    current.count += 1;
    totalsMap.set(inv.cropId, current);
  }

  const tanksMap = new Map<string, Decimal>();
  for (const app of appRows) {
    const current = tanksMap.get(app.cropId) ?? new Decimal(0);
    tanksMap.set(app.cropId, current.plus(new Decimal(app.tanksCount)));
  }

  return cropRows.map((c) => {
    const totals = totalsMap.get(c.id);
    const tanks = tanksMap.get(c.id) ?? new Decimal(0);
    return {
      ...c,
      totalInvested: (totals?.sum ?? new Decimal(0)).toFixed(2),
      investmentCount: totals?.count ?? 0,
      tanksTotal: tanks.toFixed(2),
    };
  });
}

export function getCropById(cropId: string, userId: string): CropRow | null {
  const row = db
    .select()
    .from(crops)
    .where(and(eq(crops.id, cropId), eq(crops.userId, userId), isNull(crops.deletedAt)))
    .get();
  return row ?? null;
}

export function createCrop(
  userId: string,
  input: {
    name: string;
    projectType?: 'siembra' | 'lote' | 'invernadero' | 'proyecto' | 'otro';
    location?: string | null;
    latitude?: string | null;
    longitude?: string | null;
    cropType?: string | null;
    areaValue?: string | null;
    areaUnit?: 'ha' | 'm2' | null;
  }
): CropRow {
  const now = new Date().toISOString();
  let formattedArea: string | null = null;
  if (input.areaValue && input.areaValue.trim() !== '') {
    const areaDec = new Decimal(input.areaValue.trim());
    if (!areaDec.isFinite() || areaDec.lte(0)) {
      throw new Error('El área debe ser mayor a 0');
    }
    formattedArea = areaDec.toFixed(4);
  }

  const row: CropRow = {
    id: generateUuid(),
    userId,
    name: input.name.trim(),
    projectType: input.projectType ?? 'siembra',
    location: input.location?.trim() || null,
    latitude: input.latitude?.trim() || null,
    longitude: input.longitude?.trim() || null,
    cropType: input.cropType?.trim() || null,
    areaValue: formattedArea,
    areaUnit: formattedArea ? input.areaUnit ?? 'ha' : null,
    status: 'active',
    startedAt: now,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  db.insert(crops).values(row).run();
  enqueueSync('crop', row.id, 'upsert', row);
  return row;
}

export function updateCropLocation(
  userId: string,
  cropId: string,
  input: {
    latitude: string;
    longitude: string;
    location?: string | null;
  }
): CropRow | null {
  const existing = getCropById(cropId, userId);
  if (!existing) return null;

  const now = new Date().toISOString();
  const nextLocation =
    input.location && input.location.trim()
      ? input.location.trim()
      : existing.location;

  const updated: CropRow = {
    ...existing,
    latitude: input.latitude.trim(),
    longitude: input.longitude.trim(),
    location: nextLocation,
    updatedAt: now,
  };

  db.update(crops)
    .set({
      latitude: updated.latitude,
      longitude: updated.longitude,
      location: updated.location,
      updatedAt: updated.updatedAt,
    })
    .where(and(eq(crops.id, cropId), eq(crops.userId, userId)))
    .run();

  enqueueSync('crop', cropId, 'upsert', updated);
  return updated;
}

export function softDeleteCrop(userId: string, cropId: string): void {
  const now = new Date().toISOString();
  const existing = getCropById(cropId, userId);
  if (!existing) return;

  db.update(crops)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(eq(crops.id, cropId), eq(crops.userId, userId)))
    .run();

  enqueueSync('crop', cropId, 'delete', { ...existing, deletedAt: now, updatedAt: now });
}

export function listCropApplications(
  cropId: string,
  userId: string
): ApplicationWithInvestments[] {
  const appRows = db
    .select()
    .from(applications)
    .where(
      and(
        eq(applications.cropId, cropId),
        eq(applications.userId, userId),
        isNull(applications.deletedAt)
      )
    )
    .orderBy(desc(applications.occurredAt))
    .all();

  const invRows = db
    .select()
    .from(investments)
    .where(
      and(
        eq(investments.cropId, cropId),
        eq(investments.userId, userId),
        isNull(investments.deletedAt)
      )
    )
    .all();

  const byApp = new Map<string, InvestmentRow[]>();
  for (const inv of invRows) {
    if (!inv.applicationId) continue;
    const list = byApp.get(inv.applicationId) ?? [];
    list.push(inv);
    byApp.set(inv.applicationId, list);
  }

  return appRows.map((a) => {
    const items = byApp.get(a.id) ?? [];
    const total = items.reduce((acc, i) => acc.plus(new Decimal(i.totalCost)), new Decimal(0));
    return {
      ...a,
      investments: items,
      totalCost: total.toFixed(2),
    };
  });
}

export function listRecentUsedProductIds(userId: string, limit = 8): string[] {
  const rows = db
    .select({ productId: investments.productId, occurredAt: investments.occurredAt })
    .from(investments)
    .where(and(eq(investments.userId, userId), isNull(investments.deletedAt)))
    .orderBy(desc(investments.occurredAt))
    .all();

  const seen = new Set<string>();
  const result: string[] = [];
  for (const row of rows) {
    if (!row.productId || seen.has(row.productId)) continue;
    seen.add(row.productId);
    result.push(row.productId);
    if (result.length >= limit) break;
  }
  return result;
}

export interface TankApplicationItemInput {
  productId: string | null;
  productVariantId: string | null;
  productNameSnapshot: string;
  unitType: UnitType;
  variantSize: string;
  unitPrice: string;
  inputMode: 'per_tank' | 'total' | 'packages';
  value: string;
  notes?: string | null;
}

export function createTankApplication(
  userId: string,
  cropId: string,
  input: {
    title: string;
    tanksCount: string;
    tankCapacityLiters: string;
    notes?: string | null;
    items: TankApplicationItemInput[];
  }
): { application: ApplicationRow; investments: InvestmentRow[] } {
  const tanksDec = new Decimal(input.tanksCount);
  if (!tanksDec.isFinite() || tanksDec.lte(0)) {
    throw new Error('El número de tanques debe ser mayor a 0');
  }
  const capDec = new Decimal(input.tankCapacityLiters || '200');
  if (!capDec.isFinite() || capDec.lte(0)) {
    throw new Error('La capacidad del tanque debe ser mayor a 0');
  }
  if (input.items.length === 0) {
    throw new Error('Agrega al menos un producto a la mezcla');
  }

  const now = new Date().toISOString();
  const applicationId = generateUuid();

  const appRow: ApplicationRow = {
    id: applicationId,
    cropId,
    userId,
    title: input.title.trim() || `Fumigación (${tanksDec.toFixed(1)} tanques)`,
    tanksCount: tanksDec.toFixed(2),
    tankCapacityLiters: capDec.toFixed(2),
    occurredAt: now,
    notes: input.notes?.trim() || null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  const createdInvestments: InvestmentRow[] = [];

  for (const item of input.items) {
    const cuadre = calculateTankProductCuadre(
      item.inputMode === 'per_tank'
        ? {
            inputMode: 'per_tank',
            tanksCount: tanksDec.toString(),
            variantSize: item.variantSize,
            unitPrice: item.unitPrice,
            dosePerTank: item.value,
          }
        : item.inputMode === 'packages'
          ? {
              inputMode: 'packages',
              tanksCount: tanksDec.toString(),
              variantSize: item.variantSize,
              unitPrice: item.unitPrice,
              packagesUsed: item.value,
            }
          : {
              inputMode: 'total',
              tanksCount: tanksDec.toString(),
              variantSize: item.variantSize,
              unitPrice: item.unitPrice,
              totalQuantity: item.value,
            }
    );

    createdInvestments.push({
      id: generateUuid(),
      cropId,
      userId,
      applicationId,
      entryType: 'product',
      occurredAt: now,
      notes: item.notes?.trim() || null,
      productId: item.productId,
      productVariantId: item.productVariantId,
      productNameSnapshot: item.productNameSnapshot.trim(),
      unitType: item.unitType,
      variantSize: cuadre.variantSize,
      unitPrice: cuadre.unitPrice,
      packagesUsed: cuadre.packagesUsed,
      dosePerTank: cuadre.dosePerTank,
      totalQuantity: cuadre.totalQuantity,
      totalCost: cuadre.totalCost,
      costPerUnit: cuadre.costPerUnit,
      customLabel: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
  }

  db.insert(applications).values(appRow).run();
  enqueueSync('application', appRow.id, 'upsert', appRow);

  for (const inv of createdInvestments) {
    db.insert(investments).values(inv).run();
    enqueueSync('investment', inv.id, 'upsert', inv);
  }

  return { application: appRow, investments: createdInvestments };
}

export function softDeleteApplication(userId: string, applicationId: string): void {
  const now = new Date().toISOString();
  const existing = db
    .select()
    .from(applications)
    .where(and(eq(applications.id, applicationId), eq(applications.userId, userId)))
    .get();
  if (!existing) return;

  db.update(applications)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(eq(applications.id, applicationId), eq(applications.userId, userId)))
    .run();
  enqueueSync('application', applicationId, 'delete', {
    ...existing,
    deletedAt: now,
    updatedAt: now,
  });

  const childInvs = db
    .select()
    .from(investments)
    .where(
      and(
        eq(investments.applicationId, applicationId),
        eq(investments.userId, userId),
        isNull(investments.deletedAt)
      )
    )
    .all();

  for (const inv of childInvs) {
    db.update(investments)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(investments.id, inv.id), eq(investments.userId, userId)))
      .run();
    enqueueSync('investment', inv.id, 'delete', { ...inv, deletedAt: now, updatedAt: now });
  }
}

export function listCropInvestments(cropId: string, userId: string): InvestmentRow[] {
  return db
    .select()
    .from(investments)
    .where(
      and(
        eq(investments.cropId, cropId),
        eq(investments.userId, userId),
        isNull(investments.deletedAt)
      )
    )
    .orderBy(desc(investments.occurredAt))
    .all();
}

export function createProductInvestment(
  userId: string,
  cropId: string,
  input: {
    productId: string | null;
    productVariantId: string | null;
    productNameSnapshot: string;
    unitType: UnitType;
    variantSize: string;
    unitPrice: string;
    mode: 'packages' | 'dosage';
    quantityInput: string;
    notes?: string | null;
  }
): InvestmentRow {
  const cuadre = calculateProductCuadre(
    input.mode === 'packages'
      ? {
          mode: 'packages',
          variantSize: input.variantSize,
          unitPrice: input.unitPrice,
          packagesUsed: input.quantityInput,
        }
      : {
          mode: 'dosage',
          variantSize: input.variantSize,
          unitPrice: input.unitPrice,
          totalQuantity: input.quantityInput,
        }
  );

  const now = new Date().toISOString();
  const row: InvestmentRow = {
    id: generateUuid(),
    cropId,
    userId,
    applicationId: null,
    entryType: 'product',
    occurredAt: now,
    notes: input.notes?.trim() || null,
    productId: input.productId,
    productVariantId: input.productVariantId,
    productNameSnapshot: input.productNameSnapshot.trim(),
    unitType: input.unitType,
    variantSize: cuadre.variantSize,
    unitPrice: cuadre.unitPrice,
    packagesUsed: cuadre.packagesUsed,
    dosePerTank: null,
    totalQuantity: cuadre.totalQuantity,
    totalCost: cuadre.totalCost,
    costPerUnit: cuadre.costPerUnit,
    customLabel: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  db.insert(investments).values(row).run();
  enqueueSync('investment', row.id, 'upsert', row);
  return row;
}

export function createOtherExpense(
  userId: string,
  cropId: string,
  input: {
    customLabel: string;
    totalCost: string;
    notes?: string | null;
  }
): InvestmentRow {
  const costDec = new Decimal(input.totalCost);
  if (!costDec.isFinite() || costDec.lt(0)) {
    throw new Error('El monto del gasto no puede ser negativo');
  }

  const now = new Date().toISOString();
  const row: InvestmentRow = {
    id: generateUuid(),
    cropId,
    userId,
    applicationId: null,
    entryType: 'other_expense',
    occurredAt: now,
    notes: input.notes?.trim() || null,
    productId: null,
    productVariantId: null,
    productNameSnapshot: null,
    unitType: null,
    variantSize: null,
    unitPrice: null,
    packagesUsed: null,
    dosePerTank: null,
    totalQuantity: null,
    totalCost: costDec.toFixed(2),
    costPerUnit: null,
    customLabel: input.customLabel.trim(),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  db.insert(investments).values(row).run();
  enqueueSync('investment', row.id, 'upsert', row);
  return row;
}

export function softDeleteInvestment(userId: string, investmentId: string): void {
  const now = new Date().toISOString();
  const existing = db
    .select()
    .from(investments)
    .where(and(eq(investments.id, investmentId), eq(investments.userId, userId)))
    .get();
  if (!existing) return;

  db.update(investments)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(eq(investments.id, investmentId), eq(investments.userId, userId)))
    .run();

  enqueueSync('investment', investmentId, 'delete', { ...existing, deletedAt: now, updatedAt: now });
}

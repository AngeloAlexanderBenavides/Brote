import { Decimal } from 'decimal.js';
import { LP_AGRICOLA_CATALOG } from './defaultCatalog';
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

export interface ProductRow {
  id: string;
  userId: string | null;
  name: string;
  category: string;
  unitType: string;
  activeIngredient: string | null;
  recommendedDose: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ProductVariantRow {
  id: string;
  productId: string;
  sku: string | null;
  label: string;
  unitType: string | null;
  sizeValue: string;
  pvpPrice: string | null;
  netPrice: string | null;
  referencePrice: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface CropRow {
  id: string;
  userId: string;
  name: string;
  projectType: string;
  location: string | null;
  latitude: string | null;
  longitude: string | null;
  cropType: string | null;
  areaValue: string | null;
  areaUnit: string | null;
  status: string;
  startedAt: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ApplicationRow {
  id: string;
  cropId: string;
  userId: string;
  title: string;
  tanksCount: string;
  tankCapacityLiters: string;
  occurredAt: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface InvestmentRow {
  id: string;
  cropId: string;
  userId: string;
  applicationId: string | null;
  entryType: string;
  occurredAt: string;
  notes: string | null;
  productId: string | null;
  productVariantId: string | null;
  productNameSnapshot: string | null;
  unitType: string | null;
  variantSize: string | null;
  unitPrice: string | null;
  packagesUsed: string | null;
  dosePerTank: string | null;
  totalQuantity: string | null;
  totalCost: string;
  costPerUnit: string | null;
  customLabel: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface SyncQueueRow {
  id: string;
  entityType: string;
  entityId: string;
  operation: string;
  payloadJson: string;
  status: string;
  retryCount: number;
  lastError: string | null;
  createdAt: string;
}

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

export function listRecentUsedProductIds(userId: string, limit = 8): string[] {
  const rows = readState()
    .investments.filter((i) => i.userId === userId && !i.deletedAt && i.productId)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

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

interface WebDbState {
  products: ProductRow[];
  productVariants: ProductVariantRow[];
  crops: CropRow[];
  applications: ApplicationRow[];
  investments: InvestmentRow[];
  syncQueue: SyncQueueRow[];
  syncMeta: Record<string, string>;
}

const STORAGE_KEY = 'agro_registro_web_db_v1';
let memoryState: WebDbState | null = null;

function emptyState(): WebDbState {
  return {
    products: [],
    productVariants: [],
    crops: [],
    applications: [],
    investments: [],
    syncQueue: [],
    syncMeta: {},
  };
}

function readState(): WebDbState {
  if (memoryState) return memoryState;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<WebDbState>;
        memoryState = {
          products: parsed.products ?? [],
          productVariants: parsed.productVariants ?? [],
          crops: parsed.crops ?? [],
          applications: parsed.applications ?? [],
          investments: parsed.investments ?? [],
          syncQueue: parsed.syncQueue ?? [],
          syncMeta: parsed.syncMeta ?? {},
        };
        return memoryState;
      }
    }
  } catch {
    // Fallback en memoria si localStorage no está disponible
  }
  memoryState = emptyState();
  return memoryState;
}

function writeState(state: WebDbState): void {
  memoryState = state;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignorar error de cuota o entorno sin localStorage
  }
}

function upsertById<T extends { id: string }>(list: T[], row: T): void {
  const idx = list.findIndex((item) => item.id === row.id);
  if (idx >= 0) list[idx] = row;
  else list.push(row);
}

function enqueueSync(
  state: WebDbState,
  entityType: SyncEntityType,
  entityId: string,
  operation: 'upsert' | 'delete',
  payload: unknown
): void {
  state.syncQueue.push({
    id: generateUuid(),
    entityType,
    entityId,
    operation,
    payloadJson: JSON.stringify(payload),
    status: 'pending',
    retryCount: 0,
    lastError: null,
    createdAt: new Date().toISOString(),
  });
}

export function getSyncMeta(key: string): string | null {
  return readState().syncMeta[key] ?? null;
}

export function setSyncMeta(key: string, value: string): void {
  const state = readState();
  state.syncMeta[key] = value;
  writeState(state);
}

export function getPendingSyncCount(): number {
  return readState().syncQueue.filter((q) => q.status === 'pending' || q.status === 'failed').length;
}

export function ensureFallbackCatalogIfEmpty(): void {
  const state = readState();
  if (state.syncMeta.lp_catalog_version === 'lp-2026-12-v1') return;

  const epochIso = '2026-12-01T00:00:00.000Z';
  for (const prod of LP_AGRICOLA_CATALOG) {
    upsertById(state.products, {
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
    });
    for (const v of prod.variants) {
      upsertById(state.productVariants, {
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
      });
    }
  }
  state.syncMeta.lp_catalog_version = 'lp-2026-12-v1';
  writeState(state);
}

function mapServerProduct(p: ServerProduct): ProductRow {
  return {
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
  };
}

function mapServerVariant(v: ServerProductVariant): ProductVariantRow {
  return {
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
  };
}

function mapServerCrop(c: ServerCrop): CropRow {
  return {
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
  };
}

function mapServerApplication(a: ServerApplication): ApplicationRow {
  return {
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
  };
}

function mapServerInvestment(i: ServerInvestment): InvestmentRow {
  return {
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
  };
}

export function upsertCatalogFromServer(
  serverProducts: ServerProduct[],
  serverVariants: ServerProductVariant[],
  serverTime: string
): void {
  const state = readState();
  for (const p of serverProducts) upsertById(state.products, mapServerProduct(p));
  for (const v of serverVariants) upsertById(state.productVariants, mapServerVariant(v));
  state.syncMeta.last_catalog_sync_at = serverTime;
  writeState(state);
}

export function applyPullFromServer(pull: SyncPullResponse): void {
  const state = readState();
  for (const p of pull.products) upsertById(state.products, mapServerProduct(p));
  for (const v of pull.productVariants) upsertById(state.productVariants, mapServerVariant(v));
  for (const c of pull.crops) upsertById(state.crops, mapServerCrop(c));
  for (const a of pull.applications) upsertById(state.applications, mapServerApplication(a));
  for (const i of pull.investments) upsertById(state.investments, mapServerInvestment(i));
  state.syncMeta.last_user_pull_at = pull.serverTime;
  writeState(state);
}

export function getPendingSyncBatch(): { queueIds: string[]; payload: SyncPushPayload } {
  const rows = readState()
    .syncQueue.filter((q) => q.status === 'pending' || q.status === 'failed')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const latestByKey = new Map<string, { entityType: SyncEntityType; data: Record<string, unknown> }>();
  const queueIds: string[] = [];

  for (const row of rows) {
    queueIds.push(row.id);
    latestByKey.set(`${row.entityType}:${row.entityId}`, {
      entityType: row.entityType as SyncEntityType,
      data: JSON.parse(row.payloadJson) as Record<string, unknown>,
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
  const set = new Set(queueIds);
  const state = readState();
  state.syncQueue = state.syncQueue.filter((q) => !set.has(q.id));
  writeState(state);
}

export function markSyncItemsFailed(queueIds: string[], errorMessage: string): void {
  if (queueIds.length === 0) return;
  const set = new Set(queueIds);
  const state = readState();
  state.syncQueue = state.syncQueue.map((q) =>
    set.has(q.id)
      ? { ...q, status: 'failed', lastError: errorMessage.slice(0, 300), retryCount: q.retryCount + 1 }
      : q
  );
  writeState(state);
}

export function getProductCategoryMap(): Map<string, string> {
  const map = new Map<string, string>();
  for (const p of readState().products) map.set(p.id, p.category);
  return map;
}

export function listCatalogProducts(params?: {
  search?: string;
  unitType?: 'all' | UnitType;
  category?: string;
  onlyCustom?: boolean;
  userId?: string;
}): ProductWithVariants[] {
  const state = readState();
  const userId = params?.userId;
  const searchTerm = (params?.search ?? '').trim().toLowerCase();
  const unitFilter = params?.unitType ?? 'all';
  const categoryFilter = params?.category ?? 'all';
  const onlyCustom = Boolean(params?.onlyCustom);

  const variantsByProduct = new Map<string, ProductVariantRow[]>();
  for (const v of state.productVariants) {
    if (v.deletedAt) continue;
    const list = variantsByProduct.get(v.productId) ?? [];
    list.push(v);
    variantsByProduct.set(v.productId, list);
  }

  return state.products
    .filter((p) => {
      if (p.deletedAt) return false;
      if (userId ? p.userId !== null && p.userId !== userId : p.userId !== null) return false;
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
  const state = readState();
  const now = new Date().toISOString();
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
    id: generateUuid(),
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
    id: generateUuid(),
    productId: productRow.id,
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

  state.products.push(productRow);
  state.productVariants.push(variantRow);
  enqueueSync(state, 'product', productRow.id, 'upsert', productRow);
  enqueueSync(state, 'product_variant', variantRow.id, 'upsert', variantRow);
  writeState(state);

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
  const state = readState();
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

  state.productVariants.push(variantRow);
  enqueueSync(state, 'product_variant', variantRow.id, 'upsert', variantRow);
  writeState(state);
  return variantRow;
}

export function listCropsWithTotals(userId: string): CropWithTotals[] {
  const state = readState();
  const totalsMap = new Map<string, { sum: Decimal; count: number }>();
  for (const inv of state.investments) {
    if (inv.userId !== userId || inv.deletedAt) continue;
    const cur = totalsMap.get(inv.cropId) ?? { sum: new Decimal(0), count: 0 };
    cur.sum = cur.sum.plus(new Decimal(inv.totalCost));
    cur.count += 1;
    totalsMap.set(inv.cropId, cur);
  }

  const tanksMap = new Map<string, Decimal>();
  for (const app of state.applications) {
    if (app.userId !== userId || app.deletedAt) continue;
    tanksMap.set(app.cropId, (tanksMap.get(app.cropId) ?? new Decimal(0)).plus(new Decimal(app.tanksCount)));
  }

  return state.crops
    .filter((c) => c.userId === userId && !c.deletedAt)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((c) => {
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
  return readState().crops.find((c) => c.id === cropId && c.userId === userId && !c.deletedAt) ?? null;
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
  const state = readState();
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

  state.crops.push(row);
  enqueueSync(state, 'crop', row.id, 'upsert', row);
  writeState(state);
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
  const state = readState();
  const target = state.crops.find((c) => c.id === cropId && c.userId === userId && !c.deletedAt);
  if (!target) return null;

  const now = new Date().toISOString();
  target.latitude = input.latitude.trim();
  target.longitude = input.longitude.trim();
  if (input.location && input.location.trim()) {
    target.location = input.location.trim();
  }
  target.updatedAt = now;

  enqueueSync(state, 'crop', cropId, 'upsert', target);
  writeState(state);
  return { ...target };
}

export function softDeleteCrop(userId: string, cropId: string): void {
  const state = readState();
  const target = state.crops.find((c) => c.id === cropId && c.userId === userId && !c.deletedAt);
  if (!target) return;

  const now = new Date().toISOString();
  target.deletedAt = now;
  target.updatedAt = now;
  enqueueSync(state, 'crop', cropId, 'delete', target);
  writeState(state);
}

export function listCropApplications(
  cropId: string,
  userId: string
): ApplicationWithInvestments[] {
  const state = readState();
  const apps = state.applications
    .filter((a) => a.cropId === cropId && a.userId === userId && !a.deletedAt)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

  return apps.map((app) => {
    const items = state.investments.filter(
      (i) => i.applicationId === app.id && i.userId === userId && !i.deletedAt
    );
    const total = items.reduce((acc, i) => acc.plus(new Decimal(i.totalCost)), new Decimal(0));
    return {
      ...app,
      investments: items,
      totalCost: total.toFixed(2),
    };
  });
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

  const state = readState();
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

  const createdInvestments: InvestmentRow[] = input.items.map((item) => {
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

    return {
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
    };
  });

  state.applications.push(appRow);
  enqueueSync(state, 'application', appRow.id, 'upsert', appRow);
  for (const inv of createdInvestments) {
    state.investments.push(inv);
    enqueueSync(state, 'investment', inv.id, 'upsert', inv);
  }
  writeState(state);

  return { application: appRow, investments: createdInvestments };
}

export function softDeleteApplication(userId: string, applicationId: string): void {
  const state = readState();
  const target = state.applications.find(
    (a) => a.id === applicationId && a.userId === userId && !a.deletedAt
  );
  if (!target) return;

  const now = new Date().toISOString();
  target.deletedAt = now;
  target.updatedAt = now;
  enqueueSync(state, 'application', applicationId, 'delete', target);

  for (const inv of state.investments) {
    if (inv.applicationId === applicationId && inv.userId === userId && !inv.deletedAt) {
      inv.deletedAt = now;
      inv.updatedAt = now;
      enqueueSync(state, 'investment', inv.id, 'delete', inv);
    }
  }
  writeState(state);
}

export function listCropInvestments(cropId: string, userId: string): InvestmentRow[] {
  return readState()
    .investments.filter((i) => i.cropId === cropId && i.userId === userId && !i.deletedAt)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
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

  const state = readState();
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

  state.investments.push(row);
  enqueueSync(state, 'investment', row.id, 'upsert', row);
  writeState(state);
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

  const state = readState();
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

  state.investments.push(row);
  enqueueSync(state, 'investment', row.id, 'upsert', row);
  writeState(state);
  return row;
}

export function softDeleteInvestment(userId: string, investmentId: string): void {
  const state = readState();
  const target = state.investments.find(
    (i) => i.id === investmentId && i.userId === userId && !i.deletedAt
  );
  if (!target) return;

  const now = new Date().toISOString();
  target.deletedAt = now;
  target.updatedAt = now;
  enqueueSync(state, 'investment', investmentId, 'delete', target);
  writeState(state);
}

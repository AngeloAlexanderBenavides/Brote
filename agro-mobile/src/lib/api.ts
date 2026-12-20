import { supabase } from './supabase';

export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL ??
  'https://jkdtdxvhlrgicfhcuhid.supabase.co/functions/v1/brote-api'
).replace(/\/$/, '');

const SUPABASE_API_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  'sb_publishable_X5y-8eDRApMbPIwdqbEeiw_o-uIHZQS';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export interface ServerProduct {
  id: string;
  userId: string | null;
  name: string;
  category: string;
  unitType: 'ml' | 'g' | 'u';
  activeIngredient: string | null;
  recommendedDose: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ServerProductVariant {
  id: string;
  productId: string;
  sku: string | null;
  label: string;
  unitType: 'ml' | 'g' | 'u' | null;
  sizeValue: string | number;
  pvpPrice: string | number | null;
  netPrice: string | number | null;
  referencePrice: string | number | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ServerCrop {
  id: string;
  userId: string;
  name: string;
  projectType: string;
  location: string | null;
  latitude: string | number | null;
  longitude: string | number | null;
  cropType: string | null;
  areaValue: string | number | null;
  areaUnit: string | null;
  status: string;
  startedAt: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ServerApplication {
  id: string;
  cropId: string;
  userId: string;
  title: string;
  tanksCount: string | number;
  tankCapacityLiters: string | number;
  occurredAt: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ServerInvestment {
  id: string;
  cropId: string;
  userId: string;
  applicationId: string | null;
  entryType: 'product' | 'other_expense';
  occurredAt: string;
  notes: string | null;
  productId: string | null;
  productVariantId: string | null;
  productNameSnapshot: string | null;
  unitType: 'ml' | 'g' | 'u' | null;
  variantSize: string | number | null;
  unitPrice: string | number | null;
  packagesUsed: string | number | null;
  dosePerTank: string | number | null;
  totalQuantity: string | number | null;
  totalCost: string | number;
  costPerUnit: string | number | null;
  customLabel: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface CatalogSyncResponse {
  serverTime: string;
  products: ServerProduct[];
  productVariants: ServerProductVariant[];
}

export interface SyncPushPayload {
  products: Record<string, unknown>[];
  productVariants: Record<string, unknown>[];
  crops: Record<string, unknown>[];
  applications: Record<string, unknown>[];
  investments: Record<string, unknown>[];
}

export interface SyncPushResponse {
  applied: {
    products: number;
    productVariants: number;
    crops: number;
    applications: number;
    investments: number;
  };
  skipped: Array<{ entityType: string; id: string; reason: string }>;
  serverTime: string;
}

export interface SyncPullResponse {
  serverTime: string;
  products: ServerProduct[];
  productVariants: ServerProductVariant[];
  crops: ServerCrop[];
  applications: ServerApplication[];
  investments: ServerInvestment[];
}

export interface UserProfile {
  id: string;
  email: string;
  username: string | null;
  fullName: string | null;
  role: 'user' | 'admin';
  approvalStatus: 'pending' | 'approved' | 'rejected';
  approvedAt: string | null;
}

export interface MeResponse {
  profile: UserProfile;
}

export interface AdminUserRow extends UserProfile {
  createdAt: string;
}

export interface SharedRecipeItem {
  id: string;
  productId: string | null;
  productVariantId: string | null;
  productName: string;
  variantLabel: string;
  unitType: 'ml' | 'g' | 'u';
  variantSize: number;
  unitPrice: number;
  dosePerTank: number;
}

export interface SharedRecipe {
  id: string;
  code: string;
  userId: string;
  authorName: string;
  title: string;
  location: string | null;
  cropType: string | null;
  areaValue: number | null;
  areaUnit: 'ha' | 'm2' | null;
  tanksCount: number;
  tankCapacityLiters: number;
  notes: string | null;
  items: SharedRecipeItem[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateSharedRecipePayload {
  title: string;
  location?: string | null;
  cropType?: string | null;
  areaValue?: number | null;
  areaUnit?: 'ha' | 'm2' | null;
  tanksCount: number;
  tankCapacityLiters: number;
  notes?: string | null;
  items: SharedRecipeItem[];
}

export interface SharedCropInvestmentItem {
  id: string;
  entryType: 'product' | 'other_expense';
  occurredAt: string;
  productId: string | null;
  productVariantId: string | null;
  productNameSnapshot: string | null;
  customLabel: string | null;
  unitType: 'ml' | 'g' | 'u' | null;
  variantSize: number | null;
  unitPrice: number | null;
  packagesUsed: number | null;
  dosePerTank: number | null;
  totalQuantity: number | null;
  totalCost: number;
  notes: string | null;
}

export interface SharedCropApplication {
  id: string;
  title: string;
  tanksCount: number;
  tankCapacityLiters: number;
  occurredAt: string;
  notes: string | null;
  totalCost: number;
  items: SharedCropInvestmentItem[];
}

export interface SharedCropSnapshot {
  summary: {
    totalInvested: string;
    productsTotal: string;
    otherExpensesTotal: string;
    tanksTotal: number;
    applicationsCount?: number;
    standaloneCount?: number;
  };
  applications: SharedCropApplication[];
  standaloneInvestments: SharedCropInvestmentItem[];
}

export interface SharedCrop {
  id: string;
  code: string;
  userId: string;
  authorName: string;
  name: string;
  projectType: string;
  cropType: string | null;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  areaValue: number | null;
  areaUnit: 'ha' | 'm2' | null;
  startedAt: string;
  snapshot: SharedCropSnapshot;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSharedCropPayload {
  name: string;
  projectType?: string;
  cropType?: string | null;
  location?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  areaValue?: number | null;
  areaUnit?: 'ha' | 'm2' | null;
  startedAt?: string;
  snapshot: SharedCropSnapshot;
}

async function getAccessToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) {
    throw new Error('No hay sesión activa para consultar el servidor');
  }
  return data.session.access_token;
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  const text = await response.text().catch(() => '');
  if (text) {
    try {
      const parsed = JSON.parse(text) as { error?: string; code?: string };
      return new ApiError(
        response.status,
        parsed.error || response.statusText || `HTTP ${response.status}`,
        parsed.code
      );
    } catch {
      return new ApiError(response.status, text);
    }
  }
  return new ApiError(response.status, response.statusText || `HTTP ${response.status}`);
}

async function publicFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(SUPABASE_API_KEY ? { apikey: SUPABASE_API_KEY } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as T;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getAccessToken();
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(SUPABASE_API_KEY ? { apikey: SUPABASE_API_KEY } : {}),
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as T;
}

export function fetchMe(): Promise<MeResponse> {
  return apiFetch<MeResponse>('/api/v1/me');
}

export function updateMe(payload: {
  username?: string;
  fullName?: string | null;
}): Promise<MeResponse> {
  return apiFetch<MeResponse>('/api/v1/me', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function loginWithUsername(
  username: string,
  password: string
): Promise<{ access_token: string; refresh_token: string }> {
  return publicFetch('/api/v1/auth/login-username', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function fetchAdminUsers(): Promise<{ users: AdminUserRow[] }> {
  return apiFetch<{ users: AdminUserRow[] }>('/api/v1/admin/users');
}

export function setUserApproval(
  userId: string,
  approvalStatus: 'approved' | 'rejected'
): Promise<{ user: AdminUserRow }> {
  return apiFetch<{ user: AdminUserRow }>(`/api/v1/admin/users/${userId}/approval`, {
    method: 'PATCH',
    body: JSON.stringify({ approvalStatus }),
  });
}

export function createSharedRecipe(
  payload: CreateSharedRecipePayload
): Promise<{ recipe: SharedRecipe }> {
  return apiFetch<{ recipe: SharedRecipe }>('/api/v1/recipes', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchPublicRecipe(code: string): Promise<{ recipe: SharedRecipe }> {
  return publicFetch<{ recipe: SharedRecipe }>(
    `/api/v1/recipes/${encodeURIComponent(code.trim().toUpperCase())}`
  );
}

export function listMyRecipes(): Promise<{ recipes: SharedRecipe[] }> {
  return apiFetch<{ recipes: SharedRecipe[] }>('/api/v1/recipes');
}

export function createSharedCrop(
  payload: CreateSharedCropPayload
): Promise<{ sharedCrop: SharedCrop }> {
  return apiFetch<{ sharedCrop: SharedCrop }>('/api/v1/shared-crops', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchPublicSharedCrop(code: string): Promise<{ sharedCrop: SharedCrop }> {
  return publicFetch<{ sharedCrop: SharedCrop }>(
    `/api/v1/shared-crops/${encodeURIComponent(code.trim().toUpperCase())}`
  );
}

export function fetchCatalogSync(since?: string | null): Promise<CatalogSyncResponse> {
  const query = since ? `?since=${encodeURIComponent(since)}` : '';
  return apiFetch<CatalogSyncResponse>(`/api/v1/catalog/sync${query}`);
}

export function pushSync(payload: SyncPushPayload): Promise<SyncPushResponse> {
  return apiFetch<SyncPushResponse>('/api/v1/sync/push', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function pullSync(since?: string | null): Promise<SyncPullResponse> {
  const query = since ? `?since=${encodeURIComponent(since)}` : '';
  return apiFetch<SyncPullResponse>(`/api/v1/sync/pull${query}`);
}

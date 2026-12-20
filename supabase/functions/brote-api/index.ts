import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
};

const USERNAME_REGEX = /^[a-z0-9._-]{3,30}$/;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_CATEGORIES = new Set([
  "herbicida",
  "fungicida",
  "fertilizante",
  "insecticida",
  "coadyuvante",
  "nematicida",
  "biologico",
  "metalosato",
  "plantula",
  "otro",
]);
const VALID_UNITS = new Set(["ml", "g", "u"]);
const VALID_PROJECT_TYPES = new Set(["siembra", "lote", "invernadero", "proyecto", "otro"]);
const VALID_STATUSES = new Set(["active", "harvested", "archived"]);
const VALID_AREA_UNITS = new Set(["ha", "m2"]);

const STATUS_RANK: Record<string, number> = {
  pending: 0,
  rejected: 1,
  approved: 2,
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SUPABASE_ANON_KEY =
  Deno.env.get("SUPABASE_ANON_KEY") ??
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
  "";

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
    },
  });
}

function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase();
}

function generateRecipeCode(length = 8): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

function parseIsoDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toPositiveStrOrNull(value: unknown, decimals: number): string | null {
  const n = toFiniteNumber(value);
  if (n === null || n <= 0) return null;
  return n.toFixed(decimals);
}

function toNonNegativeStrOrNull(value: unknown, decimals: number): string | null {
  const n = toFiniteNumber(value);
  if (n === null) return null;
  return (n < 0 ? 0 : n).toFixed(decimals);
}

function toNonNegativeStr(value: unknown, decimals: number): string {
  const n = toFiniteNumber(value);
  if (n === null || n < 0) return (0).toFixed(decimals);
  return n.toFixed(decimals);
}

function normalizePackagesUsed(item: Record<string, unknown>): string | null {
  if (item.packagesUsed === null || item.packagesUsed === undefined) return null;
  const pkg = toFiniteNumber(item.packagesUsed);
  if (pkg !== null && pkg > 0) return pkg.toFixed(6);
  const qty = toFiniteNumber(item.totalQuantity);
  const size = toFiniteNumber(item.variantSize);
  if (qty !== null && size !== null && qty > 0 && size > 0) {
    return (qty / size).toFixed(6);
  }
  return "0.000000";
}

function mapProfile(row: Record<string, unknown>) {
  return {
    id: row.id,
    email: row.email,
    username: row.username ?? null,
    fullName: row.full_name ?? null,
    role: row.role ?? "user",
    approvalStatus: row.approval_status ?? "pending",
    approvedAt: row.approved_at ?? null,
  };
}

function mapAdminUser(row: Record<string, unknown>) {
  return {
    ...mapProfile(row),
    createdAt: row.created_at,
  };
}

function mapProduct(row: Record<string, unknown>) {
  return {
    id: row.id,
    userId: row.user_id ?? null,
    name: row.name,
    category: row.category,
    unitType: row.unit_type,
    activeIngredient: row.active_ingredient ?? null,
    recommendedDose: row.recommended_dose ?? null,
    isActive: row.is_active ?? true,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? null,
  };
}

function mapVariant(row: Record<string, unknown>) {
  return {
    id: row.id,
    productId: row.product_id,
    sku: row.sku ?? null,
    label: row.label,
    unitType: row.unit_type ?? null,
    sizeValue: row.size_value,
    pvpPrice: row.pvp_price ?? null,
    netPrice: row.net_price ?? null,
    referencePrice: row.reference_price ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? null,
  };
}

function mapCrop(row: Record<string, unknown>) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    projectType: row.project_type ?? "siembra",
    location: row.location ?? null,
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    cropType: row.crop_type ?? null,
    areaValue: row.area_value ?? null,
    areaUnit: row.area_unit ?? null,
    status: row.status ?? "active",
    startedAt: row.started_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? null,
  };
}

function mapApplication(row: Record<string, unknown>) {
  return {
    id: row.id,
    cropId: row.crop_id,
    userId: row.user_id,
    title: row.title,
    tanksCount: row.tanks_count,
    tankCapacityLiters: row.tank_capacity_liters,
    occurredAt: row.occurred_at,
    notes: row.notes ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? null,
  };
}

function mapInvestment(row: Record<string, unknown>) {
  return {
    id: row.id,
    cropId: row.crop_id,
    userId: row.user_id,
    applicationId: row.application_id ?? null,
    entryType: row.entry_type,
    occurredAt: row.occurred_at,
    notes: row.notes ?? null,
    productId: row.product_id ?? null,
    productVariantId: row.product_variant_id ?? null,
    productNameSnapshot: row.product_name_snapshot ?? null,
    unitType: row.unit_type ?? null,
    variantSize: row.variant_size ?? null,
    unitPrice: row.unit_price ?? null,
    packagesUsed: row.packages_used ?? null,
    dosePerTank: row.dose_per_tank ?? null,
    totalQuantity: row.total_quantity ?? null,
    totalCost: row.total_cost,
    costPerUnit: row.cost_per_unit ?? null,
    customLabel: row.custom_label ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? null,
  };
}

function mapRecipe(row: Record<string, unknown>) {
  return {
    id: row.id,
    code: row.code,
    userId: row.user_id,
    authorName: row.author_name,
    title: row.title,
    location: row.location ?? null,
    cropType: row.crop_type ?? null,
    areaValue: row.area_value != null ? Number(row.area_value) : null,
    areaUnit: row.area_unit ?? null,
    tanksCount: Number(row.tanks_count),
    tankCapacityLiters: Number(row.tank_capacity_liters),
    notes: row.notes ?? null,
    items: Array.isArray(row.items_json) ? row.items_json : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSharedCrop(row: Record<string, unknown>) {
  const snapshot =
    row.snapshot_json && typeof row.snapshot_json === "object"
      ? (row.snapshot_json as Record<string, unknown>)
      : { summary: {}, applications: [], standaloneInvestments: [] };
  return {
    id: row.id,
    code: row.code,
    userId: row.user_id,
    authorName: row.author_name,
    name: row.name,
    projectType: row.project_type ?? "siembra",
    cropType: row.crop_type ?? null,
    location: row.location ?? null,
    latitude: row.latitude != null ? Number(row.latitude) : null,
    longitude: row.longitude != null ? Number(row.longitude) : null,
    areaValue: row.area_value != null ? Number(row.area_value) : null,
    areaUnit: row.area_unit ?? null,
    startedAt: row.started_at,
    snapshot,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getAdminClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function normalizePath(rawPath: string): string {
  let path = rawPath.replace(/\/+/g, "/");
  if (path.startsWith("/functions/v1/brote-api")) {
    path = path.slice("/functions/v1/brote-api".length);
  } else if (path.startsWith("/brote-api")) {
    path = path.slice("/brote-api".length);
  }
  if (!path) return "/";
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path;
}

async function fetchAllRows(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: Record<string, unknown>[] | null; error: unknown }>,
  pageSize = 1000
): Promise<Record<string, unknown>[]> {
  const results: Record<string, unknown>[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await buildQuery(offset, offset + pageSize - 1);
    if (error) throw error;
    const chunk = data ?? [];
    results.push(...chunk);
    if (chunk.length < pageSize) break;
    offset += pageSize;
  }
  return results;
}

async function authenticateRequest(
  req: Request,
  admin: SupabaseClient
): Promise<{ user: { id: string; email: string | null } } | { response: Response }> {
  const authHeader = req.headers.get("authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    return { response: json({ error: "Token Bearer requerido" }, 401) };
  }
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    return { response: json({ error: "Token Bearer vacío" }, 401) };
  }
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user?.id) {
    return { response: json({ error: "Token inválido o expirado" }, 401) };
  }
  return { user: { id: data.user.id, email: data.user.email ?? null } };
}

async function ensureUserProfile(
  admin: SupabaseClient,
  user: { id: string; email: string | null }
): Promise<Record<string, unknown>> {
  const { data: existing, error: selErr } = await admin
    .from("profiles")
    .select("id, email, username, full_name, role, approval_status, approved_at")
    .eq("id", user.id)
    .maybeSingle();
  if (selErr) throw selErr;

  if (existing) {
    if (user.email && existing.email !== user.email) {
      const { data: updated } = await admin
        .from("profiles")
        .update({ email: user.email, updated_at: new Date().toISOString() })
        .eq("id", user.id)
        .select("id, email, username, full_name, role, approval_status, approved_at")
        .single();
      if (updated) return updated;
    }
    return existing;
  }

  const now = new Date().toISOString();
  const fallbackEmail = user.email ?? `${user.id}@users.local`;
  const { data: created, error: insErr } = await admin
    .from("profiles")
    .insert({
      id: user.id,
      email: fallbackEmail,
      role: "user",
      approval_status: "pending",
      created_at: now,
      updated_at: now,
    })
    .select("id, email, username, full_name, role, approval_status, approved_at")
    .single();
  if (insErr) {
    if (insErr.code === "23505") {
      const { data: retryRow, error: retryErr } = await admin
        .from("profiles")
        .select("id, email, username, full_name, role, approval_status, approved_at")
        .eq("id", user.id)
        .single();
      if (retryErr) throw retryErr;
      return retryRow;
    }
    throw insErr;
  }
  return created;
}

function checkApproved(profile: Record<string, unknown>): Response | null {
  const status = String(profile.approval_status ?? "pending");
  if (status === "pending") {
    return json(
      {
        code: "ACCOUNT_PENDING_APPROVAL",
        error: "Tu cuenta está pendiente de aprobación por el administrador.",
      },
      403
    );
  }
  if (status === "rejected") {
    return json(
      {
        code: "ACCOUNT_REJECTED",
        error: "Tu solicitud de acceso no fue aprobada.",
      },
      403
    );
  }
  return null;
}

function checkAdmin(profile: Record<string, unknown>): Response | null {
  if (profile.role !== "admin" || profile.approval_status !== "approved") {
    return json(
      {
        code: "ADMIN_REQUIRED",
        error: "Acceso restringido a administradores.",
      },
      403
    );
  }
  return null;
}

async function readJsonBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed = await req.json();
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function isNewerOrEqual(incomingIso: string, existingIso: unknown): boolean {
  const inc = new Date(incomingIso).getTime();
  const ext = typeof existingIso === "string" ? new Date(existingIso).getTime() : 0;
  return inc >= ext;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  const url = new URL(req.url);
  const path = normalizePath(url.pathname);
  const method = req.method.toUpperCase();

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: "Configuración del servidor incompleta" }, 500);
  }

  const admin = getAdminClient();

  try {
    // ── PÚBLICAS ───────────────────────────────────────────────
    if (method === "GET" && path === "/") {
      return json({ app: "Brote API", status: "ok", runtime: "supabase-edge", health: "/health" });
    }

    if (method === "GET" && path === "/health") {
      const { error } = await admin.from("profiles").select("id").limit(1);
      if (error) {
        return json({ status: "error", database: "disconnected" }, 503);
      }
      return json({
        status: "ok",
        database: "connected",
        runtime: "supabase-edge",
        timestamp: new Date().toISOString(),
      });
    }

    // POST /api/v1/auth/login-username (pública, sin enumeración de correos)
    if (method === "POST" && path === "/api/v1/auth/login-username") {
      const body = await readJsonBody(req);
      const rawUsername = typeof body?.username === "string" ? body.username : "";
      const password = typeof body?.password === "string" ? body.password : "";
      if (!rawUsername.trim() || !password) {
        return json({ error: "Ingresa tu usuario y contraseña." }, 400);
      }
      const normalized = normalizeUsername(rawUsername);
      if (!normalized) {
        return json({ error: "Usuario o contraseña incorrectos." }, 401);
      }
      const { data: profile, error: profErr } = await admin
        .from("profiles")
        .select("email")
        .ilike("username", normalized)
        .maybeSingle();

      if (profErr || !profile?.email) {
        return json({ error: "Usuario o contraseña incorrectos." }, 401);
      }

      if (!SUPABASE_ANON_KEY) {
        return json({ error: "Configuración de autenticación incompleta." }, 503);
      }

      const tokenRes = await fetch(
        `${SUPABASE_URL.replace(/\/$/, "")}/auth/v1/token?grant_type=password`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({ email: profile.email, password }),
        }
      );

      if (!tokenRes.ok) {
        return json({ error: "Usuario o contraseña incorrectos." }, 401);
      }

      const tokens = (await tokenRes.json()) as {
        access_token?: string;
        refresh_token?: string;
      };
      if (!tokens.access_token || !tokens.refresh_token) {
        return json({ error: "Usuario o contraseña incorrectos." }, 401);
      }
      return json({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
      });
    }

    // GET /api/v1/recipes/:code (pública, gratis sin login)
    const publicRecipeMatch = path.match(/^\/api\/v1\/recipes\/([^/]+)$/);
    if (method === "GET" && publicRecipeMatch) {
      const code = decodeURIComponent(publicRecipeMatch[1]).trim().toUpperCase();
      if (!code || code.length < 4 || code.length > 16) {
        return json({ error: "Receta no encontrada o enlace inválido." }, 404);
      }
      const { data: row, error } = await admin
        .from("shared_recipes")
        .select("*")
        .eq("code", code)
        .maybeSingle();
      if (error || !row) {
        return json({ error: "Receta no encontrada o enlace inválido." }, 404);
      }
      return json({ recipe: mapRecipe(row) });
    }

    // GET /api/v1/shared-crops/:code (pública, gratis sin login)
    const publicSharedCropMatch = path.match(/^\/api\/v1\/shared-crops\/([^/]+)$/);
    if (method === "GET" && publicSharedCropMatch) {
      const code = decodeURIComponent(publicSharedCropMatch[1]).trim().toUpperCase();
      if (!code || code.length < 4 || code.length > 16) {
        return json({ error: "Cultivo compartido no encontrado o enlace inválido." }, 404);
      }
      const { data: row, error } = await admin
        .from("shared_crops")
        .select("*")
        .eq("code", code)
        .maybeSingle();
      if (error || !row) {
        return json({ error: "Cultivo compartido no encontrado o enlace inválido." }, 404);
      }
      return json({ sharedCrop: mapSharedCrop(row) });
    }

    // ── AUTENTICADAS ──────────────────────────────────────────
    const authResult = await authenticateRequest(req, admin);
    if ("response" in authResult) return authResult.response;
    const authUser = authResult.user;

    // GET /api/v1/me
    if (method === "GET" && path === "/api/v1/me") {
      const profile = await ensureUserProfile(admin, authUser);
      return json({ profile: mapProfile(profile) });
    }

    // PATCH /api/v1/me
    if (method === "PATCH" && path === "/api/v1/me") {
      const body = await readJsonBody(req);
      if (!body) return json({ error: "Datos inválidos" }, 400);

      await ensureUserProfile(admin, authUser);
      const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
      let hasChange = false;

      if (body.username !== undefined) {
        if (typeof body.username !== "string") {
          return json({ error: "Nombre de usuario inválido." }, 400);
        }
        const normalized = normalizeUsername(body.username);
        if (!USERNAME_REGEX.test(normalized)) {
          return json(
            {
              error:
                "El nombre de usuario debe tener entre 3 y 30 caracteres (letras minúsculas, números, punto, guion o guion bajo).",
            },
            400
          );
        }
        const { data: conflict } = await admin
          .from("profiles")
          .select("id")
          .ilike("username", normalized)
          .neq("id", authUser.id)
          .maybeSingle();
        if (conflict) {
          return json({ error: "Ese nombre de usuario ya está en uso." }, 409);
        }
        update.username = normalized;
        hasChange = true;
      }

      if (body.fullName !== undefined) {
        update.full_name =
          typeof body.fullName === "string" ? body.fullName.trim().slice(0, 80) || null : null;
        hasChange = true;
      }

      if (!hasChange) {
        const profile = await ensureUserProfile(admin, authUser);
        return json({ profile: mapProfile(profile) });
      }

      const { data: updated, error } = await admin
        .from("profiles")
        .update(update)
        .eq("id", authUser.id)
        .select("id, email, username, full_name, role, approval_status, approved_at")
        .single();
      if (error) {
        if (error.code === "23505") {
          return json({ error: "Ese nombre de usuario ya está en uso." }, 409);
        }
        throw error;
      }
      return json({ profile: mapProfile(updated) });
    }

    // Cargar perfil una vez para guards de admin / approved
    const currentProfile = await ensureUserProfile(admin, authUser);

    // ── ADMIN ─────────────────────────────────────────────────
    if (method === "GET" && path === "/api/v1/admin/users") {
      const deny = checkAdmin(currentProfile);
      if (deny) return deny;

      const { data: rows, error } = await admin
        .from("profiles")
        .select("id, email, username, full_name, role, approval_status, approved_at, created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;

      const users = (rows ?? [])
        .sort((a, b) => {
          const ra = STATUS_RANK[String(a.approval_status)] ?? 9;
          const rb = STATUS_RANK[String(b.approval_status)] ?? 9;
          if (ra !== rb) return ra - rb;
          return new Date(String(b.created_at)).getTime() - new Date(String(a.created_at)).getTime();
        })
        .map(mapAdminUser);

      return json({ users });
    }

    const adminApprovalMatch = path.match(/^\/api\/v1\/admin\/users\/([^/]+)\/approval$/);
    if (method === "PATCH" && adminApprovalMatch) {
      const deny = checkAdmin(currentProfile);
      if (deny) return deny;

      const targetId = adminApprovalMatch[1];
      const body = await readJsonBody(req);
      const nextStatus = body?.approvalStatus;
      if (nextStatus !== "approved" && nextStatus !== "rejected") {
        return json({ error: "Estado inválido" }, 400);
      }
      if (targetId === authUser.id && nextStatus === "rejected") {
        return json({ error: "No puedes rechazar tu propia cuenta de administrador." }, 400);
      }

      const { data: existing } = await admin
        .from("profiles")
        .select("id")
        .eq("id", targetId)
        .maybeSingle();
      if (!existing) {
        return json({ error: "Usuario no encontrado." }, 404);
      }

      const now = new Date().toISOString();
      const { data: updated, error } = await admin
        .from("profiles")
        .update({
          approval_status: nextStatus,
          approved_at: nextStatus === "approved" ? now : null,
          updated_at: now,
        })
        .eq("id", targetId)
        .select("id, email, username, full_name, role, approval_status, approved_at, created_at")
        .single();
      if (error) throw error;
      return json({ user: mapAdminUser(updated) });
    }

    // ── OPERATIVAS (requieren aprobación) ─────────────────────
    const notApproved = checkApproved(currentProfile);
    if (notApproved) return notApproved;

    // GET /api/v1/recipes
    if (method === "GET" && path === "/api/v1/recipes") {
      const { data: rows, error } = await admin
        .from("shared_recipes")
        .select("*")
        .eq("user_id", authUser.id)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return json({ recipes: (rows ?? []).map(mapRecipe) });
    }

    // POST /api/v1/recipes
    if (method === "POST" && path === "/api/v1/recipes") {
      const body = await readJsonBody(req);
      const title = typeof body?.title === "string" ? body.title.trim().slice(0, 140) : "";
      const tanksCount = toFiniteNumber(body?.tanksCount);
      const tankCap = toFiniteNumber(body?.tankCapacityLiters) ?? 200;
      const itemsRaw = Array.isArray(body?.items) ? body.items : [];

      if (!title || !tanksCount || tanksCount <= 0 || tankCap <= 0 || itemsRaw.length === 0) {
        return json({ error: "Datos inválidos para crear la receta." }, 400);
      }

      const normalizedItems = itemsRaw
        .map((it) => {
          const item = it as Record<string, unknown>;
          const productName =
            typeof item.productName === "string" ? item.productName.trim().slice(0, 160) : "";
          const variantLabel =
            typeof item.variantLabel === "string" ? item.variantLabel.trim().slice(0, 120) : "";
          const unitType = VALID_UNITS.has(String(item.unitType)) ? String(item.unitType) : "ml";
          const variantSize = toFiniteNumber(item.variantSize) ?? 0;
          const unitPrice = Math.max(0, toFiniteNumber(item.unitPrice) ?? 0);
          const dosePerTank = toFiniteNumber(item.dosePerTank) ?? 0;
          if (!productName || !variantLabel || variantSize <= 0 || dosePerTank <= 0) return null;
          return {
            id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : crypto.randomUUID(),
            productId: isUuid(item.productId) ? item.productId : null,
            productVariantId: isUuid(item.productVariantId) ? item.productVariantId : null,
            productName,
            variantLabel,
            unitType,
            variantSize,
            unitPrice,
            dosePerTank,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (normalizedItems.length === 0) {
        return json({ error: "Agrega al menos un producto válido." }, 400);
      }

      const authorName =
        typeof currentProfile.username === "string" && currentProfile.username
          ? `@${currentProfile.username}`
          : typeof currentProfile.full_name === "string" && currentProfile.full_name.trim()
            ? currentProfile.full_name.trim()
            : "Productor";

      const areaValue = toPositiveStrOrNull(body?.areaValue, 4);
      const areaUnit =
        areaValue && VALID_AREA_UNITS.has(String(body?.areaUnit)) ? String(body?.areaUnit) : null;
      const now = new Date().toISOString();

      let created: Record<string, unknown> | null = null;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const code = generateRecipeCode(8);
        const { data, error } = await admin
          .from("shared_recipes")
          .insert({
            code,
            user_id: authUser.id,
            author_name: authorName,
            title,
            location:
              typeof body?.location === "string" ? body.location.trim().slice(0, 160) || null : null,
            crop_type:
              typeof body?.cropType === "string" ? body.cropType.trim().slice(0, 80) || null : null,
            area_value: areaValue,
            area_unit: areaUnit,
            tanks_count: tanksCount.toFixed(2),
            tank_capacity_liters: tankCap.toFixed(2),
            notes: typeof body?.notes === "string" ? body.notes.trim().slice(0, 800) || null : null,
            items_json: normalizedItems,
            created_at: now,
            updated_at: now,
          })
          .select("*")
          .single();

        if (!error && data) {
          created = data;
          break;
        }
        if (error?.code !== "23505" || attempt === 4) {
          throw error;
        }
      }

      if (!created) {
        return json({ error: "No se pudo generar un código único." }, 500);
      }
      return json({ recipe: mapRecipe(created) }, 201);
    }

    // DELETE /api/v1/recipes/:id
    const delRecipeMatch = path.match(/^\/api\/v1\/recipes\/([^/]+)$/);
    if (method === "DELETE" && delRecipeMatch) {
      const id = delRecipeMatch[1];
      if (!isUuid(id)) return json({ error: "Receta no encontrada." }, 404);
      const { data: existing } = await admin
        .from("shared_recipes")
        .select("id, user_id")
        .eq("id", id)
        .maybeSingle();
      if (!existing || existing.user_id !== authUser.id) {
        return json({ error: "Receta no encontrada." }, 404);
      }
      await admin.from("shared_recipes").delete().eq("id", id);
      return json({ deleted: true, id });
    }

    // GET /api/v1/shared-crops
    if (method === "GET" && path === "/api/v1/shared-crops") {
      const { data: rows, error } = await admin
        .from("shared_crops")
        .select("*")
        .eq("user_id", authUser.id)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return json({ sharedCrops: (rows ?? []).map(mapSharedCrop) });
    }

    // POST /api/v1/shared-crops
    if (method === "POST" && path === "/api/v1/shared-crops") {
      const body = await readJsonBody(req);
      const name = typeof body?.name === "string" ? body.name.trim().slice(0, 140) : "";
      const snapshotRaw =
        body?.snapshot && typeof body.snapshot === "object"
          ? (body.snapshot as Record<string, unknown>)
          : null;

      if (!name || !snapshotRaw) {
        return json({ error: "Datos inválidos para compartir el cultivo." }, 400);
      }

      const authorName =
        typeof currentProfile.username === "string" && currentProfile.username
          ? `@${currentProfile.username}`
          : typeof currentProfile.full_name === "string" && currentProfile.full_name.trim()
            ? currentProfile.full_name.trim()
            : "Productor";

      const areaValue = toPositiveStrOrNull(body?.areaValue, 4);
      const areaUnit =
        areaValue && VALID_AREA_UNITS.has(String(body?.areaUnit)) ? String(body?.areaUnit) : null;
      const latNum = toFiniteNumber(body?.latitude);
      const lngNum = toFiniteNumber(body?.longitude);
      const lat = latNum !== null && latNum >= -90 && latNum <= 90 ? latNum.toFixed(6) : null;
      const lng = lngNum !== null && lngNum >= -180 && lngNum <= 180 ? lngNum.toFixed(6) : null;
      const startedAt = parseIsoDate(body?.startedAt)?.toISOString() ?? new Date().toISOString();
      const projectType = VALID_PROJECT_TYPES.has(String(body?.projectType))
        ? String(body?.projectType)
        : "siembra";

      const safeSummary =
        snapshotRaw.summary && typeof snapshotRaw.summary === "object"
          ? (snapshotRaw.summary as Record<string, unknown>)
          : {};
      const safeApps = Array.isArray(snapshotRaw.applications)
        ? snapshotRaw.applications.slice(0, 200)
        : [];
      const safeStandalone = Array.isArray(snapshotRaw.standaloneInvestments)
        ? snapshotRaw.standaloneInvestments.slice(0, 300)
        : [];

      const normalizedSnapshot = {
        summary: {
          totalInvested: toNonNegativeStr(safeSummary.totalInvested, 2),
          productsTotal: toNonNegativeStr(safeSummary.productsTotal, 2),
          otherExpensesTotal: toNonNegativeStr(safeSummary.otherExpensesTotal, 2),
          tanksTotal: Number(toNonNegativeStr(safeSummary.tanksTotal, 2)),
          applicationsCount: safeApps.length,
          standaloneCount: safeStandalone.length,
        },
        applications: safeApps,
        standaloneInvestments: safeStandalone,
      };

      const now = new Date().toISOString();
      let created: Record<string, unknown> | null = null;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const code = generateRecipeCode(8);
        const { data, error } = await admin
          .from("shared_crops")
          .insert({
            code,
            user_id: authUser.id,
            author_name: authorName,
            name,
            project_type: projectType,
            crop_type:
              typeof body?.cropType === "string" ? body.cropType.trim().slice(0, 80) || null : null,
            location:
              typeof body?.location === "string" ? body.location.trim().slice(0, 160) || null : null,
            latitude: lat,
            longitude: lng,
            area_value: areaValue,
            area_unit: areaUnit,
            started_at: startedAt,
            snapshot_json: normalizedSnapshot,
            created_at: now,
            updated_at: now,
          })
          .select("*")
          .single();

        if (!error && data) {
          created = data;
          break;
        }
        if (error?.code !== "23505" || attempt === 4) {
          throw error;
        }
      }

      if (!created) {
        return json({ error: "No se pudo generar un código único." }, 500);
      }
      return json({ sharedCrop: mapSharedCrop(created) }, 201);
    }

    // DELETE /api/v1/shared-crops/:id
    const delSharedCropMatch = path.match(/^\/api\/v1\/shared-crops\/([^/]+)$/);
    if (method === "DELETE" && delSharedCropMatch) {
      const id = delSharedCropMatch[1];
      if (!isUuid(id)) return json({ error: "Cultivo compartido no encontrado." }, 404);
      const { data: existing } = await admin
        .from("shared_crops")
        .select("id, user_id")
        .eq("id", id)
        .maybeSingle();
      if (!existing || existing.user_id !== authUser.id) {
        return json({ error: "Cultivo compartido no encontrado." }, 404);
      }
      await admin.from("shared_crops").delete().eq("id", id);
      return json({ deleted: true, id });
    }

    // GET /api/v1/catalog/sync
    if (method === "GET" && path === "/api/v1/catalog/sync") {
      const sinceRaw = url.searchParams.get("since");
      const since = sinceRaw ? parseIsoDate(sinceRaw) : null;
      if (sinceRaw && !since) {
        return json({ error: "Parámetro since inválido (ISO-8601 requerido)" }, 400);
      }
      const serverTime = new Date().toISOString();

      const products = await fetchAllRows((from, to) => {
        let q = admin
          .from("products")
          .select("*")
          .or(`user_id.is.null,user_id.eq.${authUser.id}`)
          .order("updated_at", { ascending: true })
          .range(from, to);
        if (since) q = q.gt("updated_at", since.toISOString());
        return q;
      });

      const productIds = new Set(products.map((p) => String(p.id)));
      const allVariants = await fetchAllRows((from, to) => {
        let q = admin
          .from("product_variants")
          .select("*, products!inner(user_id)")
          .or(`user_id.is.null,user_id.eq.${authUser.id}`, { foreignTable: "products" })
          .order("updated_at", { ascending: true })
          .range(from, to);
        if (since) q = q.gt("updated_at", since.toISOString());
        return q;
      });

      void productIds;
      return json({
        serverTime,
        products: products.map(mapProduct),
        productVariants: allVariants.map(mapVariant),
      });
    }

    // GET /api/v1/sync/pull
    if (method === "GET" && path === "/api/v1/sync/pull") {
      const sinceRaw = url.searchParams.get("since");
      const since = sinceRaw ? parseIsoDate(sinceRaw) : null;
      if (sinceRaw && !since) {
        return json({ error: "Parámetro since inválido (ISO-8601 requerido)" }, 400);
      }
      const serverTime = new Date().toISOString();

      const [products, productVariants, crops, applications, investments] = await Promise.all([
        fetchAllRows((from, to) => {
          let q = admin
            .from("products")
            .select("*")
            .eq("user_id", authUser.id)
            .order("updated_at", { ascending: true })
            .range(from, to);
          if (since) q = q.gt("updated_at", since.toISOString());
          return q;
        }),
        fetchAllRows((from, to) => {
          let q = admin
            .from("product_variants")
            .select("*, products!inner(user_id)")
            .eq("products.user_id", authUser.id)
            .order("updated_at", { ascending: true })
            .range(from, to);
          if (since) q = q.gt("updated_at", since.toISOString());
          return q;
        }),
        fetchAllRows((from, to) => {
          let q = admin
            .from("crops")
            .select("*")
            .eq("user_id", authUser.id)
            .order("updated_at", { ascending: true })
            .range(from, to);
          if (since) q = q.gt("updated_at", since.toISOString());
          return q;
        }),
        fetchAllRows((from, to) => {
          let q = admin
            .from("applications")
            .select("*")
            .eq("user_id", authUser.id)
            .order("updated_at", { ascending: true })
            .range(from, to);
          if (since) q = q.gt("updated_at", since.toISOString());
          return q;
        }),
        fetchAllRows((from, to) => {
          let q = admin
            .from("investments")
            .select("*")
            .eq("user_id", authUser.id)
            .order("updated_at", { ascending: true })
            .range(from, to);
          if (since) q = q.gt("updated_at", since.toISOString());
          return q;
        }),
      ]);

      return json({
        serverTime,
        products: products.map(mapProduct),
        productVariants: productVariants.map(mapVariant),
        crops: crops.map(mapCrop),
        applications: applications.map(mapApplication),
        investments: investments.map(mapInvestment),
      });
    }

    // POST /api/v1/sync/push
    if (method === "POST" && path === "/api/v1/sync/push") {
      const body = await readJsonBody(req);
      if (!body) return json({ error: "Lote de sincronización inválido" }, 400);

      const userId = authUser.id;
      const applied = {
        products: 0,
        productVariants: 0,
        crops: 0,
        applications: 0,
        investments: 0,
      };
      const skipped: Array<{ entityType: string; id: string; reason: string }> = [];

      const productCache = new Map<string, { user_id: string | null; unit_type: string } | null>();
      const cropOwnerCache = new Map<string, string | null>();
      const appExistsCache = new Map<string, boolean>();
      const variantExistsCache = new Map<string, boolean>();

      const getProductInfo = async (id: string) => {
        if (productCache.has(id)) return productCache.get(id) ?? null;
        const { data } = await admin
          .from("products")
          .select("user_id, unit_type")
          .eq("id", id)
          .maybeSingle();
        const info = data ? { user_id: data.user_id, unit_type: data.unit_type } : null;
        productCache.set(id, info);
        return info;
      };

      const getCropOwner = async (id: string) => {
        if (cropOwnerCache.has(id)) return cropOwnerCache.get(id) ?? null;
        const { data } = await admin.from("crops").select("user_id").eq("id", id).maybeSingle();
        const owner = data?.user_id ?? null;
        cropOwnerCache.set(id, owner);
        return owner;
      };

      const hasApplication = async (id: string) => {
        if (appExistsCache.has(id)) return appExistsCache.get(id) ?? false;
        const { data } = await admin.from("applications").select("id").eq("id", id).maybeSingle();
        const ok = Boolean(data);
        appExistsCache.set(id, ok);
        return ok;
      };

      const hasVariant = async (id: string) => {
        if (variantExistsCache.has(id)) return variantExistsCache.get(id) ?? false;
        const { data } = await admin
          .from("product_variants")
          .select("id")
          .eq("id", id)
          .maybeSingle();
        const ok = Boolean(data);
        variantExistsCache.set(id, ok);
        return ok;
      };

      // 1. Products
      const rawProducts = Array.isArray(body.products) ? body.products : [];
      for (const raw of rawProducts) {
        const item = raw as Record<string, unknown>;
        const id = String(item.id ?? "");
        if (!isUuid(id)) continue;
        try {
          const incomingUpdatedAt = parseIsoDate(item.updatedAt)?.toISOString() ?? new Date().toISOString();
          const createdAt = parseIsoDate(item.createdAt)?.toISOString() ?? incomingUpdatedAt;
          const unitType = VALID_UNITS.has(String(item.unitType)) ? String(item.unitType) : "ml";
          const category = VALID_CATEGORIES.has(String(item.category)) ? String(item.category) : "otro";
          const data = {
            name: String(item.name ?? "").trim().slice(0, 160) || "Producto",
            category,
            unit_type: unitType,
            active_ingredient:
              typeof item.activeIngredient === "string"
                ? item.activeIngredient.trim().slice(0, 300) || null
                : null,
            recommended_dose:
              typeof item.recommendedDose === "string"
                ? item.recommendedDose.trim().slice(0, 300) || null
                : null,
            is_active: typeof item.isActive === "boolean" ? item.isActive : true,
            updated_at: incomingUpdatedAt,
            deleted_at: parseIsoDate(item.deletedAt)?.toISOString() ?? null,
          };

          const { data: existing } = await admin
            .from("products")
            .select("id, user_id, updated_at")
            .eq("id", id)
            .maybeSingle();

          if (existing) {
            if (existing.user_id !== userId) {
              skipped.push({ entityType: "product", id, reason: "forbidden_owner" });
              continue;
            }
            if (!isNewerOrEqual(incomingUpdatedAt, existing.updated_at)) {
              skipped.push({ entityType: "product", id, reason: "stale" });
              continue;
            }
            const { error } = await admin.from("products").update(data).eq("id", id);
            if (error) throw error;
          } else {
            const { error } = await admin
              .from("products")
              .insert({ id, user_id: userId, ...data, created_at: createdAt });
            if (error) {
              if (error.code === "23505") {
                const { data: race } = await admin
                  .from("products")
                  .select("id, user_id, updated_at")
                  .eq("id", id)
                  .maybeSingle();
                if (!race || race.user_id !== userId) {
                  skipped.push({ entityType: "product", id, reason: "forbidden_owner" });
                  continue;
                }
                if (!isNewerOrEqual(incomingUpdatedAt, race.updated_at)) {
                  skipped.push({ entityType: "product", id, reason: "stale" });
                  continue;
                }
                const { error: updErr } = await admin.from("products").update(data).eq("id", id);
                if (updErr) throw updErr;
              } else {
                throw error;
              }
            }
          }
          productCache.set(id, { user_id: userId, unit_type: unitType });
          applied.products += 1;
        } catch (err) {
          console.error("sync product error", id, err);
          skipped.push({ entityType: "product", id, reason: "db_error" });
        }
      }

      // 2. Product Variants
      const rawVariants = Array.isArray(body.productVariants) ? body.productVariants : [];
      for (const raw of rawVariants) {
        const item = raw as Record<string, unknown>;
        const id = String(item.id ?? "");
        const productId = String(item.productId ?? "");
        if (!isUuid(id) || !isUuid(productId)) continue;
        try {
          const parent = await getProductInfo(productId);
          if (!parent || parent.user_id !== userId) {
            skipped.push({ entityType: "productVariant", id, reason: "forbidden_parent_product" });
            continue;
          }
          const safeSize = toPositiveStrOrNull(item.sizeValue, 4);
          if (!safeSize) {
            skipped.push({ entityType: "productVariant", id, reason: "invalid_size" });
            continue;
          }
          const incomingUpdatedAt = parseIsoDate(item.updatedAt)?.toISOString() ?? new Date().toISOString();
          const createdAt = parseIsoDate(item.createdAt)?.toISOString() ?? incomingUpdatedAt;
          const data = {
            sku: typeof item.sku === "string" ? item.sku.trim().slice(0, 64) || null : null,
            label: String(item.label ?? "").trim().slice(0, 120) || "Presentación",
            unit_type: VALID_UNITS.has(String(item.unitType))
              ? String(item.unitType)
              : parent.unit_type,
            size_value: safeSize,
            pvp_price: toNonNegativeStrOrNull(item.pvpPrice, 2),
            net_price: toNonNegativeStrOrNull(item.netPrice, 2),
            reference_price: toNonNegativeStrOrNull(item.referencePrice, 2),
            updated_at: incomingUpdatedAt,
            deleted_at: parseIsoDate(item.deletedAt)?.toISOString() ?? null,
          };

          const { data: existing } = await admin
            .from("product_variants")
            .select("id, product_id, updated_at")
            .eq("id", id)
            .maybeSingle();

          if (existing) {
            if (existing.product_id !== productId) {
              skipped.push({ entityType: "productVariant", id, reason: "mismatch_product" });
              continue;
            }
            if (!isNewerOrEqual(incomingUpdatedAt, existing.updated_at)) {
              skipped.push({ entityType: "productVariant", id, reason: "stale" });
              continue;
            }
            const { error } = await admin.from("product_variants").update(data).eq("id", id);
            if (error) throw error;
          } else {
            const { error } = await admin
              .from("product_variants")
              .insert({ id, product_id: productId, ...data, created_at: createdAt });
            if (error) throw error;
          }
          variantExistsCache.set(id, true);
          applied.productVariants += 1;
        } catch (err) {
          console.error("sync variant error", id, err);
          skipped.push({ entityType: "productVariant", id, reason: "db_error" });
        }
      }

      // 3. Crops
      const rawCrops = Array.isArray(body.crops) ? body.crops : [];
      for (const raw of rawCrops) {
        const item = raw as Record<string, unknown>;
        const id = String(item.id ?? "");
        if (!isUuid(id)) continue;
        try {
          const incomingUpdatedAt = parseIsoDate(item.updatedAt)?.toISOString() ?? new Date().toISOString();
          const createdAt = parseIsoDate(item.createdAt)?.toISOString() ?? incomingUpdatedAt;
          const startedAt = parseIsoDate(item.startedAt)?.toISOString() ?? createdAt;
          const safeArea = toPositiveStrOrNull(item.areaValue, 4);
          const data = {
            name: String(item.name ?? "").trim().slice(0, 160) || "Siembra",
            project_type: VALID_PROJECT_TYPES.has(String(item.projectType))
              ? String(item.projectType)
              : "siembra",
            location:
              typeof item.location === "string" ? item.location.trim().slice(0, 200) || null : null,
            latitude: toFiniteNumber(item.latitude) !== null ? String(item.latitude) : null,
            longitude: toFiniteNumber(item.longitude) !== null ? String(item.longitude) : null,
            crop_type:
              typeof item.cropType === "string" ? item.cropType.trim().slice(0, 100) || null : null,
            area_value: safeArea,
            area_unit:
              safeArea && VALID_AREA_UNITS.has(String(item.areaUnit)) ? String(item.areaUnit) : null,
            status: VALID_STATUSES.has(String(item.status)) ? String(item.status) : "active",
            started_at: startedAt,
            updated_at: incomingUpdatedAt,
            deleted_at: parseIsoDate(item.deletedAt)?.toISOString() ?? null,
          };

          const { data: existing } = await admin
            .from("crops")
            .select("id, user_id, updated_at")
            .eq("id", id)
            .maybeSingle();

          if (existing) {
            if (existing.user_id !== userId) {
              skipped.push({ entityType: "crop", id, reason: "forbidden_owner" });
              continue;
            }
            if (!isNewerOrEqual(incomingUpdatedAt, existing.updated_at)) {
              skipped.push({ entityType: "crop", id, reason: "stale" });
              continue;
            }
            const { error } = await admin.from("crops").update(data).eq("id", id);
            if (error) throw error;
          } else {
            const { error } = await admin
              .from("crops")
              .insert({ id, user_id: userId, ...data, created_at: createdAt });
            if (error) {
              if (error.code === "23505") {
                const { data: race } = await admin
                  .from("crops")
                  .select("id, user_id, updated_at")
                  .eq("id", id)
                  .maybeSingle();
                if (!race || race.user_id !== userId) {
                  skipped.push({ entityType: "crop", id, reason: "forbidden_owner" });
                  continue;
                }
                if (!isNewerOrEqual(incomingUpdatedAt, race.updated_at)) {
                  skipped.push({ entityType: "crop", id, reason: "stale" });
                  continue;
                }
                const { error: updErr } = await admin.from("crops").update(data).eq("id", id);
                if (updErr) throw updErr;
              } else {
                throw error;
              }
            }
          }
          cropOwnerCache.set(id, userId);
          applied.crops += 1;
        } catch (err) {
          console.error("sync crop error", id, err);
          skipped.push({ entityType: "crop", id, reason: "db_error" });
        }
      }

      // 4. Applications
      const rawApps = Array.isArray(body.applications) ? body.applications : [];
      for (const raw of rawApps) {
        const item = raw as Record<string, unknown>;
        const id = String(item.id ?? "");
        const cropId = String(item.cropId ?? "");
        if (!isUuid(id) || !isUuid(cropId)) continue;
        try {
          const owner = await getCropOwner(cropId);
          if (owner !== userId) {
            skipped.push({ entityType: "application", id, reason: "forbidden_crop" });
            continue;
          }
          const safeTanks = toPositiveStrOrNull(item.tanksCount, 2);
          const safeCap = toPositiveStrOrNull(item.tankCapacityLiters, 2);
          if (!safeTanks || !safeCap) {
            skipped.push({ entityType: "application", id, reason: "invalid_tanks" });
            continue;
          }
          const incomingUpdatedAt = parseIsoDate(item.updatedAt)?.toISOString() ?? new Date().toISOString();
          const createdAt = parseIsoDate(item.createdAt)?.toISOString() ?? incomingUpdatedAt;
          const occurredAt = parseIsoDate(item.occurredAt)?.toISOString() ?? createdAt;
          const data = {
            crop_id: cropId,
            title: String(item.title ?? "").trim().slice(0, 160) || "Fumigación",
            tanks_count: safeTanks,
            tank_capacity_liters: safeCap,
            occurred_at: occurredAt,
            notes: typeof item.notes === "string" ? item.notes.trim().slice(0, 1000) || null : null,
            updated_at: incomingUpdatedAt,
            deleted_at: parseIsoDate(item.deletedAt)?.toISOString() ?? null,
          };

          const { data: existing } = await admin
            .from("applications")
            .select("id, user_id, updated_at")
            .eq("id", id)
            .maybeSingle();

          if (existing) {
            if (existing.user_id !== userId) {
              skipped.push({ entityType: "application", id, reason: "forbidden_owner" });
              continue;
            }
            if (!isNewerOrEqual(incomingUpdatedAt, existing.updated_at)) {
              skipped.push({ entityType: "application", id, reason: "stale" });
              continue;
            }
            const { error } = await admin.from("applications").update(data).eq("id", id);
            if (error) throw error;
          } else {
            const { error } = await admin
              .from("applications")
              .insert({ id, user_id: userId, ...data, created_at: createdAt });
            if (error) {
              if (error.code === "23505") {
                const { data: race } = await admin
                  .from("applications")
                  .select("id, user_id, updated_at")
                  .eq("id", id)
                  .maybeSingle();
                if (!race || race.user_id !== userId) {
                  skipped.push({ entityType: "application", id, reason: "forbidden_owner" });
                  continue;
                }
                if (!isNewerOrEqual(incomingUpdatedAt, race.updated_at)) {
                  skipped.push({ entityType: "application", id, reason: "stale" });
                  continue;
                }
                const { error: updErr } = await admin.from("applications").update(data).eq("id", id);
                if (updErr) throw updErr;
              } else {
                throw error;
              }
            }
          }
          appExistsCache.set(id, true);
          applied.applications += 1;
        } catch (err) {
          console.error("sync application error", id, err);
          skipped.push({ entityType: "application", id, reason: "db_error" });
        }
      }

      // 5. Investments
      const rawInvestments = Array.isArray(body.investments) ? body.investments : [];
      for (const raw of rawInvestments) {
        const item = raw as Record<string, unknown>;
        const id = String(item.id ?? "");
        const cropId = String(item.cropId ?? "");
        if (!isUuid(id) || !isUuid(cropId)) continue;
        try {
          const owner = await getCropOwner(cropId);
          if (owner !== userId) {
            skipped.push({ entityType: "investment", id, reason: "forbidden_crop" });
            continue;
          }

          const safeAppId =
            isUuid(item.applicationId) && (await hasApplication(item.applicationId))
              ? item.applicationId
              : null;
          const safeProductId =
            isUuid(item.productId) && (await getProductInfo(item.productId))
              ? item.productId
              : null;
          const safeVariantId =
            isUuid(item.productVariantId) && (await hasVariant(item.productVariantId))
              ? item.productVariantId
              : null;

          const incomingUpdatedAt = parseIsoDate(item.updatedAt)?.toISOString() ?? new Date().toISOString();
          const createdAt = parseIsoDate(item.createdAt)?.toISOString() ?? incomingUpdatedAt;
          const occurredAt = parseIsoDate(item.occurredAt)?.toISOString() ?? createdAt;
          const data = {
            crop_id: cropId,
            application_id: safeAppId,
            entry_type: item.entryType === "other_expense" ? "other_expense" : "product",
            occurred_at: occurredAt,
            notes: typeof item.notes === "string" ? item.notes.trim().slice(0, 1000) || null : null,
            product_id: safeProductId,
            product_variant_id: safeVariantId,
            product_name_snapshot:
              typeof item.productNameSnapshot === "string"
                ? item.productNameSnapshot.trim().slice(0, 160) || null
                : null,
            unit_type: VALID_UNITS.has(String(item.unitType)) ? String(item.unitType) : null,
            variant_size: toPositiveStrOrNull(item.variantSize, 4),
            unit_price: toNonNegativeStrOrNull(item.unitPrice, 2),
            packages_used: normalizePackagesUsed(item),
            dose_per_tank: toPositiveStrOrNull(item.dosePerTank, 4),
            total_quantity: toPositiveStrOrNull(item.totalQuantity, 4),
            total_cost: toNonNegativeStr(item.totalCost, 2),
            cost_per_unit: toNonNegativeStrOrNull(item.costPerUnit, 6),
            custom_label:
              typeof item.customLabel === "string"
                ? item.customLabel.trim().slice(0, 160) || null
                : null,
            updated_at: incomingUpdatedAt,
            deleted_at: parseIsoDate(item.deletedAt)?.toISOString() ?? null,
          };

          const { data: existing } = await admin
            .from("investments")
            .select("id, user_id, updated_at")
            .eq("id", id)
            .maybeSingle();

          if (existing) {
            if (existing.user_id !== userId) {
              skipped.push({ entityType: "investment", id, reason: "forbidden_owner" });
              continue;
            }
            if (!isNewerOrEqual(incomingUpdatedAt, existing.updated_at)) {
              skipped.push({ entityType: "investment", id, reason: "stale" });
              continue;
            }
            const { error } = await admin.from("investments").update(data).eq("id", id);
            if (error) throw error;
          } else {
            const { error } = await admin
              .from("investments")
              .insert({ id, user_id: userId, ...data, created_at: createdAt });
            if (error) {
              if (error.code === "23505") {
                const { data: race } = await admin
                  .from("investments")
                  .select("id, user_id, updated_at")
                  .eq("id", id)
                  .maybeSingle();
                if (!race || race.user_id !== userId) {
                  skipped.push({ entityType: "investment", id, reason: "forbidden_owner" });
                  continue;
                }
                if (!isNewerOrEqual(incomingUpdatedAt, race.updated_at)) {
                  skipped.push({ entityType: "investment", id, reason: "stale" });
                  continue;
                }
                const { error: updErr } = await admin.from("investments").update(data).eq("id", id);
                if (updErr) throw updErr;
              } else {
                throw error;
              }
            }
          }
          applied.investments += 1;
        } catch (err) {
          console.error("sync investment error", id, err);
          skipped.push({ entityType: "investment", id, reason: "db_error" });
        }
      }

      return json({
        applied,
        skipped,
        serverTime: new Date().toISOString(),
      });
    }

    return json({ error: `Ruta no encontrada: ${method} ${path}` }, 404);
  } catch (err) {
    console.error("brote-api error:", err);
    return json({ error: "Error interno del servidor." }, 500);
  }
});

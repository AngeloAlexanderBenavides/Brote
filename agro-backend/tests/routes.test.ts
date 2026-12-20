import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { buildApp } from '../src/app.js';

const TEST_USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PENDING_USER_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const ADMIN_USER_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const TEST_CROP_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TEST_APP_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const TEST_INV_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

interface MockProfile {
  id: string;
  email: string;
  username: string | null;
  fullName: string | null;
  role: string;
  approvalStatus: string;
  approvedAt: Date | null;
  createdAt: Date;
}

function pickSelect<T extends Record<string, unknown>>(
  row: T,
  select?: Record<string, boolean>
): Record<string, unknown> {
  if (!select) return { ...row };
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(select)) {
    if (v) out[k] = row[k];
  }
  return out;
}

function createMockPrisma() {
  const profiles = new Map<string, MockProfile>([
    [
      TEST_USER_ID,
      {
        id: TEST_USER_ID,
        email: 'agricultor@test.com',
        username: 'agricultor',
        fullName: 'Juan Agricultor',
        role: 'user',
        approvalStatus: 'approved',
        approvedAt: new Date('2026-12-01T10:00:00.000Z'),
        createdAt: new Date('2026-12-01T10:00:00.000Z'),
      },
    ],
    [
      PENDING_USER_ID,
      {
        id: PENDING_USER_ID,
        email: 'nuevo@test.com',
        username: 'nuevo_campo',
        fullName: null,
        role: 'user',
        approvalStatus: 'pending',
        approvedAt: null,
        createdAt: new Date('2026-12-19T10:00:00.000Z'),
      },
    ],
    [
      ADMIN_USER_ID,
      {
        id: ADMIN_USER_ID,
        email: 'admin@test.com',
        username: 'angelo',
        fullName: 'Angelo Admin',
        role: 'admin',
        approvalStatus: 'approved',
        approvedAt: new Date('2026-11-01T10:00:00.000Z'),
        createdAt: new Date('2026-11-01T10:00:00.000Z'),
      },
    ],
  ]);

  const crops = new Map<string, Record<string, unknown>>();
  const applications = new Map<string, Record<string, unknown>>();
  const investments = new Map<string, Record<string, unknown>>();
  const products = new Map<string, Record<string, unknown>>();
  const sharedRecipes = new Map<string, Record<string, unknown>>();

  const mock = {
    $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    $disconnect: vi.fn().mockResolvedValue(undefined),
    $transaction: vi.fn(async (fn: unknown) => {
      if (typeof fn === 'function') return fn(mock);
      return Promise.all(fn as Promise<unknown>[]);
    }),
    profile: {
      upsert: vi.fn(
        ({
          where,
          update,
          create,
          select,
        }: {
          where: { id: string };
          update: Partial<MockProfile>;
          create: { id: string; email: string };
          select?: Record<string, boolean>;
        }) => {
          const existing = profiles.get(where.id);
          const next: MockProfile = existing
            ? { ...existing, ...update }
            : {
                id: create.id,
                email: create.email,
                username: null,
                fullName: null,
                role: 'user',
                approvalStatus: 'pending',
                approvedAt: null,
                createdAt: new Date(),
              };
          profiles.set(where.id, next);
          return Promise.resolve(pickSelect(next as unknown as Record<string, unknown>, select));
        }
      ),
      findUnique: vi.fn(
        ({ where, select }: { where: { id: string }; select?: Record<string, boolean> }) => {
          const row = profiles.get(where.id);
          if (!row) return Promise.resolve(null);
          return Promise.resolve(pickSelect(row as unknown as Record<string, unknown>, select));
        }
      ),
      findFirst: vi.fn(
        ({
          where,
          select,
        }: {
          where: {
            username?: { equals: string; mode?: string };
            id?: { not?: string };
          };
          select?: Record<string, boolean>;
        }) => {
          for (const row of profiles.values()) {
            if (where.id?.not && row.id === where.id.not) continue;
            if (where.username) {
              if (!row.username) continue;
              if (row.username.toLowerCase() !== where.username.equals.toLowerCase()) continue;
            }
            return Promise.resolve(pickSelect(row as unknown as Record<string, unknown>, select));
          }
          return Promise.resolve(null);
        }
      ),
      findMany: vi.fn(({ select }: { select?: Record<string, boolean> }) => {
        const list = Array.from(profiles.values()).map((r) =>
          pickSelect(r as unknown as Record<string, unknown>, select)
        );
        return Promise.resolve(list);
      }),
      update: vi.fn(
        ({
          where,
          data,
          select,
        }: {
          where: { id: string };
          data: Partial<MockProfile>;
          select?: Record<string, boolean>;
        }) => {
          const current = profiles.get(where.id);
          if (!current) throw new Error('Profile not found');
          const next = { ...current, ...data };
          profiles.set(where.id, next);
          return Promise.resolve(pickSelect(next as unknown as Record<string, unknown>, select));
        }
      ),
    },
    sharedRecipe: {
      create: vi.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const row = {
          id: `11111111-1111-4111-8111-${String(sharedRecipes.size + 1).padStart(12, '0')}`,
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        sharedRecipes.set(String(row.id), row);
        return Promise.resolve(row);
      }),
      findUnique: vi.fn(({ where }: { where: { id?: string; code?: string } }) => {
        if (where.id) return Promise.resolve(sharedRecipes.get(where.id) ?? null);
        if (where.code) {
          for (const row of sharedRecipes.values()) {
            if (row.code === where.code) return Promise.resolve(row);
          }
        }
        return Promise.resolve(null);
      }),
      findMany: vi.fn(({ where }: { where: { userId: string } }) => {
        const list = Array.from(sharedRecipes.values()).filter((r) => r.userId === where.userId);
        return Promise.resolve(list);
      }),
      delete: vi.fn(({ where }: { where: { id: string } }) => {
        const row = sharedRecipes.get(where.id) ?? null;
        sharedRecipes.delete(where.id);
        return Promise.resolve(row);
      }),
    },
    product: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(products.get(where.id) ?? null)
      ),
      create: vi.fn(({ data }: { data: Record<string, unknown> }) => {
        products.set(String(data.id), data);
        return Promise.resolve(data);
      }),
      update: vi.fn(({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const current = products.get(where.id) ?? {};
        const next = { ...current, ...data };
        products.set(where.id, next);
        return Promise.resolve(next);
      }),
    },
    productVariant: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null),
    },
    crop: {
      findMany: vi.fn().mockImplementation(() => Promise.resolve(Array.from(crops.values()))),
      findFirst: vi.fn(({ where }: { where: { id: string; userId: string } }) => {
        const crop = crops.get(where.id);
        if (!crop || crop.userId !== where.userId || crop.deletedAt) return Promise.resolve(null);
        return Promise.resolve(crop);
      }),
      findUnique: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(crops.get(where.id) ?? null)
      ),
      create: vi.fn(({ data }: { data: Record<string, unknown> }) => {
        const row = { ...data, deletedAt: data.deletedAt ?? null };
        crops.set(String(data.id), row);
        return Promise.resolve(row);
      }),
      update: vi.fn(({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const current = crops.get(where.id) ?? {};
        const next = { ...current, ...data };
        crops.set(where.id, next);
        return Promise.resolve(next);
      }),
    },
    application: {
      findMany: vi.fn(({ where }: { where: { cropId?: string; userId: string } }) => {
        const list = Array.from(applications.values()).filter(
          (a) =>
            a.userId === where.userId &&
            (!where.cropId || a.cropId === where.cropId) &&
            !a.deletedAt
        );
        return Promise.resolve(list);
      }),
      findFirst: vi.fn(({ where }: { where: { id: string; userId: string } }) => {
        const appRow = applications.get(where.id);
        if (!appRow || appRow.userId !== where.userId || appRow.deletedAt) return Promise.resolve(null);
        return Promise.resolve(appRow);
      }),
      findUnique: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(applications.get(where.id) ?? null)
      ),
      create: vi.fn(({ data }: { data: Record<string, unknown> }) => {
        const row = { ...data, deletedAt: data.deletedAt ?? null };
        applications.set(String(data.id), row);
        return Promise.resolve(row);
      }),
      update: vi.fn(({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const current = applications.get(where.id) ?? {};
        const next = { ...current, ...data };
        applications.set(where.id, next);
        return Promise.resolve(next);
      }),
    },
    investment: {
      findMany: vi.fn(({ where }: { where: { cropId?: string; userId: string } }) => {
        const list = Array.from(investments.values()).filter(
          (i) => i.userId === where.userId && (!where.cropId || i.cropId === where.cropId) && !i.deletedAt
        );
        return Promise.resolve(list);
      }),
      findUnique: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(investments.get(where.id) ?? null)
      ),
      create: vi.fn(({ data }: { data: Record<string, unknown> }) => {
        const row = { ...data, deletedAt: data.deletedAt ?? null };
        investments.set(String(data.id), row);
        return Promise.resolve(row);
      }),
      update: vi.fn(({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const current = investments.get(where.id) ?? {};
        const next = { ...current, ...data };
        investments.set(where.id, next);
        return Promise.resolve(next);
      }),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
  };

  return mock as unknown as PrismaClient;
}

async function createTestApp() {
  const mockPrisma = createMockPrisma();
  return buildApp({
    env: {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_JWKS_URL: 'https://example.supabase.co/auth/v1/.well-known/jwks.json',
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
      CORS_ORIGIN: '*',
      NODE_ENV: 'test',
    },
    prismaClient: mockPrisma,
    verifyToken: async (token) => {
      if (token === 'valid-token') {
        return { id: TEST_USER_ID, email: 'agricultor@test.com' };
      }
      if (token === 'pending-token') {
        return { id: PENDING_USER_ID, email: 'nuevo@test.com' };
      }
      if (token === 'admin-token') {
        return { id: ADMIN_USER_ID, email: 'admin@test.com' };
      }
      throw new Error('Invalid token');
    },
    authenticatePassword: async (email, password) => {
      if (email === 'agricultor@test.com' && password === 'secret123') {
        return { access_token: 'acc-123', refresh_token: 'ref-456' };
      }
      return null;
    },
  });
}

describe('agro-backend API routes', () => {
  it('GET /health responde ok', async () => {
    const app = await createTestApp();
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('ok');
  });

  it('rechaza peticiones sin token Bearer (401)', async () => {
    const app = await createTestApp();
    const res = await app.inject({ method: 'GET', url: '/api/v1/crops' });
    expect(res.statusCode).toBe(401);
  });

  it('GET /api/v1/me asegura perfil del usuario autenticado', async () => {
    const app = await createTestApp();
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { authorization: 'Bearer valid-token' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().profile.id).toBe(TEST_USER_ID);
    expect(res.json().profile.username).toBe('agricultor');
  });

  it('usuario pending es bloqueado en /crops pero puede leer/editar /me', async () => {
    const app = await createTestApp();
    const headers = { authorization: 'Bearer pending-token' };

    const cropsRes = await app.inject({ method: 'GET', url: '/api/v1/crops', headers });
    expect(cropsRes.statusCode).toBe(403);
    expect(cropsRes.json().code).toBe('ACCOUNT_PENDING_APPROVAL');

    const meRes = await app.inject({ method: 'GET', url: '/api/v1/me', headers });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().profile.approvalStatus).toBe('pending');

    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers,
      payload: { username: '@nuevo_usuario' },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().profile.username).toBe('nuevo_usuario');
  });

  it('PATCH /api/v1/me rechaza nombre de usuario duplicado (409)', async () => {
    const app = await createTestApp();
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: { authorization: 'Bearer pending-token' },
      payload: { username: 'ANGELO' },
    });
    expect(res.statusCode).toBe(409);
  });

  it('POST /api/v1/auth/login-username devuelve tokens sin exponer correo y 401 genérico en fallo', async () => {
    const app = await createTestApp();

    const okRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login-username',
      payload: { username: '@agricultor', password: 'secret123' },
    });
    expect(okRes.statusCode).toBe(200);
    expect(okRes.json()).toEqual({ access_token: 'acc-123', refresh_token: 'ref-456' });

    const badPassRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login-username',
      payload: { username: 'agricultor', password: 'wrong' },
    });
    expect(badPassRes.statusCode).toBe(401);
    expect(badPassRes.json().error).toBe('Usuario o contraseña incorrectos.');

    const missingUserRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login-username',
      payload: { username: 'noexiste', password: 'wrong' },
    });
    expect(missingUserRes.statusCode).toBe(401);
    expect(missingUserRes.json().error).toBe('Usuario o contraseña incorrectos.');
  });

  it('admin routes bloquean no-admins y permiten aprobar usuario pendiente', async () => {
    const app = await createTestApp();

    const forbiddenRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/users',
      headers: { authorization: 'Bearer valid-token' },
    });
    expect(forbiddenRes.statusCode).toBe(403);
    expect(forbiddenRes.json().code).toBe('ADMIN_REQUIRED');

    const listRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/users',
      headers: { authorization: 'Bearer admin-token' },
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().users[0].id).toBe(PENDING_USER_ID);

    const approveRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/users/${PENDING_USER_ID}/approval`,
      headers: { authorization: 'Bearer admin-token' },
      payload: { approvalStatus: 'approved' },
    });
    expect(approveRes.statusCode).toBe(200);
    expect(approveRes.json().user.approvalStatus).toBe('approved');

    // Ahora el usuario recién aprobado ya puede entrar a /crops
    const cropsAfterRes = await app.inject({
      method: 'GET',
      url: '/api/v1/crops',
      headers: { authorization: 'Bearer pending-token' },
    });
    expect(cropsAfterRes.statusCode).toBe(200);
  });

  it('POST /api/v1/recipes crea código y GET /api/v1/recipes/:code es público sin auth', async () => {
    const app = await createTestApp();

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/recipes',
      headers: { authorization: 'Bearer valid-token' },
      payload: {
        title: 'Recomendación Papa',
        location: 'Carchi',
        cropType: 'Papa',
        areaValue: 2,
        areaUnit: 'ha',
        tanksCount: 5,
        tankCapacityLiters: 200,
        notes: 'Aplicar en la mañana',
        items: [
          {
            id: 'item-1',
            productName: 'BATALLADOR',
            variantLabel: 'Litro 1 L',
            unitType: 'ml',
            variantSize: 1000,
            unitPrice: 4.5,
            dosePerTank: 250,
          },
        ],
      },
    });
    expect(createRes.statusCode).toBe(201);
    const code = createRes.json().recipe.code as string;
    expect(code).toMatch(/^[A-Z2-9]{8}$/);
    expect(createRes.json().recipe.authorName).toBe('@agricultor');

    // Sin header Authorization
    const publicRes = await app.inject({
      method: 'GET',
      url: `/api/v1/recipes/${code.toLowerCase()}`,
    });
    expect(publicRes.statusCode).toBe(200);
    expect(publicRes.json().recipe.title).toBe('Recomendación Papa');
    expect(publicRes.json().recipe.items).toHaveLength(1);
  });

  it('crea siembra, registra aplicación por tanques y devuelve resumen con tanques', async () => {
    const app = await createTestApp();
    const headers = { authorization: 'Bearer valid-token' };

    const cropRes = await app.inject({
      method: 'POST',
      url: '/api/v1/crops',
      headers,
      payload: {
        id: TEST_CROP_ID,
        name: 'Siembra Quito',
        projectType: 'siembra',
        latitude: -0.180653,
        longitude: -78.467838,
      },
    });
    expect(cropRes.statusCode).toBe(201);

    const appRes = await app.inject({
      method: 'POST',
      url: `/api/v1/crops/${TEST_CROP_ID}/applications`,
      headers,
      payload: {
        id: TEST_APP_ID,
        title: 'Fumigación semana 2',
        tanksCount: 2,
        tankCapacityLiters: 200,
        items: [
          {
            id: TEST_INV_ID,
            inputMode: 'per_tank',
            productNameSnapshot: 'BATALLADOR',
            unitType: 'ml',
            variantSize: 1000,
            unitPrice: 4.47,
            dosePerTank: 250,
          },
        ],
      },
    });
    expect(appRes.statusCode).toBe(201);
    expect(appRes.json().investments[0].totalQuantity).toBe('500.0000');
    expect(appRes.json().investments[0].totalCost).toBe('2.24');

    const summaryRes = await app.inject({
      method: 'GET',
      url: `/api/v1/crops/${TEST_CROP_ID}/summary`,
      headers,
    });
    expect(summaryRes.statusCode).toBe(200);
    expect(summaryRes.json().summary.tanksTotal).toBe('2.00');
    expect(summaryRes.json().summary.avgCostPerTank).toBe('1.12');
  });

  it('POST /api/v1/sync/push sincroniza applications y es idempotente', async () => {
    const app = await createTestApp();
    const headers = { authorization: 'Bearer valid-token' };
    const now = '2026-12-20T12:00:00.000Z';
    const older = '2026-12-20T11:00:00.000Z';

    const firstPush = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      headers,
      payload: {
        crops: [
          {
            id: TEST_CROP_ID,
            name: 'Siembra Quito',
            projectType: 'siembra',
            status: 'active',
            startedAt: now,
            createdAt: now,
            updatedAt: now,
          },
        ],
        applications: [
          {
            id: TEST_APP_ID,
            cropId: TEST_CROP_ID,
            title: 'Jornada 1',
            tanksCount: 3,
            tankCapacityLiters: 200,
            occurredAt: now,
            createdAt: now,
            updatedAt: now,
          },
        ],
      },
    });
    expect(firstPush.statusCode).toBe(200);
    expect(firstPush.json().applied.crops).toBe(1);
    expect(firstPush.json().applied.applications).toBe(1);

    const stalePush = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      headers,
      payload: {
        crops: [
          {
            id: TEST_CROP_ID,
            name: 'Siembra Vieja',
            projectType: 'siembra',
            status: 'active',
            startedAt: older,
            createdAt: older,
            updatedAt: older,
          },
        ],
      },
    });
    expect(stalePush.statusCode).toBe(200);
    expect(stalePush.json().applied.crops).toBe(0);
    expect(stalePush.json().skipped[0].reason).toBe('stale');
  });

  it('POST /api/v1/sync/push maneja peticiones concurrentes y valores numéricos límite sin 500', async () => {
    const app = await createTestApp();
    const headers = { authorization: 'Bearer valid-token' };
    const now = '2026-12-20T12:30:00.000Z';

    const payload = {
      crops: [
        {
          id: TEST_CROP_ID,
          name: 'Siembra Concurrente',
          projectType: 'siembra',
          areaValue: 0,
          areaUnit: 'ha',
          status: 'active',
          startedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      ],
      applications: [
        {
          id: TEST_APP_ID,
          cropId: TEST_CROP_ID,
          title: 'Fumigación Doble',
          tanksCount: 2,
          tankCapacityLiters: 200,
          occurredAt: now,
          createdAt: now,
          updatedAt: now,
        },
      ],
      investments: [
        {
          id: TEST_INV_ID,
          cropId: TEST_CROP_ID,
          applicationId: TEST_APP_ID,
          entryType: 'product',
          occurredAt: now,
          productNameSnapshot: 'Producto Edge',
          unitType: 'ml',
          variantSize: 1000,
          unitPrice: 12,
          packagesUsed: 0,
          dosePerTank: 0,
          totalQuantity: 0,
          totalCost: 0,
          costPerUnit: 0,
          createdAt: now,
          updatedAt: now,
        },
      ],
    };

    const [resA, resB] = await Promise.all([
      app.inject({ method: 'POST', url: '/api/v1/sync/push', headers, payload }),
      app.inject({ method: 'POST', url: '/api/v1/sync/push', headers, payload }),
    ]);

    expect(resA.statusCode).toBe(200);
    expect(resB.statusCode).toBe(200);
    expect(resA.json().applied.crops).toBe(1);
    expect(resB.json().applied.crops).toBe(1);
    expect(resA.json().applied.investments).toBe(1);
  });
});

import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import type { PrismaClient } from '@prisma/client';
import type { AppEnv } from './config/env.js';
import { prismaPlugin } from './plugins/prisma.js';
import { authPlugin, type TokenVerifier } from './plugins/auth.js';
import { meRoutes } from './modules/me/routes.js';
import { authRoutes, type PasswordAuthenticator } from './modules/auth/routes.js';
import { adminRoutes } from './modules/admin/routes.js';
import { recipesRoutes } from './modules/recipes/routes.js';
import { catalogRoutes } from './modules/catalog/routes.js';
import { cropsRoutes } from './modules/crops/routes.js';
import { investmentsRoutes } from './modules/investments/routes.js';
import { applicationsRoutes } from './modules/applications/routes.js';
import { syncRoutes } from './modules/sync/routes.js';

export interface BuildAppOptions {
  env: Pick<
    AppEnv,
    'SUPABASE_URL' | 'SUPABASE_JWKS_URL' | 'SUPABASE_PUBLISHABLE_KEY' | 'CORS_ORIGIN' | 'NODE_ENV'
  >;
  prismaClient?: PrismaClient;
  verifyToken?: TokenVerifier;
  authenticatePassword?: PasswordAuthenticator;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      options.logger ??
      (options.env.NODE_ENV === 'test'
        ? false
        : {
            level: options.env.NODE_ENV === 'production' ? 'info' : 'debug',
          }),
  });

  await app.register(helmet);
  await app.register(cors, {
    origin: options.env.CORS_ORIGIN === '*' ? true : options.env.CORS_ORIGIN.split(','),
  });

  await app.register(prismaPlugin, { prismaClient: options.prismaClient });
  await app.register(authPlugin, {
    supabaseUrl: options.env.SUPABASE_URL,
    jwksUrl: options.env.SUPABASE_JWKS_URL,
    verifyToken: options.verifyToken,
  });

  app.get('/', async () => ({
    app: 'Brote API',
    status: 'ok',
    health: '/health',
  }));

  app.get('/health', async (_request, reply) => {
    try {
      await app.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', database: 'connected', timestamp: new Date().toISOString() };
    } catch (err) {
      app.log.error({ err }, 'Error en healthcheck de base de datos');
      return reply.code(503).send({ status: 'error', database: 'disconnected' });
    }
  });

  await app.register(
    async (api) => {
      await api.register(meRoutes);
      await api.register(authRoutes, {
        supabaseUrl: options.env.SUPABASE_URL,
        supabasePublishableKey: options.env.SUPABASE_PUBLISHABLE_KEY,
        authenticatePassword: options.authenticatePassword,
      });
      await api.register(adminRoutes);
      await api.register(recipesRoutes);
      await api.register(catalogRoutes);
      await api.register(cropsRoutes);
      await api.register(investmentsRoutes);
      await api.register(applicationsRoutes);
      await api.register(syncRoutes);
    },
    { prefix: '/api/v1' }
  );

  return app;
}

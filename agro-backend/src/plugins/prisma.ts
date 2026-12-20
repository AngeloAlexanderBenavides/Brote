import fp from 'fastify-plugin';
import { PrismaClient } from '@prisma/client';

declare module 'fastify' {
  interface FastifyInstance {
    prisma: PrismaClient;
  }
}

export interface PrismaPluginOptions {
  prismaClient?: PrismaClient;
}

export const prismaPlugin = fp<PrismaPluginOptions>(async (fastify, options) => {
  const prisma = options.prismaClient ?? new PrismaClient();
  const shouldManageLifecycle = !options.prismaClient;

  fastify.decorate('prisma', prisma);

  if (shouldManageLifecycle) {
    fastify.addHook('onClose', async () => {
      await prisma.$disconnect();
    });
  }
});

import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import {
  PROFILE_SELECT,
  USERNAME_REGEX,
  ensureUserProfile,
  normalizeUsername,
} from '../../shared/profile.js';

const UpdateMeSchema = z.object({
  username: z.string().min(1).max(40).optional(),
  fullName: z.string().trim().max(80).nullable().optional(),
});

export const meRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/me', { preHandler: fastify.authenticate }, async (request) => {
    const profile = await ensureUserProfile(fastify.prisma, request.user);
    return { profile };
  });

  fastify.patch('/me', { preHandler: fastify.authenticate }, async (request, reply) => {
    const parsed = UpdateMeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }

    await ensureUserProfile(fastify.prisma, request.user);

    const dataToUpdate: { username?: string; fullName?: string | null } = {};

    if (parsed.data.username !== undefined) {
      const normalized = normalizeUsername(parsed.data.username);
      if (!USERNAME_REGEX.test(normalized)) {
        return reply.code(400).send({
          error:
            'El nombre de usuario debe tener entre 3 y 30 caracteres (letras minúsculas, números, punto, guion o guion bajo).',
        });
      }

      const conflict = await fastify.prisma.profile.findFirst({
        where: {
          username: { equals: normalized, mode: 'insensitive' },
          id: { not: request.user.id },
        },
        select: { id: true },
      });

      if (conflict) {
        return reply.code(409).send({ error: 'Ese nombre de usuario ya está en uso.' });
      }

      dataToUpdate.username = normalized;
    }

    if (parsed.data.fullName !== undefined) {
      dataToUpdate.fullName = parsed.data.fullName;
    }

    if (Object.keys(dataToUpdate).length === 0) {
      const profile = await ensureUserProfile(fastify.prisma, request.user);
      return { profile };
    }

    const profile = await fastify.prisma.profile.update({
      where: { id: request.user.id },
      data: dataToUpdate,
      select: PROFILE_SELECT,
    });

    return { profile };
  });
};

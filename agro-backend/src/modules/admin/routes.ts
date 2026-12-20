import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

const ApprovalBodySchema = z.object({
  approvalStatus: z.enum(['approved', 'rejected']),
});

const STATUS_RANK: Record<string, number> = {
  pending: 0,
  rejected: 1,
  approved: 2,
};

const ADMIN_USER_SELECT = {
  id: true,
  email: true,
  username: true,
  fullName: true,
  role: true,
  approvalStatus: true,
  approvedAt: true,
  createdAt: true,
} as const;

export const adminRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/admin/users',
    { preHandler: [fastify.authenticate, fastify.requireAdmin] },
    async () => {
      const rows = await fastify.prisma.profile.findMany({
        select: ADMIN_USER_SELECT,
        orderBy: { createdAt: 'desc' },
      });

      const users = [...rows].sort((a, b) => {
        const ra = STATUS_RANK[a.approvalStatus] ?? 9;
        const rb = STATUS_RANK[b.approvalStatus] ?? 9;
        if (ra !== rb) return ra - rb;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

      return { users };
    }
  );

  fastify.patch<{ Params: { id: string } }>(
    '/admin/users/:id/approval',
    { preHandler: [fastify.authenticate, fastify.requireAdmin] },
    async (request, reply) => {
      const parsed = ApprovalBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Estado inválido', details: parsed.error.flatten() });
      }

      const targetId = request.params.id;
      const nextStatus = parsed.data.approvalStatus;

      if (targetId === request.user.id && nextStatus === 'rejected') {
        return reply.code(400).send({ error: 'No puedes rechazar tu propia cuenta de administrador.' });
      }

      const existing = await fastify.prisma.profile.findUnique({
        where: { id: targetId },
        select: { id: true },
      });
      if (!existing) {
        return reply.code(404).send({ error: 'Usuario no encontrado.' });
      }

      const user = await fastify.prisma.profile.update({
        where: { id: targetId },
        data: {
          approvalStatus: nextStatus,
          approvedAt: nextStatus === 'approved' ? new Date() : null,
        },
        select: ADMIN_USER_SELECT,
      });

      return { user };
    }
  );
};

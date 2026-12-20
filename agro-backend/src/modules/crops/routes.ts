import crypto from 'node:crypto';
import { Decimal } from 'decimal.js';
import type { FastifyPluginAsync } from 'fastify';
import { aggregateCropSummary } from '../../shared/cuadre.js';
import { ensureUserProfile } from '../../shared/profile.js';
import { CreateCropSchema, CropStatusEnum, UpdateCropSchema } from '../../shared/schemas.js';

export const cropsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get<{ Querystring: { status?: string } }>(
    '/crops',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      let statusFilter: string | undefined;
      if (request.query.status) {
        const parsedStatus = CropStatusEnum.safeParse(request.query.status);
        if (!parsedStatus.success) {
          return reply.code(400).send({ error: 'Estado de cultivo inválido' });
        }
        statusFilter = parsedStatus.data;
      }

      const crops = await fastify.prisma.crop.findMany({
        where: {
          userId: request.user.id,
          deletedAt: null,
          ...(statusFilter ? { status: statusFilter } : {}),
        },
        orderBy: { updatedAt: 'desc' },
      });

      return { crops };
    }
  );

  fastify.post('/crops', { preHandler: [fastify.authenticate, fastify.requireApproved] }, async (request, reply) => {
    const parsed = CreateCropSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }

    await ensureUserProfile(fastify.prisma, request.user);

    const data = parsed.data;
    const crop = await fastify.prisma.crop.create({
      data: {
        id: data.id ?? crypto.randomUUID(),
        userId: request.user.id,
        name: data.name,
        projectType: data.projectType,
        location: data.location ?? null,
        latitude: data.latitude != null ? String(data.latitude) : null,
        longitude: data.longitude != null ? String(data.longitude) : null,
        cropType: data.cropType ?? null,
        areaValue: data.areaValue != null ? String(data.areaValue) : null,
        areaUnit: data.areaUnit ?? null,
        status: data.status,
        startedAt: data.startedAt ? new Date(data.startedAt) : new Date(),
      },
    });

    return reply.code(201).send({ crop });
  });

  fastify.patch<{ Params: { id: string } }>(
    '/crops/:id',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const parsed = UpdateCropSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Datos inválidos', details: parsed.error.flatten() });
      }

      const existing = await fastify.prisma.crop.findFirst({
        where: { id: request.params.id, userId: request.user.id, deletedAt: null },
      });
      if (!existing) {
        return reply.code(404).send({ error: 'Cultivo no encontrado' });
      }

      const data = parsed.data;
      const crop = await fastify.prisma.crop.update({
        where: { id: existing.id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.projectType !== undefined ? { projectType: data.projectType } : {}),
          ...(data.location !== undefined ? { location: data.location } : {}),
          ...(data.latitude !== undefined
            ? { latitude: data.latitude != null ? String(data.latitude) : null }
            : {}),
          ...(data.longitude !== undefined
            ? { longitude: data.longitude != null ? String(data.longitude) : null }
            : {}),
          ...(data.cropType !== undefined ? { cropType: data.cropType } : {}),
          ...(data.areaValue !== undefined
            ? { areaValue: data.areaValue != null ? String(data.areaValue) : null }
            : {}),
          ...(data.areaUnit !== undefined ? { areaUnit: data.areaUnit } : {}),
          ...(data.status !== undefined ? { status: data.status } : {}),
          ...(data.startedAt !== undefined ? { startedAt: new Date(data.startedAt) } : {}),
        },
      });

      return { crop };
    }
  );

  fastify.delete<{ Params: { id: string } }>(
    '/crops/:id',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const existing = await fastify.prisma.crop.findFirst({
        where: { id: request.params.id, userId: request.user.id, deletedAt: null },
      });
      if (!existing) {
        return reply.code(404).send({ error: 'Cultivo no encontrado' });
      }

      const now = new Date();
      await fastify.prisma.crop.update({
        where: { id: existing.id },
        data: { deletedAt: now },
      });

      return { deleted: true, id: existing.id, deletedAt: now.toISOString() };
    }
  );

  fastify.get<{ Params: { id: string } }>(
    '/crops/:id/summary',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const crop = await fastify.prisma.crop.findFirst({
        where: { id: request.params.id, userId: request.user.id, deletedAt: null },
      });
      if (!crop) {
        return reply.code(404).send({ error: 'Cultivo no encontrado' });
      }

      const [investments, applications] = await Promise.all([
        fastify.prisma.investment.findMany({
          where: { cropId: crop.id, userId: request.user.id, deletedAt: null },
          select: {
            entryType: true,
            productId: true,
            productNameSnapshot: true,
            unitType: true,
            totalQuantity: true,
            totalCost: true,
            product: { select: { category: true } },
          },
        }),
        fastify.prisma.application.findMany({
          where: { cropId: crop.id, userId: request.user.id, deletedAt: null },
          select: { tanksCount: true },
        }),
      ]);

      const tanksTotal = applications.reduce(
        (acc, a) => acc.plus(new Decimal(a.tanksCount.toString())),
        new Decimal(0)
      );

      const summary = aggregateCropSummary(
        investments.map((inv) => ({
          entryType: inv.entryType,
          productId: inv.productId,
          productNameSnapshot: inv.productNameSnapshot,
          unitType: inv.unitType,
          category: inv.product?.category ?? null,
          totalQuantity: inv.totalQuantity,
          totalCost: inv.totalCost,
        })),
        { tanksTotal: tanksTotal.toString() }
      );
      return { cropId: crop.id, summary };
    }
  );
};

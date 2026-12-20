import crypto from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { CuadreValidationError, calculateTankProductCuadre } from '../../shared/cuadre.js';
import { CreateApplicationSchema } from '../../shared/schemas.js';

export const applicationsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get<{ Params: { id: string } }>(
    '/crops/:id/applications',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const crop = await fastify.prisma.crop.findFirst({
        where: { id: request.params.id, userId: request.user.id, deletedAt: null },
      });
      if (!crop) {
        return reply.code(404).send({ error: 'Siembra / cultivo no encontrado' });
      }

      const applications = await fastify.prisma.application.findMany({
        where: { cropId: crop.id, userId: request.user.id, deletedAt: null },
        include: {
          investments: {
            where: { deletedAt: null },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: { occurredAt: 'desc' },
      });

      return { applications };
    }
  );

  fastify.post<{ Params: { id: string } }>(
    '/crops/:id/applications',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const crop = await fastify.prisma.crop.findFirst({
        where: { id: request.params.id, userId: request.user.id, deletedAt: null },
      });
      if (!crop) {
        return reply.code(404).send({ error: 'Siembra / cultivo no encontrado' });
      }

      const parsed = CreateApplicationSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Datos inválidos', details: parsed.error.flatten() });
      }

      const input = parsed.data;
      const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();
      const applicationId = input.id ?? crypto.randomUUID();

      try {
        const computedItems = input.items.map((item) => {
          const cuadre = calculateTankProductCuadre(
            item.inputMode === 'per_tank'
              ? {
                  inputMode: 'per_tank',
                  tanksCount: input.tanksCount,
                  variantSize: item.variantSize,
                  unitPrice: item.unitPrice,
                  dosePerTank: item.dosePerTank,
                }
              : item.inputMode === 'total'
                ? {
                    inputMode: 'total',
                    tanksCount: input.tanksCount,
                    variantSize: item.variantSize,
                    unitPrice: item.unitPrice,
                    totalQuantity: item.totalQuantity,
                  }
                : {
                    inputMode: 'packages',
                    tanksCount: input.tanksCount,
                    variantSize: item.variantSize,
                    unitPrice: item.unitPrice,
                    packagesUsed: item.packagesUsed,
                  }
          );
          return { item, cuadre };
        });

        const result = await fastify.prisma.$transaction(async (tx) => {
          const appRow = await tx.application.create({
            data: {
              id: applicationId,
              cropId: crop.id,
              userId: request.user.id,
              title: input.title,
              tanksCount: String(input.tanksCount),
              tankCapacityLiters: String(input.tankCapacityLiters),
              occurredAt,
              notes: input.notes ?? null,
            },
          });

          const investmentRows = [];
          for (const { item, cuadre } of computedItems) {
            const inv = await tx.investment.create({
              data: {
                id: item.id ?? crypto.randomUUID(),
                cropId: crop.id,
                userId: request.user.id,
                applicationId: appRow.id,
                entryType: 'product',
                occurredAt,
                notes: item.notes ?? null,
                productId: item.productId ?? null,
                productVariantId: item.productVariantId ?? null,
                productNameSnapshot: item.productNameSnapshot,
                unitType: item.unitType,
                variantSize: cuadre.variantSize,
                unitPrice: cuadre.unitPrice,
                packagesUsed: cuadre.packagesUsed,
                dosePerTank: cuadre.dosePerTank,
                totalQuantity: cuadre.totalQuantity,
                totalCost: cuadre.totalCost,
                costPerUnit: cuadre.costPerUnit,
              },
            });
            investmentRows.push(inv);
          }

          return { application: appRow, investments: investmentRows };
        });

        return reply.code(201).send(result);
      } catch (err) {
        if (err instanceof CuadreValidationError) {
          return reply.code(400).send({ error: err.message });
        }
        throw err;
      }
    }
  );

  fastify.delete<{ Params: { id: string; appId: string } }>(
    '/crops/:id/applications/:appId',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const existing = await fastify.prisma.application.findFirst({
        where: {
          id: request.params.appId,
          cropId: request.params.id,
          userId: request.user.id,
          deletedAt: null,
        },
      });
      if (!existing) {
        return reply.code(404).send({ error: 'Aplicación no encontrada' });
      }

      const now = new Date();
      await fastify.prisma.$transaction([
        fastify.prisma.application.update({
          where: { id: existing.id },
          data: { deletedAt: now },
        }),
        fastify.prisma.investment.updateMany({
          where: { applicationId: existing.id, userId: request.user.id, deletedAt: null },
          data: { deletedAt: now },
        }),
      ]);

      return { deleted: true, id: existing.id, deletedAt: now.toISOString() };
    }
  );
};

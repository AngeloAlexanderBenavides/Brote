import crypto from 'node:crypto';
import { Decimal } from 'decimal.js';
import type { FastifyPluginAsync } from 'fastify';
import { CuadreValidationError, calculateProductCuadre } from '../../shared/cuadre.js';
import { CreateInvestmentSchema, UpdateInvestmentSchema } from '../../shared/schemas.js';

export const investmentsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get<{ Params: { id: string } }>(
    '/crops/:id/investments',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const crop = await fastify.prisma.crop.findFirst({
        where: { id: request.params.id, userId: request.user.id, deletedAt: null },
      });
      if (!crop) {
        return reply.code(404).send({ error: 'Cultivo no encontrado' });
      }

      const investments = await fastify.prisma.investment.findMany({
        where: { cropId: crop.id, userId: request.user.id, deletedAt: null },
        orderBy: { occurredAt: 'desc' },
      });

      return { investments };
    }
  );

  fastify.post<{ Params: { id: string } }>(
    '/crops/:id/investments',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const crop = await fastify.prisma.crop.findFirst({
        where: { id: request.params.id, userId: request.user.id, deletedAt: null },
      });
      if (!crop) {
        return reply.code(404).send({ error: 'Cultivo no encontrado' });
      }

      const parsed = CreateInvestmentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Datos inválidos', details: parsed.error.flatten() });
      }

      const input = parsed.data;
      const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();
      const id = input.id ?? crypto.randomUUID();

      if (input.entryType === 'other_expense') {
        const totalCost = new Decimal(input.totalCost);
        if (!totalCost.isFinite() || totalCost.lt(0)) {
          return reply.code(400).send({ error: 'totalCost no puede ser negativo' });
        }

        const investment = await fastify.prisma.investment.create({
          data: {
            id,
            cropId: crop.id,
            userId: request.user.id,
            entryType: 'other_expense',
            occurredAt,
            notes: input.notes ?? null,
            customLabel: input.customLabel,
            totalCost: totalCost.toFixed(2),
          },
        });

        return reply.code(201).send({ investment });
      }

      try {
        const cuadre = calculateProductCuadre(
          input.mode === 'packages'
            ? {
                mode: 'packages',
                variantSize: input.variantSize,
                unitPrice: input.unitPrice,
                packagesUsed: input.packagesUsed,
              }
            : {
                mode: 'dosage',
                variantSize: input.variantSize,
                unitPrice: input.unitPrice,
                totalQuantity: input.totalQuantity,
              }
        );

        const investment = await fastify.prisma.investment.create({
          data: {
            id,
            cropId: crop.id,
            userId: request.user.id,
            applicationId: input.applicationId ?? null,
            entryType: 'product',
            occurredAt,
            notes: input.notes ?? null,
            productId: input.productId ?? null,
            productVariantId: input.productVariantId ?? null,
            productNameSnapshot: input.productNameSnapshot,
            unitType: input.unitType,
            variantSize: cuadre.variantSize,
            unitPrice: cuadre.unitPrice,
            packagesUsed: cuadre.packagesUsed,
            dosePerTank: input.dosePerTank != null ? String(input.dosePerTank) : null,
            totalQuantity: cuadre.totalQuantity,
            totalCost: cuadre.totalCost,
            costPerUnit: cuadre.costPerUnit,
          },
        });

        return reply.code(201).send({ investment, cuadre });
      } catch (err) {
        if (err instanceof CuadreValidationError) {
          return reply.code(400).send({ error: err.message });
        }
        throw err;
      }
    }
  );

  fastify.patch<{ Params: { id: string; invId: string } }>(
    '/crops/:id/investments/:invId',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const existing = await fastify.prisma.investment.findFirst({
        where: {
          id: request.params.invId,
          cropId: request.params.id,
          userId: request.user.id,
          deletedAt: null,
        },
      });
      if (!existing) {
        return reply.code(404).send({ error: 'Inversión no encontrada' });
      }

      const parsed = UpdateInvestmentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Datos inválidos', details: parsed.error.flatten() });
      }

      const data = parsed.data;

      if (existing.entryType === 'other_expense') {
        const nextTotalCost =
          data.totalCost !== undefined ? new Decimal(data.totalCost) : new Decimal(existing.totalCost.toString());
        if (!nextTotalCost.isFinite() || nextTotalCost.lt(0)) {
          return reply.code(400).send({ error: 'totalCost no puede ser negativo' });
        }

        const investment = await fastify.prisma.investment.update({
          where: { id: existing.id },
          data: {
            ...(data.occurredAt ? { occurredAt: new Date(data.occurredAt) } : {}),
            ...(data.notes !== undefined ? { notes: data.notes } : {}),
            ...(data.customLabel !== undefined ? { customLabel: data.customLabel } : {}),
            totalCost: nextTotalCost.toFixed(2),
          },
        });
        return { investment };
      }

      const variantSize = data.variantSize ?? existing.variantSize?.toString();
      const unitPrice = data.unitPrice ?? existing.unitPrice?.toString();
      if (!variantSize || !unitPrice) {
        return reply.code(400).send({ error: 'Faltan datos base de presentación o precio' });
      }

      try {
        const mode = data.mode ?? (data.totalQuantity !== undefined ? 'dosage' : 'packages');
        const cuadre =
          mode === 'dosage'
            ? calculateProductCuadre({
                mode: 'dosage',
                variantSize,
                unitPrice,
                totalQuantity: data.totalQuantity ?? existing.totalQuantity?.toString() ?? '0',
              })
            : calculateProductCuadre({
                mode: 'packages',
                variantSize,
                unitPrice,
                packagesUsed: data.packagesUsed ?? existing.packagesUsed?.toString() ?? '0',
              });

        const investment = await fastify.prisma.investment.update({
          where: { id: existing.id },
          data: {
            ...(data.occurredAt ? { occurredAt: new Date(data.occurredAt) } : {}),
            ...(data.notes !== undefined ? { notes: data.notes } : {}),
            ...(data.productNameSnapshot !== undefined
              ? { productNameSnapshot: data.productNameSnapshot }
              : {}),
            ...(data.unitType !== undefined ? { unitType: data.unitType } : {}),
            variantSize: cuadre.variantSize,
            unitPrice: cuadre.unitPrice,
            packagesUsed: cuadre.packagesUsed,
            totalQuantity: cuadre.totalQuantity,
            totalCost: cuadre.totalCost,
            costPerUnit: cuadre.costPerUnit,
          },
        });

        return { investment, cuadre };
      } catch (err) {
        if (err instanceof CuadreValidationError) {
          return reply.code(400).send({ error: err.message });
        }
        throw err;
      }
    }
  );

  fastify.delete<{ Params: { id: string; invId: string } }>(
    '/crops/:id/investments/:invId',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const existing = await fastify.prisma.investment.findFirst({
        where: {
          id: request.params.invId,
          cropId: request.params.id,
          userId: request.user.id,
          deletedAt: null,
        },
      });
      if (!existing) {
        return reply.code(404).send({ error: 'Inversión no encontrada' });
      }

      const now = new Date();
      await fastify.prisma.investment.update({
        where: { id: existing.id },
        data: { deletedAt: now },
      });

      return { deleted: true, id: existing.id, deletedAt: now.toISOString() };
    }
  );
};

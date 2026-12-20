import crypto from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRecipeCode(length = 8): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

const RecipeItemSchema = z.object({
  id: z.string().min(1).max(80),
  productId: z.string().uuid().nullable().optional(),
  productVariantId: z.string().uuid().nullable().optional(),
  productName: z.string().trim().min(1).max(160),
  variantLabel: z.string().trim().min(1).max(120),
  unitType: z.enum(['ml', 'g', 'u']),
  variantSize: z.coerce.number().positive(),
  unitPrice: z.coerce.number().min(0),
  dosePerTank: z.coerce.number().positive(),
});

const CreateRecipeSchema = z.object({
  title: z.string().trim().min(1).max(140),
  location: z.string().trim().max(160).nullable().optional(),
  cropType: z.string().trim().max(80).nullable().optional(),
  areaValue: z.coerce.number().positive().nullable().optional(),
  areaUnit: z.enum(['ha', 'm2']).nullable().optional(),
  tanksCount: z.coerce.number().positive(),
  tankCapacityLiters: z.coerce.number().positive().default(200),
  notes: z.string().trim().max(800).nullable().optional(),
  items: z.array(RecipeItemSchema).min(1).max(60),
});

function serializeRecipe(row: {
  id: string;
  code: string;
  userId: string;
  authorName: string;
  title: string;
  location: string | null;
  cropType: string | null;
  areaValue: { toString(): string } | string | number | null;
  areaUnit: string | null;
  tanksCount: { toString(): string } | string | number;
  tankCapacityLiters: { toString(): string } | string | number;
  notes: string | null;
  itemsJson: unknown;
  createdAt: Date | string;
  updatedAt: Date | string;
}) {
  return {
    id: row.id,
    code: row.code,
    userId: row.userId,
    authorName: row.authorName,
    title: row.title,
    location: row.location,
    cropType: row.cropType,
    areaValue: row.areaValue != null ? Number(row.areaValue.toString()) : null,
    areaUnit: row.areaUnit,
    tanksCount: Number(row.tanksCount.toString()),
    tankCapacityLiters: Number(row.tankCapacityLiters.toString()),
    notes: row.notes,
    items: Array.isArray(row.itemsJson) ? row.itemsJson : [],
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : row.updatedAt,
  };
}

export const recipesRoutes: FastifyPluginAsync = async (fastify) => {
  // Ruta PÚBLICA: cualquiera puede abrir y simular una receta compartida sin iniciar sesión
  fastify.get<{ Params: { code: string } }>('/recipes/:code', async (request, reply) => {
    const code = request.params.code.trim().toUpperCase();
    if (!code || code.length < 4 || code.length > 16) {
      return reply.code(404).send({ error: 'Receta no encontrada o enlace inválido.' });
    }

    const row = await fastify.prisma.sharedRecipe.findUnique({ where: { code } });
    if (!row) {
      return reply.code(404).send({ error: 'Receta no encontrada o enlace inválido.' });
    }

    return { recipe: serializeRecipe(row) };
  });

  fastify.get(
    '/recipes',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request) => {
      const rows = await fastify.prisma.sharedRecipe.findMany({
        where: { userId: request.user.id },
        orderBy: { createdAt: 'desc' },
        take: 30,
      });
      return { recipes: rows.map(serializeRecipe) };
    }
  );

  fastify.post(
    '/recipes',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const parsed = CreateRecipeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Datos inválidos', details: parsed.error.flatten() });
      }

      const data = parsed.data;
      const profile = request.profile;
      const authorName = profile?.username
        ? `@${profile.username}`
        : profile?.fullName?.trim() || 'Productor';

      const normalizedItems = data.items.map((item) => ({
        id: item.id,
        productId: item.productId ?? null,
        productVariantId: item.productVariantId ?? null,
        productName: item.productName,
        variantLabel: item.variantLabel,
        unitType: item.unitType,
        variantSize: item.variantSize,
        unitPrice: item.unitPrice,
        dosePerTank: item.dosePerTank,
      }));

      let created = null;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const code = generateRecipeCode(8);
        try {
          created = await fastify.prisma.sharedRecipe.create({
            data: {
              code,
              userId: request.user.id,
              authorName,
              title: data.title,
              location: data.location ?? null,
              cropType: data.cropType ?? null,
              areaValue: data.areaValue != null ? String(data.areaValue) : null,
              areaUnit: data.areaUnit ?? null,
              tanksCount: String(data.tanksCount),
              tankCapacityLiters: String(data.tankCapacityLiters),
              notes: data.notes ?? null,
              itemsJson: normalizedItems,
            },
          });
          break;
        } catch (err) {
          const isUnique =
            typeof err === 'object' &&
            err !== null &&
            'code' in err &&
            (err as { code?: string }).code === 'P2002';
          if (!isUnique || attempt === 4) {
            throw err;
          }
        }
      }

      if (!created) {
        return reply.code(500).send({ error: 'No se pudo generar un código único.' });
      }

      return reply.code(201).send({ recipe: serializeRecipe(created) });
    }
  );

  fastify.delete<{ Params: { id: string } }>(
    '/recipes/:id',
    { preHandler: [fastify.authenticate, fastify.requireApproved] },
    async (request, reply) => {
      const existing = await fastify.prisma.sharedRecipe.findUnique({
        where: { id: request.params.id },
        select: { id: true, userId: true },
      });
      if (!existing || existing.userId !== request.user.id) {
        return reply.code(404).send({ error: 'Receta no encontrada.' });
      }

      await fastify.prisma.sharedRecipe.delete({ where: { id: existing.id } });
      return { deleted: true, id: existing.id };
    }
  );
};

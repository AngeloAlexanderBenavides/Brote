import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface CatalogVariantSeed {
  id: string;
  sku: string | null;
  label: string;
  unitType: 'ml' | 'g' | 'u';
  sizeValue: string;
  pvpPrice: string | null;
  netPrice: string | null;
  referencePrice: string | null;
}

interface CatalogProductSeed {
  id: string;
  name: string;
  category: string;
  unitType: 'ml' | 'g' | 'u';
  activeIngredient: string | null;
  recommendedDose: string | null;
  variants: CatalogVariantSeed[];
}

async function main(): Promise<void> {
  const catalogPath = resolve(process.cwd(), 'prisma', 'lp_agricola_catalog.json');
  const catalog = JSON.parse(readFileSync(catalogPath, 'utf-8')) as CatalogProductSeed[];

  // Limpiar los 10 productos de prueba antiguos si no existen referencias
  const legacyDummyIds = Array.from(
    { length: 10 },
    (_, i) => `11111111-1111-4111-8111-${String(i + 1).padStart(12, '0')}`
  );
  await prisma.product.deleteMany({
    where: {
      id: { in: legacyDummyIds },
    },
  });

  let variantsCount = 0;

  for (const product of catalog) {
    await prisma.product.upsert({
      where: { id: product.id },
      update: {
        name: product.name,
        category: product.category,
        unitType: product.unitType,
        activeIngredient: product.activeIngredient,
        recommendedDose: product.recommendedDose,
        isActive: true,
        deletedAt: null,
      },
      create: {
        id: product.id,
        userId: null,
        name: product.name,
        category: product.category,
        unitType: product.unitType,
        activeIngredient: product.activeIngredient,
        recommendedDose: product.recommendedDose,
        isActive: true,
      },
    });

    for (const variant of product.variants) {
      await prisma.productVariant.upsert({
        where: { id: variant.id },
        update: {
          sku: variant.sku,
          label: variant.label,
          unitType: variant.unitType,
          sizeValue: variant.sizeValue,
          pvpPrice: variant.pvpPrice,
          netPrice: variant.netPrice,
          referencePrice: variant.referencePrice,
          deletedAt: null,
        },
        create: {
          id: variant.id,
          productId: product.id,
          sku: variant.sku,
          label: variant.label,
          unitType: variant.unitType,
          sizeValue: variant.sizeValue,
          pvpPrice: variant.pvpPrice,
          netPrice: variant.netPrice,
          referencePrice: variant.referencePrice,
        },
      });
      variantsCount += 1;
    }
  }

  console.log(`Seeded LP Agricola catalog: ${catalog.length} products, ${variantsCount} variants.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

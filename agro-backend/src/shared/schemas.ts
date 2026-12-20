import { z } from 'zod';

export const ProductCategoryEnum = z.enum([
  'herbicida',
  'fungicida',
  'fertilizante',
  'insecticida',
  'coadyuvante',
  'nematicida',
  'biologico',
  'metalosato',
  'plantula',
  'otro',
]);

export const UnitTypeEnum = z.enum(['ml', 'g', 'u']);
export const CropStatusEnum = z.enum(['active', 'harvested', 'archived']);
export const ProjectTypeEnum = z.enum(['siembra', 'lote', 'invernadero', 'proyecto', 'otro']);
export const AreaUnitEnum = z.enum(['ha', 'm2']);

export const DecimalInputSchema = z.union([z.number(), z.string().trim().min(1)]).refine(
  (val) => !Number.isNaN(Number(val)),
  { message: 'Valor numérico inválido' }
);

export const CreateVariantSchema = z.object({
  id: z.string().uuid().optional(),
  sku: z.string().trim().max(64).nullable().optional(),
  label: z.string().trim().min(1).max(120),
  unitType: UnitTypeEnum.optional(),
  sizeValue: DecimalInputSchema,
  pvpPrice: DecimalInputSchema.nullable().optional(),
  netPrice: DecimalInputSchema.nullable().optional(),
  referencePrice: DecimalInputSchema.nullable().optional(),
});

export const CreateProductSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(160),
  category: ProductCategoryEnum.default('otro'),
  unitType: UnitTypeEnum,
  activeIngredient: z.string().trim().max(300).nullable().optional(),
  recommendedDose: z.string().trim().max(300).nullable().optional(),
  variants: z.array(CreateVariantSchema).max(20).optional(),
});

export const UpdateProductSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  category: ProductCategoryEnum.optional(),
  unitType: UnitTypeEnum.optional(),
  activeIngredient: z.string().trim().max(300).nullable().optional(),
  recommendedDose: z.string().trim().max(300).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const CreateCropSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(160),
  projectType: ProjectTypeEnum.default('siembra'),
  location: z.string().trim().max(200).nullable().optional(),
  latitude: DecimalInputSchema.nullable().optional(),
  longitude: DecimalInputSchema.nullable().optional(),
  cropType: z.string().trim().max(100).nullable().optional(),
  areaValue: DecimalInputSchema.nullable().optional(),
  areaUnit: AreaUnitEnum.nullable().optional(),
  status: CropStatusEnum.default('active'),
  startedAt: z.string().datetime().optional(),
});

export const UpdateCropSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  projectType: ProjectTypeEnum.optional(),
  location: z.string().trim().max(200).nullable().optional(),
  latitude: DecimalInputSchema.nullable().optional(),
  longitude: DecimalInputSchema.nullable().optional(),
  cropType: z.string().trim().max(100).nullable().optional(),
  areaValue: DecimalInputSchema.nullable().optional(),
  areaUnit: AreaUnitEnum.nullable().optional(),
  status: CropStatusEnum.optional(),
  startedAt: z.string().datetime().optional(),
});

const ApplicationItemBase = z.object({
  id: z.string().uuid().optional(),
  productId: z.string().uuid().nullable().optional(),
  productVariantId: z.string().uuid().nullable().optional(),
  productNameSnapshot: z.string().trim().min(1).max(160),
  unitType: UnitTypeEnum,
  variantSize: DecimalInputSchema,
  unitPrice: DecimalInputSchema,
  notes: z.string().trim().max(500).nullable().optional(),
});

export const CreateApplicationItemSchema = z.discriminatedUnion('inputMode', [
  ApplicationItemBase.extend({ inputMode: z.literal('per_tank'), dosePerTank: DecimalInputSchema }),
  ApplicationItemBase.extend({ inputMode: z.literal('total'), totalQuantity: DecimalInputSchema }),
  ApplicationItemBase.extend({ inputMode: z.literal('packages'), packagesUsed: DecimalInputSchema }),
]);

export const CreateApplicationSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(160),
  tanksCount: DecimalInputSchema,
  tankCapacityLiters: DecimalInputSchema.default(200),
  occurredAt: z.string().datetime().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z.array(CreateApplicationItemSchema).min(1).max(50),
});

const ProductInvestmentBaseSchema = z.object({
  id: z.string().uuid().optional(),
  applicationId: z.string().uuid().nullable().optional(),
  entryType: z.literal('product'),
  occurredAt: z.string().datetime().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  productId: z.string().uuid().nullable().optional(),
  productVariantId: z.string().uuid().nullable().optional(),
  productNameSnapshot: z.string().trim().min(1).max(160),
  unitType: UnitTypeEnum,
  variantSize: DecimalInputSchema,
  unitPrice: DecimalInputSchema,
  dosePerTank: DecimalInputSchema.nullable().optional(),
});

export const CreateProductInvestmentSchema = z.discriminatedUnion('mode', [
  ProductInvestmentBaseSchema.extend({
    mode: z.literal('packages'),
    packagesUsed: DecimalInputSchema,
  }),
  ProductInvestmentBaseSchema.extend({
    mode: z.literal('dosage'),
    totalQuantity: DecimalInputSchema,
  }),
]);

export const CreateOtherExpenseSchema = z.object({
  id: z.string().uuid().optional(),
  entryType: z.literal('other_expense'),
  occurredAt: z.string().datetime().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  customLabel: z.string().trim().min(1).max(160),
  totalCost: DecimalInputSchema,
});

export const CreateInvestmentSchema = z.union([
  CreateProductInvestmentSchema,
  CreateOtherExpenseSchema,
]);

export const UpdateInvestmentSchema = z.object({
  occurredAt: z.string().datetime().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  customLabel: z.string().trim().min(1).max(160).optional(),
  totalCost: DecimalInputSchema.optional(),
  productNameSnapshot: z.string().trim().min(1).max(160).optional(),
  unitType: UnitTypeEnum.optional(),
  variantSize: DecimalInputSchema.optional(),
  unitPrice: DecimalInputSchema.optional(),
  mode: z.enum(['packages', 'dosage']).optional(),
  packagesUsed: DecimalInputSchema.optional(),
  totalQuantity: DecimalInputSchema.optional(),
});

export const SyncProductSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(160),
  category: ProductCategoryEnum,
  unitType: UnitTypeEnum,
  activeIngredient: z.string().trim().max(300).nullable().optional(),
  recommendedDose: z.string().trim().max(300).nullable().optional(),
  isActive: z.boolean().default(true),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deletedAt: z.string().datetime().nullable().optional(),
});

export const SyncProductVariantSchema = z.object({
  id: z.string().uuid(),
  productId: z.string().uuid(),
  sku: z.string().trim().max(64).nullable().optional(),
  label: z.string().trim().min(1).max(120),
  unitType: UnitTypeEnum.nullable().optional(),
  sizeValue: DecimalInputSchema,
  pvpPrice: DecimalInputSchema.nullable().optional(),
  netPrice: DecimalInputSchema.nullable().optional(),
  referencePrice: DecimalInputSchema.nullable().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deletedAt: z.string().datetime().nullable().optional(),
});

export const SyncCropSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(160),
  projectType: ProjectTypeEnum.default('siembra'),
  location: z.string().trim().max(200).nullable().optional(),
  latitude: DecimalInputSchema.nullable().optional(),
  longitude: DecimalInputSchema.nullable().optional(),
  cropType: z.string().trim().max(100).nullable().optional(),
  areaValue: DecimalInputSchema.nullable().optional(),
  areaUnit: AreaUnitEnum.nullable().optional(),
  status: CropStatusEnum,
  startedAt: z.string().datetime(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deletedAt: z.string().datetime().nullable().optional(),
});

export const SyncApplicationSchema = z.object({
  id: z.string().uuid(),
  cropId: z.string().uuid(),
  title: z.string().trim().min(1).max(160),
  tanksCount: DecimalInputSchema,
  tankCapacityLiters: DecimalInputSchema,
  occurredAt: z.string().datetime(),
  notes: z.string().trim().max(1000).nullable().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deletedAt: z.string().datetime().nullable().optional(),
});

export const SyncInvestmentSchema = z.object({
  id: z.string().uuid(),
  cropId: z.string().uuid(),
  applicationId: z.string().uuid().nullable().optional(),
  entryType: z.enum(['product', 'other_expense']),
  occurredAt: z.string().datetime(),
  notes: z.string().trim().max(1000).nullable().optional(),
  productId: z.string().uuid().nullable().optional(),
  productVariantId: z.string().uuid().nullable().optional(),
  productNameSnapshot: z.string().trim().max(160).nullable().optional(),
  unitType: UnitTypeEnum.nullable().optional(),
  variantSize: DecimalInputSchema.nullable().optional(),
  unitPrice: DecimalInputSchema.nullable().optional(),
  packagesUsed: DecimalInputSchema.nullable().optional(),
  dosePerTank: DecimalInputSchema.nullable().optional(),
  totalQuantity: DecimalInputSchema.nullable().optional(),
  totalCost: DecimalInputSchema,
  costPerUnit: DecimalInputSchema.nullable().optional(),
  customLabel: z.string().trim().max(160).nullable().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deletedAt: z.string().datetime().nullable().optional(),
});

export const SyncPushSchema = z.object({
  products: z.array(SyncProductSchema).default([]),
  productVariants: z.array(SyncProductVariantSchema).default([]),
  crops: z.array(SyncCropSchema).default([]),
  applications: z.array(SyncApplicationSchema).default([]),
  investments: z.array(SyncInvestmentSchema).default([]),
});

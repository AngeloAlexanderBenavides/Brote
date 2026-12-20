import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const products = sqliteTable(
  'products',
  {
    id: text('id').primaryKey(),
    userId: text('user_id'),
    name: text('name').notNull(),
    category: text('category').notNull(),
    unitType: text('unit_type').notNull(), // 'ml' | 'g' | 'u'
    activeIngredient: text('active_ingredient'),
    recommendedDose: text('recommended_dose'),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [index('idx_sqlite_products_name').on(table.name)]
);

export const productVariants = sqliteTable(
  'product_variants',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    sku: text('sku'),
    label: text('label').notNull(),
    unitType: text('unit_type'), // 'ml' | 'g' | 'u'
    sizeValue: text('size_value').notNull(),
    pvpPrice: text('pvp_price'),
    netPrice: text('net_price'),
    referencePrice: text('reference_price'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [index('idx_sqlite_variants_product').on(table.productId)]
);

export const crops = sqliteTable(
  'crops',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    name: text('name').notNull(),
    projectType: text('project_type').notNull().default('siembra'), // 'siembra' | 'lote' | 'invernadero' | 'proyecto' | 'otro'
    location: text('location'),
    latitude: text('latitude'),
    longitude: text('longitude'),
    cropType: text('crop_type'),
    areaValue: text('area_value'),
    areaUnit: text('area_unit'),
    status: text('status').notNull().default('active'),
    startedAt: text('started_at').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [index('idx_sqlite_crops_user').on(table.userId)]
);

export const applications = sqliteTable(
  'applications',
  {
    id: text('id').primaryKey(),
    cropId: text('crop_id')
      .notNull()
      .references(() => crops.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull(),
    title: text('title').notNull(),
    tanksCount: text('tanks_count').notNull(),
    tankCapacityLiters: text('tank_capacity_liters').notNull().default('200'),
    occurredAt: text('occurred_at').notNull(),
    notes: text('notes'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [index('idx_sqlite_applications_crop').on(table.cropId)]
);

export const investments = sqliteTable(
  'investments',
  {
    id: text('id').primaryKey(),
    cropId: text('crop_id')
      .notNull()
      .references(() => crops.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull(),
    applicationId: text('application_id'),
    entryType: text('entry_type').notNull(), // 'product' | 'other_expense'
    occurredAt: text('occurred_at').notNull(),
    notes: text('notes'),
    productId: text('product_id'),
    productVariantId: text('product_variant_id'),
    productNameSnapshot: text('product_name_snapshot'),
    unitType: text('unit_type'), // 'ml' | 'g' | 'u'
    variantSize: text('variant_size'),
    unitPrice: text('unit_price'),
    packagesUsed: text('packages_used'),
    dosePerTank: text('dose_per_tank'),
    totalQuantity: text('total_quantity'),
    totalCost: text('total_cost').notNull(),
    costPerUnit: text('cost_per_unit'),
    customLabel: text('custom_label'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_sqlite_investments_crop').on(table.cropId),
    index('idx_sqlite_investments_app').on(table.applicationId),
  ]
);

export const syncQueue = sqliteTable('sync_queue', {
  id: text('id').primaryKey(),
  entityType: text('entity_type').notNull(), // 'product' | 'product_variant' | 'crop' | 'application' | 'investment'
  entityId: text('entity_id').notNull(),
  operation: text('operation').notNull(), // 'upsert' | 'delete'
  payloadJson: text('payload_json').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'processing' | 'failed'
  retryCount: integer('retry_count').notNull().default(0),
  lastError: text('last_error'),
  createdAt: text('created_at').notNull(),
});

export const syncMeta = sqliteTable('sync_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

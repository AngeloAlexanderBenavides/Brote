import * as SQLite from 'expo-sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import * as schema from './schema';

export const expoDb = SQLite.openDatabaseSync('agro_registro.db');
export const db = drizzle(expoDb, { schema });

let initialized = false;

function ensureColumn(table: string, column: string, definition: string): void {
  const columns = expoDb.getAllSync<{ name: string }>(`PRAGMA table_info(${table});`);
  if (columns.some((c) => c.name === column)) return;
  expoDb.execSync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
}

export function initDatabase(): void {
  if (initialized) return;

  expoDb.execSync(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      unit_type TEXT NOT NULL,
      active_ingredient TEXT,
      recommended_dose TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_sqlite_products_name ON products(name);

    CREATE TABLE IF NOT EXISTS product_variants (
      id TEXT PRIMARY KEY NOT NULL,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      sku TEXT,
      label TEXT NOT NULL,
      unit_type TEXT,
      size_value TEXT NOT NULL,
      pvp_price TEXT,
      net_price TEXT,
      reference_price TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_sqlite_variants_product ON product_variants(product_id);

    CREATE TABLE IF NOT EXISTS crops (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      project_type TEXT NOT NULL DEFAULT 'siembra',
      location TEXT,
      latitude TEXT,
      longitude TEXT,
      crop_type TEXT,
      area_value TEXT,
      area_unit TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      started_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_sqlite_crops_user ON crops(user_id);

    CREATE TABLE IF NOT EXISTS applications (
      id TEXT PRIMARY KEY NOT NULL,
      crop_id TEXT NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      tanks_count TEXT NOT NULL,
      tank_capacity_liters TEXT NOT NULL DEFAULT '200',
      occurred_at TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_sqlite_applications_crop ON applications(crop_id);

    CREATE TABLE IF NOT EXISTS investments (
      id TEXT PRIMARY KEY NOT NULL,
      crop_id TEXT NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      application_id TEXT,
      entry_type TEXT NOT NULL,
      occurred_at TEXT NOT NULL,
      notes TEXT,
      product_id TEXT,
      product_variant_id TEXT,
      product_name_snapshot TEXT,
      unit_type TEXT,
      variant_size TEXT,
      unit_price TEXT,
      packages_used TEXT,
      dose_per_tank TEXT,
      total_quantity TEXT,
      total_cost TEXT NOT NULL,
      cost_per_unit TEXT,
      custom_label TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_sqlite_investments_crop ON investments(crop_id);
    CREATE INDEX IF NOT EXISTS idx_sqlite_investments_app ON investments(application_id);

    CREATE TABLE IF NOT EXISTS sync_queue (
      id TEXT PRIMARY KEY NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      operation TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      retry_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_meta (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  // Migraciones ligeras e idempotentes para bases locales existentes de Fase 2
  ensureColumn('products', 'active_ingredient', 'TEXT');
  ensureColumn('products', 'recommended_dose', 'TEXT');

  ensureColumn('product_variants', 'sku', 'TEXT');
  ensureColumn('product_variants', 'unit_type', 'TEXT');
  ensureColumn('product_variants', 'pvp_price', 'TEXT');
  ensureColumn('product_variants', 'net_price', 'TEXT');

  ensureColumn('crops', 'project_type', "TEXT NOT NULL DEFAULT 'siembra'");
  ensureColumn('crops', 'latitude', 'TEXT');
  ensureColumn('crops', 'longitude', 'TEXT');

  ensureColumn('investments', 'application_id', 'TEXT');
  ensureColumn('investments', 'dose_per_tank', 'TEXT');

  initialized = true;
}

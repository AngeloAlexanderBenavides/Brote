# Planificación de Arquitectura Multirepo — AgroRegistro (`agro-backend` + `agro-mobile`)

Documento de diseño y hoja de ruta desde cero para una aplicación móvil agrícola enfocada en el control de **productos (líquidos en `ml` y sólidos/polvo en `g`)**, el **cuadre exacto de costos unitarios (`$/ml`, `$/L`, `$/g`, `$/kg`)**, la **gestión de cultivos e inversiones** y el **trabajo 100% funcional sin conexión en campo (offline-first)** con respaldo multiusuario en Supabase.

---

## 1. Resumen Ejecutivo y Arquitectura Multirepo

El proyecto se divide en **dos repositorios Git independientes** dentro de `f:\Angelo Archivos\appKen`:

1. **`agro-backend`**: API REST rápida y tipada en **Node.js + TypeScript (Fastify + Prisma + Zod)** conectada al PostgreSQL administrado de **Supabase**. Centraliza reglas de negocio, el catálogo global, la validación de tokens de Supabase Auth, los resúmenes agregados y la sincronización bidireccional idempotente.
2. **`agro-mobile`**: Aplicación móvil en **React Native + Expo (TypeScript + Expo Router + Expo SQLite + Drizzle ORM)**. Mantiene una base de datos local SQLite que cachea el catálogo de productos y guarda de forma optimista cultivos, productos fuera de catálogo e inversiones incluso sin señal en campo.

```mermaid
flowchart LR
    subgraph Mobile["agro-mobile (React Native + Expo)"]
        UI["UI Expo Router y Calculadora de Cuadre"]
        LocalDB["SQLite Local (Catalogo + Cultivos + Inversiones)"]
        Queue["Cola sync_queue + NetInfo"]
        SupaClient["@supabase/supabase-js + expo-secure-store"]
        UI --> LocalDB
        UI --> Queue
        Queue --> LocalDB
    end

    subgraph SupabaseAuth["Supabase Auth"]
        AuthAPI["Login / Registro / Refresh"]
        JWKS["JWKS Public Keys"]
    end

    subgraph Backend["agro-backend (Node.js + Fastify + TS)"]
        JWTVerify["Verificador JWT (jose + JWKS)"]
        APIRoutes["API REST + Motor de Cuadre + Sync"]
        Prisma["Prisma ORM"]
        JWTVerify --> APIRoutes --> Prisma
    end

    subgraph SupabasePG["Supabase PostgreSQL"]
        Pooler["Transaction Pooler (:6543)"]
        Direct["Direct Connection (:5432 Migraciones)"]
        Tables["Tablas public con RLS activado"]
        Pooler --> Tables
        Direct --> Tables
    end

    SupaClient -->|"Publishable Key"| AuthAPI
    UI -->|"Bearer access_token"| JWTVerify
    JWKS -.->|"Validacion de firma"| JWTVerify
    Prisma -->|"Runtime"| Pooler
    Prisma -.->|"prisma migrate"| Direct
```

### Estructura de Carpetas Propuesta

```text
appKen/
├── PLANIFICACION.md
├── agro-backend/                     # Repo 1: API REST Node.js + TS
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/
│   │   └── seed.ts                   # Catálogo agrícola inicial (ml y g)
│   ├── src/
│   │   ├── config/
│   │   │   └── env.ts                # Validación de variables con Zod
│   │   ├── plugins/
│   │   │   ├── auth.ts               # Verificación JWT vía JWKS de Supabase
│   │   │   └── prisma.ts
│   │   ├── modules/
│   │   │   ├── me/                   # Perfil del usuario autenticado
│   │   │   ├── catalog/              # Catálogo global + productos propios + variantes
│   │   │   ├── crops/                # Gestor de cultivos y resúmenes
│   │   │   ├── investments/          # Inversiones y cálculo de cuadre
│   │   │   └── sync/                 # Endpoints push / pull idempotentes
│   │   ├── shared/
│   │   │   ├── cuadre.ts             # Cálculos decimales exactos ($/ml, $/g)
│   │   │   └── schemas.ts            # Esquemas Zod compartidos en el backend
│   │   ├── app.ts
│   │   └── server.ts
│   ├── tests/
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
│
└── agro-mobile/                      # Repo 2: App Móvil Expo + TS
    ├── app/                          # Rutas Expo Router
    │   ├── (auth)/
    │   │   ├── login.tsx
    │   │   └── register.tsx
    │   ├── (tabs)/
    │   │   ├── crops.tsx             # Mis Cultivos
    │   │   ├── catalog.tsx           # Catálogo cacheado y productos propios
    │   │   └── profile.tsx           # Sesión y estado de sincronización
    │   ├── crops/
    │   │   ├── [id].tsx              # Detalle de cultivo + resumen + historial
    │   │   └── [id]/
    │   │       └── add-investment.tsx # Selector + Cuadre + Fuera de catálogo
    │   └── _layout.tsx
    ├── src/
    │   ├── db/
    │   │   ├── schema.ts             # Esquema SQLite (Drizzle ORM)
    │   │   ├── client.ts
    │   │   └── migrations/
    │   ├── lib/
    │   │   ├── supabase.ts           # Cliente Supabase con expo-secure-store
    │   │   ├── api.ts                # Cliente HTTP con Bearer token
    │   │   └── cuadre.ts             # Calculadora en vivo idéntica al backend
    │   ├── sync/
    │   │   ├── syncManager.ts        # Push/Pull con NetInfo y reintentos
    │   │   └── catalogSync.ts        # Actualización incremental de catálogo
    │   ├── stores/                   # Estado global con Zustand
    │   └── components/               # Selectores, tarjetas de cuadre, badges
    ├── .env.example
    ├── app.json
    ├── package.json
    └── tsconfig.json
```

---

## 2. Stack Tecnológico Definitivo (100% TypeScript)

| Capa | Tecnología | Motivo de elección |
| :--- | :--- | :--- |
| **Backend Runtime** | Node.js 22 LTS + TypeScript (`strict: true`) | Mismo lenguaje y tipado estricto que la app móvil. |
| **Framework HTTP** | Fastify 5 | Muy rápido, bajo consumo de memoria, tipado nativo y plugins limpios. |
| **ORM y Migraciones** | Prisma ORM | Esquema declarativo, tipos generados y soporte claro para `Decimal` y PostgreSQL. |
| **Validación** | Zod | Validación estricta de payloads, variables de entorno y contratos API/sync. |
| **Verificación Auth** | `jose` (JWKS remoto de Supabase) | Verifica JWT de Supabase Auth sin acoplar el backend ni guardar secretos compartidos innecesarios. |
| **Logging & Testing** | `pino` + `vitest` | Logs estructurados en JSON y suite veloz para probar el motor de cuadre y rutas. |
| **App Móvil** | React Native + Expo SDK + Expo Router | Desarrollo rápido multiplataforma (Android/iOS), OTA/EAS Build y navegación por archivos. |
| **BD Local (Offline)** | `expo-sqlite` + Drizzle ORM | Consultas instantáneas del catálogo cacheado, transacciones atómicas y cola offline confiable. |
| **Auth Móvil** | `@supabase/supabase-js` + `expo-secure-store` | Login/registro/refresh nativo en Supabase y persistencia cifrada de sesión para abrir offline. |
| **Estado y Red** | Zustand + `@react-native-community/netinfo` | Estado ligero para UI y disparo automático de sincronización al recuperar señal. |
| **Plataforma Cloud** | Supabase (PostgreSQL + Auth) | Base PostgreSQL administrada y autenticación lista desde el día 1. |

> **Nota sobre dependencias:** Se fijarán versiones exactas y se versionarán `package-lock.json` en ambos repositorios para evitar roturas en paquetes de Supabase o Expo.

---

## 3. Autenticación y Seguridad Multiusuario (Supabase Auth)

### Flujo de Autenticación
1. **Registro / Login en el móvil:** `agro-mobile` usa `@supabase/supabase-js` configurado únicamente con `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (nunca se incluye la `service_role` ni secret key en la app móvil).
2. **Persistencia offline de sesión:** El adaptador de almacenamiento de Supabase en móvil usa `expo-secure-store`, permitiendo que el usuario abra la app en campo sin internet manteniendo su `user_id` activo para trabajar contra SQLite.
3. **Llamadas al backend:** Cada petición hacia `agro-backend` envía `Authorization: Bearer <access_token>`. Si el token expiró y hay señal, el cliente refresca la sesión automáticamente antes de sincronizar.
4. **Verificación en `agro-backend`:** Un hook/plugin de Fastify valida el JWT usando `jose` contra el endpoint JWKS de Supabase (`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`), validando firma, expiración (`exp`), emisor (`iss`) y audiencia (`aud`). Extrae `sub` como `user_id`.

### Reglas de Seguridad y Aislamiento
- **Aislamiento por propietario:** Cada usuario es dueño exclusivo de sus cultivos, inversiones y productos fuera de catálogo. Solo el catálogo global (`products.user_id IS NULL`) es compartido en modo lectura.
- **No confiar en `user_metadata`:** Nunca se usan claims editables por el usuario (`raw_user_meta_data` / `user_metadata`) para decisiones de autorización.
- **Defensa en profundidad con RLS:** Todas las tablas del esquema `public` en Supabase tendrán **Row-Level Security (RLS)** habilitado, utilizando `TO authenticated`, `(select auth.uid()) = user_id`, y cláusula `WITH CHECK` en operaciones `UPDATE` para impedir reasignación de filas a otro `user_id`.

---

## 4. Modelo de Datos (PostgreSQL / Prisma + Espejo SQLite)

### Convenciones Globales
- **IDs generados en cliente:** Todos los registros creables offline usan **UUID** (preferiblemente **UUIDv7** por su orden temporal en índices B-tree, o UUIDv4) para evitar colisiones entre móvil y servidor.
- **Fechas en UTC:** Columnas `TIMESTAMPTZ` almacenadas en UTC.
- **Borrado lógico:** Columna `deleted_at` nullable para poder propagar eliminaciones en la sincronización sin perder integridad referencial.
- **Cero punto flotante en dinero/dosis:** Todas las cantidades y precios usan `NUMERIC` / `DECIMAL` en PostgreSQL y enteros escalados o cadenas decimales exactas en SQLite/TypeScript.

### Esquema de Tablas

#### 4.1 `profiles`
Espejo mínimo del usuario autenticado en `auth.users` para integridad referencial en `public`.
- `id` (`UUID`, PK — mismo UUID que `auth.users.id`)
- `email` (`TEXT`, not null)
- `full_name` (`TEXT`, nullable)
- `created_at` (`TIMESTAMPTZ`, not null)
- `updated_at` (`TIMESTAMPTZ`, not null)

#### 4.2 `products` *(Catálogo global cacheado + productos fuera de catálogo)*
- `id` (`UUID`, PK)
- `user_id` (`UUID`, FK -> `profiles.id`, **nullable**):
  - `NULL` = producto del catálogo global administrado (visible para todos).
  - Con UUID = producto personalizado / "fuera de catálogo" creado por ese usuario.
- `name` (`TEXT`, not null — ej. `"Glifosato 48%"`, `"Abamectina"`, `"Urea Granulada"`)
- `category` (`TEXT`, not null — `'herbicida' | 'fungicida' | 'fertilizante' | 'insecticida' | 'coadyuvante' | 'otro'`)
- `unit_type` (`TEXT`, not null — `'ml' | 'g'`, única disyuntiva líquido vs sólido/polvo)
- `is_active` (`BOOLEAN`, default `true`)
- `created_at` (`TIMESTAMPTZ`, not null)
- `updated_at` (`TIMESTAMPTZ`, not null)
- `deleted_at` (`TIMESTAMPTZ`, nullable)

#### 4.3 `product_variants` *(Variaciones de tamaño por producto)*
- `id` (`UUID`, PK)
- `product_id` (`UUID`, FK -> `products.id`, not null)
- `label` (`TEXT`, not null — ej. `"Envase 500 ml"`, `"Galón 3785 ml"`, `"Funda 1000 g"`)
- `size_value` (`NUMERIC(14,4)`, not null — siempre normalizado en la unidad base `ml` o `g`, ej. `500`, `1000`)
- `reference_price` (`NUMERIC(12,2)`, nullable — último precio o precio guía para autocompletar rápido)
- `created_at` (`TIMESTAMPTZ`, not null)
- `updated_at` (`TIMESTAMPTZ`, not null)
- `deleted_at` (`TIMESTAMPTZ`, nullable)

#### 4.4 `crops` *(Gestor de cultivos)*
- `id` (`UUID`, PK)
- `user_id` (`UUID`, FK -> `profiles.id`, not null)
- `name` (`TEXT`, not null — ej. `"Cultivo Quito"`)
- `location` (`TEXT`, nullable — ej. `"Sector Norte - Lote 2"`)
- `crop_type` (`TEXT`, nullable — ej. `"Papa"`, `"Maíz"`, `"Rosas"`)
- `area_value` (`NUMERIC(12,4)`, nullable)
- `area_unit` (`TEXT`, nullable — `'ha' | 'm2'`)
- `status` (`TEXT`, not null — `'active' | 'harvested' | 'archived'`)
- `started_at` (`TIMESTAMPTZ`, not null)
- `created_at` (`TIMESTAMPTZ`, not null)
- `updated_at` (`TIMESTAMPTZ`, not null)
- `deleted_at` (`TIMESTAMPTZ`, nullable)

#### 4.5 `investments` *(Aplicaciones de insumos y otros gastos dentro de un cultivo)*
- `id` (`UUID`, PK)
- `crop_id` (`UUID`, FK -> `crops.id`, not null)
- `user_id` (`UUID`, FK -> `profiles.id`, not null)
- `entry_type` (`TEXT`, not null — `'product' | 'other_expense'`)
- `occurred_at` (`TIMESTAMPTZ`, not null)
- `notes` (`TEXT`, nullable)
- **Campos para `entry_type = 'product'`:**
  - `product_id` (`UUID`, FK -> `products.id`, nullable)
  - `product_variant_id` (`UUID`, FK -> `product_variants.id`, nullable)
  - `product_name_snapshot` (`TEXT`, nullable — conserva el nombre histórico usado)
  - `unit_type` (`TEXT`, nullable — `'ml' | 'g'`)
  - `variant_size` (`NUMERIC(14,4)`, nullable — tamaño de la presentación usada en `ml` o `g`)
  - `unit_price` (`NUMERIC(12,2)`, nullable — precio de cada presentación)
  - `packages_used` (`NUMERIC(12,4)`, nullable — cantidad de envases/fundas, ej. `7` o `0.5`)
  - `total_quantity` (`NUMERIC(14,4)`, nullable — cantidad total aplicada en `ml` o `g`, ej. `3500`)
  - `total_cost` (`NUMERIC(12,2)`, not null — costo total de la inversión)
  - `cost_per_unit` (`NUMERIC(14,6)`, nullable — `$/ml` o `$/g` con 6 decimales)
- **Campo para `entry_type = 'other_expense'`:**
  - `custom_label` (`TEXT`, nullable — ej. `"Mano de obra"`, `"Riego"`, `"Transporte"`)
- `created_at` (`TIMESTAMPTZ`, not null)
- `updated_at` (`TIMESTAMPTZ`, not null)
- `deleted_at` (`TIMESTAMPTZ`, nullable)

### Índices Clave en PostgreSQL
- Índices en todas las claves foráneas: `products(user_id)`, `product_variants(product_id)`, `crops(user_id)`, `investments(crop_id)`, `investments(user_id)`, `investments(product_id)`.
- Índices compuestos para sincronización incremental (`sync/pull`): `(user_id, updated_at)` en `products`, `crops` e `investments`, y `(updated_at)` en `products` / `product_variants` para catálogo.
- Índices parciales para consultas activas en UI y backend: `WHERE deleted_at IS NULL`.

### Políticas RLS Base (Supabase `public`)

```sql
-- Ejemplo de patrón RLS estricto aplicado a todas las tablas de public

alter table public.profiles enable row level security;
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

alter table public.products enable row level security;
create policy "products_select_global_or_own" on public.products
  for select to authenticated
  using (user_id is null or (select auth.uid()) = user_id);
create policy "products_insert_own" on public.products
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "products_update_own" on public.products
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter table public.product_variants enable row level security;
create policy "variants_select_visible_products" on public.product_variants
  for select to authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_variants.product_id
        and (p.user_id is null or p.user_id = (select auth.uid()))
    )
  );
create policy "variants_insert_own_product" on public.product_variants
  for insert to authenticated
  with check (
    exists (
      select 1 from public.products p
      where p.id = product_variants.product_id
        and p.user_id = (select auth.uid())
    )
  );
create policy "variants_update_own_product" on public.product_variants
  for update to authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_variants.product_id
        and p.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.products p
      where p.id = product_variants.product_id
        and p.user_id = (select auth.uid())
    )
  );

alter table public.crops enable row level security;
create policy "crops_select_own" on public.crops
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "crops_insert_own" on public.crops
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "crops_update_own" on public.crops
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter table public.investments enable row level security;
create policy "investments_select_own" on public.investments
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "investments_insert_own" on public.investments
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "investments_update_own" on public.investments
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
```

---

## 5. Motor de Cálculo ("El Cuadre" Agrícola)

El módulo compartido de lógica (`cuadre.ts`, replicado con idénticas reglas y tests en `agro-backend` y `agro-mobile`) garantiza consistencia entre el cálculo en vivo del teléfono y el cálculo validado en servidor.

### Reglas de Precisión y Presentación
- Almacenamiento en base de datos: `cost_per_unit` con **6 decimales** (`NUMERIC(14,6)`).
- Presentación en pantalla:
  - Precio unitario base con **4 decimales**: `` `$0.0400/ml` `` o `` `$0.0250/g` ``.
  - Equivalente legible por litro o kilogramo (`cost_per_unit * 1000`): `` `$40.00/L` `` o `` `$25.00/kg` ``.
  - Totales monetarios redondeados a **2 decimales** (`$140.00`).

### Dos Modos de Captura sobre el Mismo Modelo

#### Modo 1: Por envases o fundas completas
Ejemplo: **7 envases** de **500 ml** a **`$20.00` c/u** para un cultivo:
- `variant_size` = `500` (`ml`)
- `unit_price` = `20.00`
- `packages_used` = `7`
- `total_quantity` = `packages_used * variant_size` = `3,500 ml` (`3.50 L`)
- `total_cost` = `packages_used * unit_price` = `` `$140.00` ``
- `cost_per_unit` = `total_cost / total_quantity` = `` `$0.040000/ml` `` (en UI: `` `$0.0400/ml` `` · `` `$40.00/L` ``)

#### Modo 2: Por dosis aplicada (`ml` o `g` directos)
Ejemplo: un envase de **500 ml** cuesta **`$20.00`**, pero en el cultivo solo apliqué **`250 ml`**:
- `variant_size` = `500` (`ml`)
- `unit_price` = `20.00`
- `total_quantity` = `250` (`ml`)
- `packages_used` = `total_quantity / variant_size` = `0.5000` envases
- `total_cost` = `packages_used * unit_price` = `` `$10.00` ``
- `cost_per_unit` = `total_cost / total_quantity` = `` `$0.040000/ml` `` (en UI: `` `$0.0400/ml` `` · `` `$40.00/L` ``)

### Validaciones Estrictas y Resúmenes por Cultivo
- **Validaciones:** `variant_size > 0`, `unit_price >= 0`, `packages_used > 0` y `total_quantity > 0`. Para `other_expense`, `custom_label` requerido y `total_cost >= 0`.
- **Snapshot histórico:** Al guardar la inversión se copia `product_name_snapshot` y `unit_type`, de modo que una edición futura del catálogo no altera registros históricos de campañas pasadas.
- **Resumen agregado del cultivo:**
  - Inversión total (`SUM(total_cost)`).
  - Desglose: Insumos (`entry_type = 'product'`) vs Otros gastos (`entry_type = 'other_expense'`).
  - Resumen por producto aplicado en el cultivo: cantidad total (`ml`/`L` o `g`/`kg`), gasto acumulado y **costo promedio ponderado real** (`SUM(total_cost) / SUM(total_quantity)`), útil cuando un mismo producto se compró en presentaciones distintas (ej. `500 ml` y `1000 ml`) a distinto precio.

---

## 6. Arquitectura Offline-First y Sincronización

### Tablas Locales Adicionales en SQLite (`agro-mobile`)
Además de las tablas espejo (`products`, `product_variants`, `crops`, `investments`), SQLite incluye:

1. **`sync_queue`**
   - `id` (TEXT PK UUID)
   - `entity_type` (`'product' | 'product_variant' | 'crop' | 'investment'`)
   - `entity_id` (TEXT)
   - `operation` (`'upsert' | 'delete'`)
   - `payload_json` (TEXT — snapshot serializado)
   - `status` (`'pending' | 'processing' | 'failed'`)
   - `retry_count` (INTEGER)
   - `last_error` (TEXT nullable)
   - `created_at` (TEXT ISO UTC)
2. **`sync_meta`**
   - `key` (TEXT PK — ej. `'last_catalog_sync_at'`, `'last_user_pull_at'`)
   - `value` (TEXT)

### Ciclo de Sincronización
1. **Catálogo Cacheado:**
   - Al iniciar sesión (y luego incrementalmente con `?since=<last_catalog_sync_at>`), el móvil descarga productos globales (`user_id IS NULL`) y propios junto con sus variantes y los guarda en SQLite.
   - El selector de productos en el formulario **lee únicamente desde SQLite**, garantizando búsqueda instantánea sin latencia ni internet.
2. **Escritura Optimista:**
   - Crear un cultivo, registrar un producto fuera de catálogo o guardar una inversión escribe primero en SQLite dentro de una transacción local junto con la entrada correspondiente en `sync_queue`. La UI responde al instante.
3. **Sync Manager Automático y Manual:**
   - Se dispara al recuperar conectividad (`NetInfo`), al volver la app a primer plano (*AppState active*) y mediante un botón manual / *pull-to-refresh*.
   - **Orden estricto del `push`:** Para respetar dependencias foráneas en PostgreSQL, los cambios pendientes se envían ordenados por jerarquía: `products` → `product_variants` → `crops` → `investments`.
   - **Idempotencia:** `POST /api/v1/sync/push` realiza `UPSERT` por `id` (UUID) comparando `updated_at` (**Last-Write-Wins**). Reenviar un lote por corte de red no duplica registros.
   - **Pull incremental:** Tras completar el `push`, llama a `GET /api/v1/sync/pull?since=<last_user_pull_at>` para reflejar cambios si el usuario usó otro dispositivo.
   - **Feedback visual:** Badge discreto en cabecera (`Sincronizado`, `3 cambios pendientes`, `Sin conexión`).

---

## 7. Contrato de API REST (`agro-backend`)

Todas las rutas `/api/v1/*` requieren cabecera `Authorization: Bearer <supabase_access_token>`.

| Método | Ruta | Auth | Propósito |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Pública | Verificación de vida del servicio y conectividad con PostgreSQL. |
| `GET` | `/api/v1/me` | Bearer | Valida token y ejecuta `upsert` perezoso en `profiles` con `id` y `email` del usuario. |
| `GET` | `/api/v1/catalog/sync?since=` | Bearer | Devuelve `products` (globales + propios) y `product_variants` modificados desde `since` (incluye `deleted_at`). |
| `POST` | `/api/v1/products` | Bearer | Crea un producto propio (fuera de catálogo) con una o más variantes iniciales. |
| `PATCH` | `/api/v1/products/:id` | Bearer | Edita un producto propio (rechaza edición de catálogo global). |
| `POST` | `/api/v1/products/:id/variants` | Bearer | Agrega una nueva variación de tamaño (`ml` o `g`) a un producto propio. |
| `GET` | `/api/v1/crops` | Bearer | Lista cultivos del usuario autenticado (filtrables por `status`). |
| `POST` | `/api/v1/crops` | Bearer | Crea un nuevo cultivo (`Cultivo Quito`, etc.). |
| `PATCH` | `/api/v1/crops/:id` | Bearer | Actualiza nombre, ubicación, área o estado (`active` / `harvested` / `archived`). |
| `DELETE` | `/api/v1/crops/:id` | Bearer | Borrado lógico (`deleted_at`) de un cultivo del usuario. |
| `GET` | `/api/v1/crops/:id/summary` | Bearer | Retorna totales invertidos, insumos vs otros gastos y resumen ponderado `$/ml` y `$/g` por producto. |
| `GET` | `/api/v1/crops/:id/investments` | Bearer | Lista inversiones de un cultivo en orden cronológico inverso. |
| `POST` | `/api/v1/crops/:id/investments` | Bearer | Registra una inversión (producto o gasto) recalculando y validando el cuadre en servidor. |
| `PATCH` | `/api/v1/crops/:id/investments/:invId` | Bearer | Edita una inversión existente y recalcula totales. |
| `DELETE` | `/api/v1/crops/:id/investments/:invId` | Bearer | Borrado lógico (`deleted_at`) de una inversión. |
| `POST` | `/api/v1/sync/push` | Bearer | Recibe lote ordenado de cambios offline (`products`, `variants`, `crops`, `investments`) de forma idempotente. |
| `GET` | `/api/v1/sync/pull?since=` | Bearer | Devuelve todos los cambios del usuario (`products` propios, `crops`, `investments`) posteriores a `since`. |

---

## 8. Flujo de Pantallas y UX (`agro-mobile`)

### Mapa de Navegación (Expo Router)
- `(auth)/login.tsx` y `(auth)/register.tsx`: Inicio de sesión y creación de cuenta con Supabase Auth.
- `(tabs)/crops.tsx` *(Home)*:
  - Listado de cultivos del usuario (ej. `"Cultivo Quito"`) con tarjetas mostrando inversión acumulada, cantidad de aplicaciones y estado.
  - Indicador superior de estado de sincronización y botón flotante **+ Nuevo Cultivo**.
- `crops/[id].tsx` *(Detalle de Cultivo)*:
  - **Tarjetas de resumen:** Total invertido (`$`), desglose Insumos vs Otros gastos, y tabla/tarjetas de productos usados con su costo promedio real (`$/ml` y `$/L`, o `$/g` y `$/kg`).
  - **Historial de inversiones:** Lista cronológica con detalle rápido (ej. `"7 × 500 ml · $140.00 · $0.0400/ml"`).
  - Botón **+ Agregar Inversión**.
- `crops/[id]/add-investment.tsx` *(Formulario de Inversión y Cuadre)*:
  - Selector de tipo: **Producto agrícola** u **Otro gasto**.
  - **Si es Producto agrícola:**
    1. Buscador instantáneo sobre SQLite (`products`).
    2. Botón inline **"+ Producto fuera de catálogo"** que abre un modal/sheet rápido (Nombre, Categoría, Unidad `ml` o `g`, Tamaño de presentación y Precio ref.) y lo selecciona automáticamente sin perder el flujo.
    3. Selector de variación de tamaño (chips rápidos como `250 ml`, `500 ml`, `1000 ml`, o opción `"Otro tamaño"` en `ml`/`g`).
    4. Campo de precio por presentación (autocompletado con `reference_price` si existe, editable).
    5. Toggle de cantidad: **Por envases** (ej. `7`) vs **Por dosis directa** (ej. `250 ml`).
    6. **Tarjeta de Cuadre en Vivo:** Muestra antes de guardar: Cantidad total (`3,500 ml / 3.5 L`), Total a invertir (`$140.00`), y Precio unitario (`$0.0400/ml` · `$40.00/L`).
- `(tabs)/catalog.tsx`: Explorador de catálogo global cacheado, filtro por unidad (`ml`/`g`) y gestión de productos propios fuera de catálogo.
- `(tabs)/profile.tsx`: Datos de la cuenta, conteo de cambios pendientes en `sync_queue`, botón **"Sincronizar ahora"** y cierre de sesión.

---

## 9. Hoja de Ruta por Fases (Desde Cero)

### Fase 0 — Infraestructura y Multirepo
- Crear o vincular proyecto en **Supabase** (habilitar Auth Email/Password y obtener URL, Publishable Key, Connection Pooler `:6543` y Direct URL `:5432`).
- Inicializar dos repositorios Git separados: `agro-backend` y `agro-mobile` dentro de `f:\Angelo Archivos\appKen`.
- Configurar TypeScript (`strict: true`), ESLint, Prettier y archivos `.env.example` en ambos repos.
- **Criterio de Hecho:** Ambos proyectos compilan en limpio (`tsc --noEmit`), tienen sus propios repos Git y la conexión a Supabase responde correctamente.

### Fase 1 — Backend Core, Base de Datos y Seed
- Definir `schema.prisma` con `profiles`, `products`, `product_variants`, `crops` e `investments`, usando `Decimal` y `Uuid`.
- Aplicar migraciones hacia Supabase (Direct Connection) y añadir migración SQL con políticas **RLS** e índices parciales.
- Ejecutar auditoría con **Supabase Advisors** (`get_advisors`) para validar RLS, índices y seguridad.
- Crear script `seed.ts` con un catálogo base realista de insumos agrícolas (herbicidas, fungicidas, insecticidas, fertilizantes líquidos en `ml` y en polvo/sólidos en `g`, con sus variantes de tamaño).
- Implementar plugin de verificación JWT (`jose` + JWKS), módulo `cuadre.ts`, endpoints CRUD (`/me`, `/catalog/sync`, `/products`, `/crops`, `/investments`, `/crops/:id/summary`) y endpoints de sync (`/sync/push`, `/sync/pull`).
- Escribir pruebas unitarias con `vitest` para el motor de cuadre (casos `ml`, `g`, dosis parciales, validaciones) y endpoints clave.
- **Criterio de Hecho:** Migraciones aplicadas sin alertas críticas en Advisors, seed ejecutado, tests pasando y endpoints probados con token real de Supabase Auth.

### Fase 2 — App Móvil Base, SQLite y Cuadre
- Configurar Expo Router, cliente Supabase con `expo-secure-store`, y flujo de pantallas Login / Registro.
- Definir esquema SQLite con Drizzle ORM + migraciones locales.
- Implementar descarga inicial e incremental del catálogo a SQLite.
- Construir pantallas de Cultivos (`Mis Cultivos`, crear/editar cultivo, `Detalle de Cultivo`) y el formulario de **Agregar Inversión** con:
  - Selector sobre catálogo cacheado,
  - Creación inline de **producto fuera de catálogo** y nuevas variantes,
  - Registro de **otros gastos**,
  - **Tarjeta de cuadre en vivo** con precisión `$/ml`, `$/L`, `$/g` y `$/kg`.
- **Criterio de Hecho:** Un usuario puede registrarse, cachear el catálogo, crear `"Cultivo Quito"`, registrar productos (del catálogo y fuera de catálogo) y ver el cuadre exacto guardado en SQLite.

### Fase 3 — Motor Offline, Sincronización y Resúmenes
- Conectar todas las escrituras locales a la cola `sync_queue`.
- Implementar `syncManager.ts` con `@react-native-community/netinfo`, manejo de reintentos y orden referencial (`products` → `variants` → `crops` → `investments`).
- Construir la vista completa de resúmenes por cultivo (totales, insumos vs otros gastos, promedio ponderado `$/ml` y `$/g` por producto).
- Realizar pruebas de extremo a extremo en **modo avión**: crear cultivo + producto fuera de catálogo + múltiples inversiones offline, reconectar internet y verificar persistencia exacta en PostgreSQL de Supabase.
- **Criterio de Hecho:** Cero pérdida de datos ni duplicados tras reconexión; sincronización idempotente verificada entre app móvil y Supabase.

### Fase 4 — Despliegue y Release MVP
- Desplegar `agro-backend` (Render, Railway o Fly.io) conectado al Transaction Pooler (`:6543`) de Supabase y HTTPS habilitado.
- Configurar `eas.json` en `agro-mobile` y generar build de pruebas con **EAS Build** (APK instalable para Android / preview iOS).
- Ejecutar revisión final de logs, rendimiento de consultas y **Supabase Advisors** en el entorno desplegado.
- **Criterio de Hecho:** APK funcionando en teléfono físico en campo, autenticando contra Supabase Auth y sincronizando contra el backend en producción.

---

## 10. Checklist de Seguridad y Calidad

### Seguridad Supabase y Backend
- [ ] RLS habilitado en **todas** las tablas del esquema `public`.
- [ ] Políticas RLS usan `TO authenticated`, `(select auth.uid()) = user_id` y `WITH CHECK` en `UPDATE`.
- [ ] Ninguna decisión de autorización depende de `user_metadata` ni de `auth.role()`.
- [ ] La app móvil solo usa la **Publishable Key** de Supabase; nunca `service_role` ni secret keys.
- [ ] `get_advisors` ejecutado después de cada cambio de esquema o RLS.
- [ ] Lockfiles versionados y versiones de `@supabase/supabase-js` fijadas.

### Calidad de Datos y Offline
- [ ] Cero uso de `FLOAT`/`DOUBLE` para precios, cantidades o `cost_per_unit`.
- [ ] `product_name_snapshot` guardado en cada inversión de producto para integridad histórica.
- [ ] Esquemas de validación Zod consistentes en `agro-backend` y `agro-mobile`.
- [ ] Pruebas automatizadas del motor de cuadre (`7 × 500 ml × $20 = $140 / 3500 ml = $0.0400/ml`) y flujo de prueba en modo avión verificado.

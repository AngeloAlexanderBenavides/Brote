import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().min(1).default('0.0.0.0'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  DIRECT_URL: z.string().min(1).optional(),
  SUPABASE_URL: z.string().url(),
  SUPABASE_JWKS_URL: z.string().url().optional(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  CORS_ORIGIN: z.string().default('*'),
});

export type AppEnv = z.infer<typeof EnvSchema> & {
  SUPABASE_JWKS_URL: string;
};

export function loadEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  const parsed = EnvSchema.parse(source);
  const jwksUrl =
    parsed.SUPABASE_JWKS_URL ?? `${parsed.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/.well-known/jwks.json`;

  return {
    ...parsed,
    SUPABASE_JWKS_URL: jwksUrl,
  };
}

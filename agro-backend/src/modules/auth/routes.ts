import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { normalizeUsername } from '../../shared/profile.js';

export type PasswordAuthenticator = (
  email: string,
  password: string
) => Promise<{ access_token: string; refresh_token: string } | null>;

export interface AuthRoutesOptions {
  supabaseUrl: string;
  supabasePublishableKey?: string;
  authenticatePassword?: PasswordAuthenticator;
}

const LoginUsernameSchema = z.object({
  username: z.string().min(1).max(40),
  password: z.string().min(1).max(200),
});

export const authRoutes: FastifyPluginAsync<AuthRoutesOptions> = async (fastify, options) => {
  const authenticateWithSupabase: PasswordAuthenticator =
    options.authenticatePassword ??
    (async (email: string, password: string) => {
      const apiKey = options.supabasePublishableKey ?? process.env.SUPABASE_PUBLISHABLE_KEY;
      if (!apiKey) {
        fastify.log.error('Falta SUPABASE_PUBLISHABLE_KEY para login por username');
        throw new Error('Configuración de autenticación incompleta');
      }

      const tokenUrl = `${options.supabaseUrl.replace(/\/$/, '')}/auth/v1/token?grant_type=password`;
      const res = await fetch(tokenUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: apiKey,
        },
        body: JSON.stringify({ email, password }),
      });

      if (!res.ok) {
        return null;
      }

      const json = (await res.json()) as {
        access_token?: string;
        refresh_token?: string;
      };

      if (!json.access_token || !json.refresh_token) {
        return null;
      }

      return {
        access_token: json.access_token,
        refresh_token: json.refresh_token,
      };
    });

  fastify.post('/auth/login-username', async (request, reply) => {
    const parsed = LoginUsernameSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Ingresa tu usuario y contraseña.' });
    }

    const normalized = normalizeUsername(parsed.data.username);
    if (!normalized) {
      return reply.code(401).send({ error: 'Usuario o contraseña incorrectos.' });
    }

    const profile = await fastify.prisma.profile.findFirst({
      where: { username: { equals: normalized, mode: 'insensitive' } },
      select: { email: true },
    });

    if (!profile?.email) {
      return reply.code(401).send({ error: 'Usuario o contraseña incorrectos.' });
    }

    try {
      const tokens = await authenticateWithSupabase(profile.email, parsed.data.password);
      if (!tokens) {
        return reply.code(401).send({ error: 'Usuario o contraseña incorrectos.' });
      }
      return reply.code(200).send(tokens);
    } catch (err) {
      request.log.error({ err }, 'Error autenticando por nombre de usuario');
      return reply.code(503).send({ error: 'No se pudo verificar el acceso en este momento.' });
    }
  });
};

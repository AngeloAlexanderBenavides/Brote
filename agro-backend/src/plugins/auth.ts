import fp from 'fastify-plugin';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ensureUserProfile } from '../shared/profile.js';

export interface AuthUser {
  id: string;
  email: string | null;
}

export interface AuthProfile {
  id: string;
  email: string;
  username: string | null;
  fullName: string | null;
  role: string;
  approvalStatus: string;
  approvedAt: Date | null;
}

export type TokenVerifier = (token: string) => Promise<AuthUser>;

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser;
    profile?: AuthProfile;
  }
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireApproved: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireAdmin: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export interface AuthPluginOptions {
  supabaseUrl: string;
  jwksUrl: string;
  verifyToken?: TokenVerifier;
}

export const authPlugin = fp<AuthPluginOptions>(async (fastify, options) => {
  const issuer = `${options.supabaseUrl.replace(/\/$/, '')}/auth/v1`;
  const jwks = createRemoteJWKSet(new URL(options.jwksUrl));

  const verifyToken: TokenVerifier =
    options.verifyToken ??
    (async (token: string) => {
      const { payload } = await jwtVerify(token, jwks, {
        issuer,
        audience: 'authenticated',
      });

      if (!payload.sub || typeof payload.sub !== 'string') {
        throw new Error('Token sin identificador sub');
      }

      // Nunca usar user_metadata para autorización; solo extraemos sub y email estándar.
      const email = typeof payload.email === 'string' ? payload.email : null;
      return { id: payload.sub, email };
    });

  fastify.decorate('authenticate', async (request: FastifyRequest, reply: FastifyReply) => {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return reply.code(401).send({ error: 'Token Bearer requerido' });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return reply.code(401).send({ error: 'Token Bearer vacío' });
    }

    try {
      request.user = await verifyToken(token);
    } catch (err) {
      request.log.warn({ err }, 'Fallo verificación JWT');
      return reply.code(401).send({ error: 'Token inválido o expirado' });
    }
  });

  fastify.decorate('requireApproved', async (request: FastifyRequest, reply: FastifyReply) => {
    const profile = await ensureUserProfile(fastify.prisma, request.user);
    request.profile = profile;

    if (profile.approvalStatus === 'pending') {
      return reply.code(403).send({
        code: 'ACCOUNT_PENDING_APPROVAL',
        error: 'Tu cuenta está pendiente de aprobación por el administrador.',
      });
    }
    if (profile.approvalStatus === 'rejected') {
      return reply.code(403).send({
        code: 'ACCOUNT_REJECTED',
        error: 'Tu solicitud de acceso no fue aprobada.',
      });
    }
  });

  fastify.decorate('requireAdmin', async (request: FastifyRequest, reply: FastifyReply) => {
    const profile = await ensureUserProfile(fastify.prisma, request.user);
    request.profile = profile;

    if (profile.role !== 'admin' || profile.approvalStatus !== 'approved') {
      return reply.code(403).send({
        code: 'ADMIN_REQUIRED',
        error: 'Acceso restringido a administradores.',
      });
    }
  });
});

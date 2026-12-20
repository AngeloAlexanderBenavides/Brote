import type { PrismaClient } from '@prisma/client';
import type { AuthUser } from '../plugins/auth.js';

export const USERNAME_REGEX = /^[a-z0-9._-]{3,30}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export const PROFILE_SELECT = {
  id: true,
  email: true,
  username: true,
  fullName: true,
  role: true,
  approvalStatus: true,
  approvedAt: true,
} as const;

export async function ensureUserProfile(prisma: PrismaClient, user: AuthUser) {
  const fallbackEmail = user.email ?? `${user.id}@users.local`;
  return prisma.profile.upsert({
    where: { id: user.id },
    update: user.email ? { email: user.email } : {},
    create: {
      id: user.id,
      email: fallbackEmail,
    },
    select: PROFILE_SELECT,
  });
}

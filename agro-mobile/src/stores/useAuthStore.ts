import { create } from 'zustand';
import { Platform } from 'react-native';
import type { Session, User } from '@supabase/supabase-js';
import { initDatabase } from '../db/client';
import {
  ensureFallbackCatalogIfEmpty,
  getPendingSyncCount,
  getSyncMeta,
  setSyncMeta,
  upsertCatalogFromServer,
} from '../db/repositories';
import {
  fetchCatalogSync,
  fetchMe,
  loginWithUsername,
  updateMe,
  type UserProfile,
} from '../lib/api';
import { supabase } from '../lib/supabase';
import { runFullSync, startAutoSync } from '../sync/syncManager';

const PROFILE_META_KEY = 'brote_user_profile_v1';
const PENDING_USERNAME_META_KEY = 'brote_pending_signup_username';
const USERNAME_REGEX = /^[a-z0-9._-]{3,30}$/;

export function normalizeUsernameInput(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function isValidUsername(raw: string): boolean {
  return USERNAME_REGEX.test(normalizeUsernameInput(raw));
}

function readCachedProfile(): UserProfile | null {
  try {
    const raw = getSyncMeta(PROFILE_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    if (parsed && typeof parsed.id === 'string') return parsed;
    return null;
  } catch {
    return null;
  }
}

function saveCachedProfile(profile: UserProfile | null) {
  try {
    setSyncMeta(PROFILE_META_KEY, profile ? JSON.stringify(profile) : '');
  } catch {
    // ignore storage errors
  }
}

interface AuthState {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  offlineAuthorized: boolean;
  pendingReturnPath: string | null;
  isReady: boolean;
  hasCompletedOnboarding: boolean;
  isOnline: boolean;
  isSyncing: boolean;
  isSyncingCatalog: boolean;
  pendingSyncCount: number;
  lastCatalogSyncAt: string | null;
  lastFullSyncAt: string | null;
  catalogSyncMessage: string | null;
  syncStatusMessage: string | null;
  bootstrap: () => Promise<void>;
  setPendingReturnPath: (path: string | null) => void;
  refreshProfile: () => Promise<UserProfile | null>;
  updateUsername: (username: string) => Promise<{ error: string | null }>;
  completeOnboarding: () => void;
  resetOnboarding: () => void;
  signIn: (identifier: string, password: string) => Promise<{ error: string | null }>;
  signUp: (
    email: string,
    password: string,
    username: string
  ) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
  refreshCatalog: () => Promise<void>;
  syncNow: () => Promise<void>;
  refreshPendingCount: () => void;
}

let authSubscriptionRegistered = false;
let autoSyncUnsubscribe: (() => void) | null = null;
let lastSuccessfulSyncMs = 0;

export const useAuthStore = create<AuthState>((set, get) => ({
  session: null,
  user: null,
  profile: null,
  offlineAuthorized: false,
  pendingReturnPath: null,
  isReady: false,
  hasCompletedOnboarding: false,
  isOnline: true,
  isSyncing: false,
  isSyncingCatalog: false,
  pendingSyncCount: 0,
  lastCatalogSyncAt: null,
  lastFullSyncAt: null,
  catalogSyncMessage: null,
  syncStatusMessage: null,

  setPendingReturnPath: (path) => set({ pendingReturnPath: path }),

  bootstrap: async () => {
    try {
      initDatabase();
      ensureFallbackCatalogIfEmpty();
    } catch (err) {
      console.warn('Error inicializando SQLite:', err);
    }

    const readMeta = (key: string) => {
      try {
        return getSyncMeta(key);
      } catch {
        return null;
      }
    };

    const pendingCount = (() => {
      try {
        return getPendingSyncCount();
      } catch {
        return 0;
      }
    })();

    const onlineNow =
      Platform.OS === 'web' && typeof navigator !== 'undefined'
        ? navigator.onLine !== false
        : true;

    const cachedProfile = readCachedProfile();
    let activeSession: Session | null = null;
    try {
      const { data } = await supabase.auth.getSession();
      activeSession = data.session ?? null;
    } catch {
      activeSession = null;
    }

    const canBootOffline =
      !activeSession && cachedProfile !== null && cachedProfile.approvalStatus === 'approved';
    const matchesUser =
      cachedProfile && activeSession && cachedProfile.id === activeSession.user.id;

    const resolvedUser: User | null = activeSession
      ? activeSession.user
      : canBootOffline && cachedProfile
        ? ({ id: cachedProfile.id, email: cachedProfile.email } as User)
        : null;

    set({
      session: activeSession,
      user: resolvedUser,
      profile: matchesUser || canBootOffline ? cachedProfile : null,
      offlineAuthorized: canBootOffline,
      isOnline: onlineNow,
      isReady: true,
      hasCompletedOnboarding: readMeta('brote_onboarding_v2') === 'true',
      lastCatalogSyncAt: readMeta('last_catalog_sync_at'),
      lastFullSyncAt: readMeta('last_user_pull_at'),
      pendingSyncCount: pendingCount,
    });

    if (!authSubscriptionRegistered) {
      authSubscriptionRegistered = true;
      supabase.auth.onAuthStateChange((event, nextSession) => {
        if (!nextSession && event !== 'SIGNED_OUT') {
          const cached = readCachedProfile();
          const stillOffline =
            Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.onLine === false;
          if (stillOffline && cached?.approvalStatus === 'approved') {
            return;
          }
        }

        set({
          session: nextSession,
          user: nextSession?.user ?? null,
          offlineAuthorized: false,
          ...(nextSession ? {} : { profile: null }),
        });
        // INITIAL_SESSION ya lo procesa bootstrap() una sola vez; evitar syncs duplicados
        if (event === 'INITIAL_SESSION') return;

        if (nextSession) {
          void get()
            .refreshProfile()
            .then((prof) => {
              if (prof?.approvalStatus === 'approved') {
                void get().syncNow();
              }
            });
        } else {
          saveCachedProfile(null);
        }
      });
    }

    if (!autoSyncUnsubscribe) {
      autoSyncUnsubscribe = startAutoSync({
        onConnectivityChange: (online) => set({ isOnline: online }),
        onSyncTrigger: () => {
          if (get().session && get().profile?.approvalStatus === 'approved') {
            void get().syncNow();
          }
        },
      });
    }

    if (activeSession && onlineNow) {
      void get()
        .refreshProfile()
        .then((prof) => {
          if (prof?.approvalStatus === 'approved') {
            void get().syncNow();
          }
        });
    }
  },

  refreshProfile: async () => {
    if (!get().session) return null;
    try {
      const res = await fetchMe();
      let latestProfile = res.profile;

      let pendingUsername = '';
      try {
        pendingUsername = getSyncMeta(PENDING_USERNAME_META_KEY) ?? '';
      } catch {
        pendingUsername = '';
      }

      if (pendingUsername) {
        const shouldApply = !latestProfile.username && isValidUsername(pendingUsername);
        if (shouldApply) {
          try {
            const updated = await updateMe({ username: pendingUsername });
            latestProfile = updated.profile;
          } catch (err) {
            // Si ya existe (409) o es inválido (400), no volver a reintentar en bucle
            const status =
              typeof err === 'object' && err !== null && 'status' in err
                ? Number((err as { status?: number }).status)
                : 0;
            if (status !== 400 && status !== 409) {
              console.warn('No se pudo aplicar el nombre de usuario pendiente:', err);
            }
          } finally {
            try {
              setSyncMeta(PENDING_USERNAME_META_KEY, '');
            } catch {
              // ignore
            }
          }
        } else {
          // El perfil ya tiene username (o es otra cuenta): limpiar clave pendiente
          try {
            setSyncMeta(PENDING_USERNAME_META_KEY, '');
          } catch {
            // ignore
          }
        }
      }

      saveCachedProfile(latestProfile);
      set({ profile: latestProfile });
      return latestProfile;
    } catch {
      return get().profile;
    }
  },

  updateUsername: async (username) => {
    const normalized = normalizeUsernameInput(username);
    if (!USERNAME_REGEX.test(normalized)) {
      return {
        error:
          'Usa entre 3 y 30 caracteres (letras, números, punto, guion o guion bajo).',
      };
    }
    try {
      const res = await updateMe({ username: normalized });
      saveCachedProfile(res.profile);
      set({ profile: res.profile });
      return { error: null };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'No se pudo actualizar el usuario.',
      };
    }
  },

  completeOnboarding: () => {
    try {
      setSyncMeta('brote_onboarding_v2', 'true');
    } catch {
      // ignore if storage unavailable
    }
    set({ hasCompletedOnboarding: true });
  },

  resetOnboarding: () => {
    try {
      setSyncMeta('brote_onboarding_v2', 'false');
    } catch {
      // ignore if storage unavailable
    }
    set({ hasCompletedOnboarding: false });
  },

  signIn: async (identifier, password) => {
    try {
      setSyncMeta(PENDING_USERNAME_META_KEY, '');
    } catch {
      // ignore
    }
    const trimmed = identifier.trim();
    const isEmail = trimmed.includes('@') && !trimmed.startsWith('@');

    if (isEmail) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmed,
        password,
      });
      if (error) {
        return { error: error.message };
      }
      set({ session: data.session, user: data.user });
    } else {
      const cleanUsername = normalizeUsernameInput(trimmed);
      if (!cleanUsername) {
        return { error: 'Ingresa tu correo o nombre de usuario.' };
      }
      try {
        const tokens = await loginWithUsername(cleanUsername, password);
        const { data, error } = await supabase.auth.setSession({
          access_token: tokens.access_token,
          refresh_token: tokens.refresh_token,
        });
        if (error) {
          return { error: error.message };
        }
        set({ session: data.session, user: data.user });
      } catch (err) {
        return {
          error:
            err instanceof Error ? err.message : 'Usuario o contraseña incorrectos.',
        };
      }
    }

    const prof = await get().refreshProfile();
    if (prof?.approvalStatus === 'approved') {
      void get().syncNow();
    }
    return { error: null };
  },

  signUp: async (email, password, username) => {
    const normalized = normalizeUsernameInput(username);
    if (!USERNAME_REGEX.test(normalized)) {
      return {
        error:
          'El nombre de usuario debe tener entre 3 y 30 caracteres (letras, números, punto, guion o guion bajo).',
        needsConfirmation: false,
      };
    }

    try {
      setSyncMeta(PENDING_USERNAME_META_KEY, normalized);
    } catch {
      // ignore
    }

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { username: normalized },
      },
    });
    if (error) {
      return { error: error.message, needsConfirmation: false };
    }
    const needsConfirmation = !data.session;
    if (data.session) {
      set({ session: data.session, user: data.user });
      try {
        const updated = await updateMe({ username: normalized });
        try {
          setSyncMeta(PENDING_USERNAME_META_KEY, '');
        } catch {
          // ignore
        }
        saveCachedProfile(updated.profile);
        set({ profile: updated.profile });
      } catch {
        await get().refreshProfile();
      }
    }
    return { error: null, needsConfirmation };
  },

  signOut: async () => {
    try {
      setSyncMeta(PENDING_USERNAME_META_KEY, '');
    } catch {
      // ignore
    }
    try {
      await supabase.auth.signOut();
    } catch {
      // Allow local sign out even when offline
    }
    saveCachedProfile(null);
    set({ session: null, user: null, profile: null, offlineAuthorized: false });
  },

  refreshCatalog: async () => {
    if (!get().session || get().profile?.approvalStatus !== 'approved' || get().isSyncingCatalog) {
      return;
    }

    set({ isSyncingCatalog: true, catalogSyncMessage: null });
    try {
      const since = getSyncMeta('last_catalog_sync_at');
      const res = await fetchCatalogSync(since);
      upsertCatalogFromServer(res.products, res.productVariants, res.serverTime);
      set({
        lastCatalogSyncAt: res.serverTime,
        catalogSyncMessage:
          res.products.length > 0 || res.productVariants.length > 0
            ? `Catálogo actualizado (${res.products.length} productos)`
            : 'Catálogo al día',
      });
    } catch {
      set({
        catalogSyncMessage: 'Usando catálogo LP Agrícola local (sin conexión al backend)',
      });
    } finally {
      set({ isSyncingCatalog: false });
      get().refreshPendingCount();
    }
  },

  syncNow: async () => {
    if (!get().session || get().profile?.approvalStatus !== 'approved' || get().isSyncing) return;
    if (Date.now() - lastSuccessfulSyncMs < 1500) return;

    set({ isSyncing: true });
    const res = await runFullSync();
    if (res.ok) {
      lastSuccessfulSyncMs = Date.now();
    }
    set({
      isSyncing: false,
      syncStatusMessage: res.message,
      lastFullSyncAt: res.serverTime ?? get().lastFullSyncAt,
      lastCatalogSyncAt: getSyncMeta('last_catalog_sync_at') ?? get().lastCatalogSyncAt,
    });
    get().refreshPendingCount();
  },

  refreshPendingCount: () => {
    try {
      set({ pendingSyncCount: getPendingSyncCount() });
    } catch {
      // ignore if DB not ready
    }
  },
}));

import { Platform } from 'react-native';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type WebDeviceHint = 'ios' | 'android' | 'desktop';

export interface PwaInstallState {
  isWeb: boolean;
  isInstalled: boolean;
  canPromptNative: boolean;
  device: WebDeviceHint;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let initialized = false;
let installedOverride = false;
const listeners = new Set<() => void>();

function notify() {
  for (const cb of listeners) cb();
}

function detectDevice(): WebDeviceHint {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

function isStandaloneInstalled(): boolean {
  if (installedOverride) return true;
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
      return true;
    }
  } catch {
    // ignore
  }
  const nav = navigator as Navigator & { standalone?: boolean };
  return Boolean(nav.standalone);
}

export function initPwaInstallListener(): void {
  if (initialized) return;
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    installedOverride = true;
    deferredPrompt = null;
    notify();
  });

  if ('serviceWorker' in navigator) {
    const registerSw = () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        // Ignore registration errors in unsupported/private contexts
      });
    };
    if (document.readyState === 'complete') {
      registerSw();
    } else {
      window.addEventListener('load', registerSw, { once: true });
    }
  }
}

export function getPwaInstallState(): PwaInstallState {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return {
      isWeb: false,
      isInstalled: false,
      canPromptNative: false,
      device: 'desktop',
    };
  }
  return {
    isWeb: true,
    isInstalled: isStandaloneInstalled(),
    canPromptNative: Boolean(deferredPrompt),
    device: detectDevice(),
  };
}

export function subscribePwaInstall(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export async function triggerNativePwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  notify();

  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      installedOverride = true;
      notify();
    }
    return choice.outcome;
  } catch {
    return 'unavailable';
  }
}

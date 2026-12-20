import NetInfo from '@react-native-community/netinfo';
import { AppState, type AppStateStatus } from 'react-native';
import {
  applyPullFromServer,
  getPendingSyncBatch,
  getSyncMeta,
  markSyncItemsDone,
  markSyncItemsFailed,
  upsertCatalogFromServer,
} from '../db/repositories';
import { fetchCatalogSync, pullSync, pushSync } from '../lib/api';

let syncInFlight = false;

export interface FullSyncResult {
  ok: boolean;
  pushed: number;
  pulled: number;
  catalogUpdated: number;
  serverTime?: string;
  message: string;
}

export async function runFullSync(): Promise<FullSyncResult> {
  if (syncInFlight) {
    return { ok: false, pushed: 0, pulled: 0, catalogUpdated: 0, message: 'Guardando respaldo…' };
  }

  const net = await NetInfo.fetch();
  if (!net.isConnected) {
    return {
      ok: false,
      pushed: 0,
      pulled: 0,
      catalogUpdated: 0,
      message: 'Sin señal por ahora. Tus datos siguen seguros en este dispositivo.',
    };
  }

  syncInFlight = true;
  let queuedIds: string[] = [];

  try {
    // 1. Push idempotente en orden jerárquico: products -> variants -> crops -> applications -> investments
    const batch = getPendingSyncBatch();
    queuedIds = batch.queueIds;

    let pushedTotal = 0;
    const hasOutgoing =
      batch.payload.products.length > 0 ||
      batch.payload.productVariants.length > 0 ||
      batch.payload.crops.length > 0 ||
      batch.payload.applications.length > 0 ||
      batch.payload.investments.length > 0;

    if (hasOutgoing) {
      const pushRes = await pushSync(batch.payload);
      markSyncItemsDone(queuedIds);
      pushedTotal =
        pushRes.applied.products +
        pushRes.applied.productVariants +
        pushRes.applied.crops +
        pushRes.applied.applications +
        pushRes.applied.investments;
      queuedIds = [];
    }

    // 2. Pull incremental de datos del usuario
    const lastPullAt = getSyncMeta('last_user_pull_at');
    const pullRes = await pullSync(lastPullAt);
    applyPullFromServer(pullRes);
    const pulledTotal =
      pullRes.products.length +
      pullRes.productVariants.length +
      pullRes.crops.length +
      pullRes.applications.length +
      pullRes.investments.length;

    // 3. Actualizar catálogo global incremental
    const lastCatAt = getSyncMeta('last_catalog_sync_at');
    const catRes = await fetchCatalogSync(lastCatAt);
    upsertCatalogFromServer(catRes.products, catRes.productVariants, catRes.serverTime);

    return {
      ok: true,
      pushed: pushedTotal,
      pulled: pulledTotal,
      catalogUpdated: catRes.products.length,
      serverTime: pullRes.serverTime,
      message:
        pushedTotal > 0 || pulledTotal > 0
          ? 'Respaldo completado'
          : 'Todo guardado en la nube',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error de sincronización';
    if (queuedIds.length > 0) {
      markSyncItemsFailed(queuedIds, msg);
    }
    return {
      ok: false,
      pushed: 0,
      pulled: 0,
      catalogUpdated: 0,
      message: 'Sin conexión por ahora. Tus datos siguen seguros en este dispositivo.',
    };
  } finally {
    syncInFlight = false;
  }
}

export function startAutoSync(callbacks: {
  onConnectivityChange: (isOnline: boolean) => void;
  onSyncTrigger: () => void;
}): () => void {
  let wasOnline = false;

  const unsubscribeNet = NetInfo.addEventListener((state) => {
    const online = Boolean(state.isConnected && state.isInternetReachable !== false);
    callbacks.onConnectivityChange(online);
    if (online && !wasOnline) {
      callbacks.onSyncTrigger();
    }
    wasOnline = online;
  });

  const handleAppState = (nextState: AppStateStatus) => {
    if (nextState === 'active') {
      callbacks.onSyncTrigger();
    }
  };
  const appStateSub = AppState.addEventListener('change', handleAppState);

  return () => {
    unsubscribeNet();
    appStateSub.remove();
  };
}

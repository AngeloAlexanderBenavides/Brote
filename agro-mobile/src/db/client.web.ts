/**
 * Adaptador Web para evitar cargar expo-sqlite (WASM/SharedArrayBuffer) en navegador.
 * En Web los datos locales se persisten mediante localStorage en repositories.web.ts.
 */
export const expoDb = null;
export const db = null;

export function initDatabase(): void {
  // No-op en Web: repositories.web.ts gestiona localStorage de forma perezosa.
}

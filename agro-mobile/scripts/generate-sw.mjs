import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');

if (!fs.existsSync(distDir)) {
  console.error('dist/ does not exist. Run expo export --platform web first.');
  process.exit(1);
}

function walk(dir, base = dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walk(full, base));
    } else {
      const rel = '/' + path.relative(base, full).replace(/\\/g, '/');
      if (rel === '/sw.js' || rel.endsWith('.map')) continue;
      results.push(rel);
    }
  }
  return results;
}

const files = Array.from(new Set(['/', '/index.html', ...walk(distDir)])).sort();
const hash = crypto
  .createHash('sha256')
  .update(files.join('|') + '|' + Date.now().toString())
  .digest('hex')
  .slice(0, 10);

const cacheName = `brote-app-${hash}`;

const swSource = `/* Brote Offline-First Service Worker (auto-generated) */
const APP_CACHE = ${JSON.stringify(cacheName)};
const TILE_CACHE = 'brote-tiles-v1';
const PRECACHE_URLS = ${JSON.stringify(files, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then(async (cache) => {
      const BATCH_SIZE = 12;
      for (let i = 0; i < PRECACHE_URLS.length; i += BATCH_SIZE) {
        const chunk = PRECACHE_URLS.slice(i, i + BATCH_SIZE);
        await Promise.allSettled(
          chunk.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
          )
        );
      }
      await self.skipWaiting();
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(async (keys) => {
      await Promise.all(
        keys
          .filter((k) => k.startsWith('brote-app-') && k !== APP_CACHE)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })
  );
});

async function networkFirstNavigation(request) {
  const cache = await caches.open(APP_CACHE);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2500);

  try {
    const networkResponse = await fetch(request, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (networkResponse && networkResponse.ok) {
      cache.put('/index.html', networkResponse.clone()).catch(() => undefined);
    }
    return networkResponse;
  } catch {
    clearTimeout(timeoutId);
    const cached = (await cache.match('/index.html')) || (await cache.match('/'));
    if (cached) return cached;
    return new Response(
      '<!doctype html><html lang="es"><body style="font-family:sans-serif;background:#F3F1EB;color:#111513;padding:32px;text-align:center"><h1>Brote</h1><p>Abre la app una vez con internet para dejarla lista sin señal.</p></body></html>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => undefined);
    }
    return response;
  } catch {
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // No interceptar llamadas al backend ni a Supabase Auth/DB
  if (
    url.hostname.endsWith('supabase.co') ||
    url.pathname.startsWith('/functions/v1/') ||
    url.pathname.startsWith('/api/v1/')
  ) {
    return;
  }

  // Navegación SPA (/, /crops/..., /r/CODIGO, etc.)
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  // Cachear tiles del mapa visitados para modo offline
  if (url.hostname.includes('basemaps.cartocdn.com')) {
    event.respondWith(cacheFirst(request, TILE_CACHE));
    return;
  }

  // Assets estáticos del mismo origen (JS, fuentes, imágenes, íconos, manifest)
  if (url.origin === self.location.origin) {
    event.respondWith(cacheFirst(request, APP_CACHE));
  }
});
`;

fs.writeFileSync(path.join(distDir, 'sw.js'), swSource, 'utf8');
console.log(`Generated dist/sw.js (${cacheName}) with ${files.length} precached URLs.`);

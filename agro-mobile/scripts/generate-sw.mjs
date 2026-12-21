import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');

if (!fs.existsSync(distDir)) {
  console.error('dist/ does not exist. Run expo export --platform web first.');
  process.exit(1);
}

// 1. Parchear dist/index.html con etiquetas PWA/WebAPK reales
// (En Expo SPA mode "single", app/+html.tsx no se aplica automáticamente.)
const indexPath = path.join(distDir, 'index.html');
if (fs.existsSync(indexPath)) {
  let html = fs.readFileSync(indexPath, 'utf8');

  html = html.replace(/<html\s+lang="[^"]*"\s*>/i, '<html lang="es" translate="no">');

  html = html.replace(
    /<meta\s+name="viewport"\s+content="[^"]*"\s*\/?>/i,
    '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />'
  );

  html = html.replace(
    /<style id="expo-reset">[\s\S]*?<\/style>/i,
    `<style id="expo-reset">
      :root {
        --sat: env(safe-area-inset-top, 0px);
        --sab: env(safe-area-inset-bottom, 0px);
        --sal: env(safe-area-inset-left, 0px);
        --sar: env(safe-area-inset-right, 0px);
      }
      *, *::before, *::after {
        box-sizing: border-box;
      }
      html, body {
        width: 100%;
        max-width: 100%;
        height: 100%;
        height: 100dvh;
        margin: 0;
        padding: 0;
        background-color: #F3F1EB;
        overflow: hidden;
        overscroll-behavior: none;
        -webkit-text-size-adjust: 100%;
      }
      #root {
        display: flex;
        flex: 1;
        width: 100%;
        max-width: 100%;
        height: 100%;
        overflow: hidden;
        background-color: #F3F1EB;
        padding-top: env(safe-area-inset-top, 0px);
        padding-right: env(safe-area-inset-right, 0px);
        padding-bottom: env(safe-area-inset-bottom, 0px);
        padding-left: env(safe-area-inset-left, 0px);
      }
    </style>`
  );

  // Remover link favicon viejo si existe para no duplicar íconos pequeños
  html = html.replace(/<link\s+rel="icon"\s+href="\/favicon\.ico"\s*\/?>/i, '');

  const pwaTags = [
    '<meta name="google" content="notranslate" />',
    '<meta name="theme-color" content="#F3F1EB" />',
    '<meta name="mobile-web-app-capable" content="yes" />',
    '<meta name="apple-mobile-web-app-capable" content="yes" />',
    '<meta name="apple-mobile-web-app-status-bar-style" content="default" />',
    '<meta name="apple-mobile-web-app-title" content="Brote" />',
    '<link rel="manifest" href="/manifest.json" />',
    '<link rel="icon" type="image/svg+xml" href="/icon.svg" />',
    '<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png" />',
    '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
  ].join('\n    ');

  if (!html.includes('rel="manifest"')) {
    html = html.replace('</head>', `    ${pwaTags}\n  </head>`);
  }

  fs.writeFileSync(indexPath, html, 'utf8');
  console.log('Patched dist/index.html with PWA standalone metadata.');
}

// 2. Generar dist/sw.js precacheando todo dist/ (incluyendo index.html ya parcheado)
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
  if (
    url.hostname.includes('tile.openstreetmap.org') ||
    url.hostname.includes('basemaps.cartocdn.com')
  ) {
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

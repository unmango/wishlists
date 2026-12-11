/// <reference lib="webworker" />
// Keeps the app shell and the saved copy, and serves them when the phone can't reach the server or the server
// answers 5xx. Issue #549 asks for one small hand-written worker, not a library.
import { keeps, savedCopyOf } from './savedCopy';

declare const self: ServiceWorkerGlobalScope;

const shellCache = 'wishlists-shell';
const savedCache = 'wishlists-saved';
const statusPage = '/api/status-page';
const shellExtras = [
  '/manifest.webmanifest',
  '/favicon.svg',
  '/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  statusPage,
];

const assetsIn = (html: string) => [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m => m[1]!);

/** Saves index.html and the assets it names, and deletes assets an older release left behind. */
async function keepShell(page: Response) {
  const cache = await caches.open(shellCache);
  const assets = assetsIn(await page.clone().text());
  await cache.put('/', page);
  await Promise.all(assets.map(async url => (await cache.match(url)) ?? cache.add(url)));
  for (const key of await cache.keys()) {
    const path = new URL(key.url).pathname;
    if (path.startsWith('/assets/') && !assets.includes(path)) await cache.delete(key);
  }
}

async function keepExtras() {
  const cache = await caches.open(shellCache);
  // The app works without any of these, so one failure here doesn't stop the install.
  await Promise.all(shellExtras.map(url => cache.add(url).catch(() => undefined)));
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const page = await fetch('/', { cache: 'no-cache' });
    if (!page.ok) throw new Error(`Couldn’t fetch the app shell (${page.status}).`);
    await Promise.all([keepShell(page), keepExtras()]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

/**
 * Answers with the network's response, unless fetch throws or the server answers 5xx (Cloudflare's error pages
 * included): then with the cached copy at key, if there is one, marked so the app knows to show it read-only.
 */
async function orCached(request: Request, key: string, keep: (response: Response) => void) {
  let response: Response;
  try {
    response = await fetch(request);
  } catch (error) {
    return (await cached(key)) ?? Promise.reject(error);
  }
  if (response.status >= 500) return (await cached(key)) ?? response;
  keep(response);
  return response;
}

async function cached(key: string) {
  const response = await caches.match(key);
  if (!response) return undefined;
  const headers = new Headers(response.headers);
  headers.set('x-saved-copy', '1');
  return new Response(response.body, { status: response.status, headers });
}

function page(event: FetchEvent) {
  return orCached(event.request, '/', response => {
    if (response.ok) event.waitUntil(keepShell(response.clone()));
  });
}

async function asset(request: Request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await (await caches.open(shellCache)).put(request, response.clone());
  return response;
}

async function save(path: string, response: Response) {
  const body = savedCopyOf(path, await response.json());
  await (await caches.open(savedCache)).put(path, Response.json(body));
}

async function keep(cacheName: string, key: string, response: Response) {
  await (await caches.open(cacheName)).put(key, response);
}

function api(event: FetchEvent, path: string) {
  return orCached(event.request, path, response => {
    if (response.ok && keeps(path)) event.waitUntil(save(path, response.clone()));
    if (response.ok && path === statusPage) event.waitUntil(keep(shellCache, path, response.clone()));
    // A lost session means the saved copy may belong to someone else.
    if (response.status === 401 && path === '/api/me') event.waitUntil(caches.delete(savedCache));
  });
}

/** Signing out wipes the saved copy, even when the server can't answer, so the next person on a shared phone gets a clean one. */
async function signOut(request: Request) {
  try {
    return await fetch(request);
  } finally {
    await caches.delete(savedCache);
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.method === 'POST' && url.pathname === '/auth/logout') event.respondWith(signOut(request));
  if (request.method !== 'GET') return;

  if (request.mode === 'navigate' && url.pathname === '/') event.respondWith(page(event));
  else if (url.pathname.startsWith('/assets/')) event.respondWith(asset(request));
  else if (url.pathname.startsWith('/api/')) event.respondWith(api(event, url.pathname));
  else if (shellExtras.includes(url.pathname)) {
    event.respondWith(
      orCached(request, url.pathname, r => r.ok && event.waitUntil(keep(shellCache, url.pathname, r.clone()))),
    );
  }
});

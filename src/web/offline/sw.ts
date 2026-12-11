/// <reference lib="webworker" />
// Keeps the app shell and the saved copy, and serves them when the network fails or the server answers 5xx.
// Kept small and hand-written on purpose. See issue #549.
import { savedCopyOf } from './savedCopy';

declare const self: ServiceWorkerGlobalScope;

const shellCache = 'wishlists-shell';
const savedCache = 'wishlists-saved';
const shellExtras = ['/manifest.webmanifest', '/favicon.svg', '/api/status-page'];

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
  // The status page link is optional, so a failure here leaves the shell usable.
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
 * Answers with the network's response, unless the network fails or the server answers 5xx (Cloudflare's error
 * pages included): then with the cached copy at key, if there is one.
 */
async function orCached(request: Request, key: string, keep: (response: Response) => void) {
  let response: Response;
  try {
    response = await fetch(request);
  } catch (error) {
    return (await caches.match(key)) ?? Promise.reject(error);
  }
  if (response.status >= 500) return (await caches.match(key)) ?? response;
  keep(response);
  return response;
}

function page(event: FetchEvent) {
  return orCached(event.request, '/', response => {
    if (response.ok) event.waitUntil(keepShell(response.clone()));
  });
}

async function asset(request: Request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await (await caches.open(shellCache)).put(request, response.clone());
  return response;
}

async function save(path: string, response: Response) {
  const body = savedCopyOf(path, await response.json().catch(() => undefined));
  if (body === undefined) return;
  const copy = Response.json(body, { headers: { 'x-saved-copy': '1' } });
  await (await caches.open(savedCache)).put(path, copy);
}

function api(event: FetchEvent, path: string) {
  return orCached(event.request, path, response => {
    if (response.ok) event.waitUntil(save(path, response.clone()));
    // A lost session means the saved copy may belong to someone else.
    if (response.status === 401 && path === '/api/me') event.waitUntil(caches.delete(savedCache));
  });
}

/** Signing out wipes the saved copy, so the next person on a shared phone starts clean. */
async function signOut(request: Request) {
  const response = await fetch(request);
  if (response.ok) await caches.delete(savedCache);
  return response;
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
});

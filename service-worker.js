'use strict';

const CACHE_PREFIX = 'advanced-todo-list-shell-';
// Increment this version whenever an app-shell file changes.
const CACHE_NAME = `${CACHE_PREFIX}v8`;
const APP_SCOPE_URL = new URL('./', self.registration.scope);
const APP_INDEX_URL = new URL('index.html', APP_SCOPE_URL).href;
const NETWORK_FIRST_ASSETS = new Set([
  new URL('style.css', APP_SCOPE_URL).href,
  new URL('script.js', APP_SCOPE_URL).href,
]);
const APP_FILES = [
  'index.html',
  'style.css',
  'script.js',
  'pop.mp3',
  'remove sound.wav',
  'undo sound.mp3',
  'task completed sound.mp3',
  'undone completed task sound.wav',
];
const PRECACHE_URLS = [
  APP_SCOPE_URL.href,
  ...APP_FILES.map(file => new URL(file, APP_SCOPE_URL).href),
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(
        PRECACHE_URLS.map(url => new Request(url, { cache: 'reload' }))
      );
    } catch (error) {
      await caches.delete(CACHE_NAME);
      throw error;
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    const hasPreviousVersion = cacheNames.some(
      name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME
    );
    await Promise.all(
      cacheNames
        .filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
        .map(name => caches.delete(name))
    );
    await self.clients.claim();

    if (hasPreviousVersion) {
      const scopePath = new URL(self.registration.scope).pathname;
      const clients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      clients
        .filter(client => new URL(client.url).pathname.startsWith(scopePath))
        .forEach(client => {
          client.postMessage({
            type: 'APP_UPDATE_ACTIVATED',
            version: CACHE_NAME,
          });
        });
    }
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type !== 'SKIP_WAITING') return;

  const waitingWorker = self.registration.waiting;
  if (
    !waitingWorker ||
    waitingWorker.scriptURL !== self.location.href ||
    waitingWorker.state !== 'installed'
  ) {
    return;
  }

  event.waitUntil(self.skipWaiting());
});

async function fetchNavigationNetworkFirst(request) {
  const cache = await caches.open(CACHE_NAME);

  try {
    const networkResponse = await fetch(request, { cache: 'no-cache' });
    if (networkResponse.ok) {
      const cacheUrls = new Set([APP_INDEX_URL, getCacheUrl(request)]);
      try {
        await Promise.all(
          [...cacheUrls].map(url => cache.put(url, networkResponse.clone()))
        );
      } catch (error) {
        console.error('Unable to update the cached page:', error);
      }
    }
    return networkResponse;
  } catch (error) {
    const cachedResponse = await cache.match(getCacheUrl(request));
    if (cachedResponse) return cachedResponse;

    const cachedIndex = await cache.match(APP_INDEX_URL);
    if (cachedIndex) return cachedIndex;

    throw error;
  }
}

function getCacheUrl(request) {
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  return url.href;
}

async function fetchStaticAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  const cacheUrl = getCacheUrl(request);

  if (!NETWORK_FIRST_ASSETS.has(cacheUrl)) {
    const cachedResponse = await cache.match(cacheUrl);
    if (cachedResponse) return cachedResponse;
  }

  try {
    const networkResponse = await fetch(request, { cache: 'no-cache' });
    if (networkResponse.ok) {
      try {
        await cache.put(cacheUrl, networkResponse.clone());
      } catch (error) {
        console.error('Unable to update the cached asset:', error);
      }
    }
    return networkResponse;
  } catch (error) {
    const cachedResponse = await cache.match(cacheUrl);
    if (cachedResponse) return cachedResponse;
    throw error;
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) return;

  const scopeUrl = new URL(self.registration.scope);
  if (!requestUrl.pathname.startsWith(scopeUrl.pathname)) return;

  event.respondWith(
    request.mode === 'navigate'
      ? fetchNavigationNetworkFirst(request)
      : fetchStaticAsset(request)
  );
});

'use strict';

const CACHE_PREFIX = 'advanced-todo-list-shell-';
// Increment this version whenever an app-shell file changes.
const CACHE_NAME = `${CACHE_PREFIX}v3`;
const APP_SCOPE_URL = new URL('./', self.registration.scope);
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
      await cache.addAll(PRECACHE_URLS);
    } catch (error) {
      await caches.delete(CACHE_NAME);
      throw error;
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(
      cacheNames
        .filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
        .map(name => caches.delete(name))
    );
    await self.clients.claim();
  })());
});

async function fetchNavigationNetworkFirst(request) {
  const cache = await caches.open(CACHE_NAME);

  try {
    const networkResponse = await fetch(request);
    const cachedIndex = await cache.match(
      new URL('index.html', APP_SCOPE_URL).href
    );

    if (networkResponse.ok && cachedIndex) {
      const [networkHtml, cachedHtml] = await Promise.all([
        networkResponse.clone().text(),
        cachedIndex.clone().text(),
      ]);
      if (networkHtml !== cachedHtml) return cachedIndex;
    }

    return networkResponse;
  } catch (error) {
    const cachedResponse = await cache.match(request, { ignoreSearch: true });
    if (cachedResponse) return cachedResponse;

    const cachedIndex = await cache.match(
      new URL('index.html', APP_SCOPE_URL).href
    );
    if (cachedIndex) return cachedIndex;

    throw error;
  }
}

async function fetchStaticAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  const cachedResponse = await cache.match(request, { ignoreSearch: true });
  if (cachedResponse) return cachedResponse;
  return fetch(request);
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

'use strict';

const CACHE = 'apteka-v2';
const APP_SHELL = [
  './index.html', './styles.css', './app.js', './engine.js', './storage.js',
  './data/scenarios.js', './manifest.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'
];
const SHELL_URLS = new Set(APP_SHELL.map(path => new URL(path, self.registration.scope).href));
const INDEX_URL = new URL('./index.html', self.registration.scope).href;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const results = await Promise.allSettled(APP_SHELL.map(async path => {
      const url = new URL(path, self.registration.scope).href;
      const response = await fetch(new Request(url, { cache: 'reload' }));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await cache.put(url, response);
    }));
    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        console.warn(`[${CACHE}] Пропущен файл: ${APP_SHELL[index]}`, result.reason);
      }
    });
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('apteka-') && name !== CACHE)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const key = new URL(url);
  key.search = '';
  const navigation = request.mode === 'navigate';
  const cacheKey = navigation ? INDEX_URL : key.href;
  const cacheable = navigation || SHELL_URLS.has(cacheKey);
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok && cacheable) {
        try {
          const cache = await caches.open(CACHE);
          await cache.put(cacheKey, response.clone());
        } catch { /* Успешный сетевой ответ важнее записи в кэш. */ }
      }
      return response;
    } catch {
      const cache = await caches.open(CACHE);
      return (await cache.match(cacheKey)) || Response.error();
    }
  })());
});

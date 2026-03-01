/**
 * sw.js — Service Worker (Offline-First)
 * -------------------------------------------------
 * · Cache-First para assets estáticos (JS, CSS, HTML).
 * · Las peticiones a la API (/api/) se dejan pasar
 *   directamente a la red — nunca se cachean aquí.
 *   La lógica offline de datos la maneja db.js con IndexedDB.
 * -------------------------------------------------
 */

'use strict';

const CACHE_NAME = 'peerreview-v2';

const ASSETS_ESTATICOS = [
  '/index.html',
  '/styles.css',
  '/db.js',
  '/controller.js',
  '/app.js',
  '/manifest.json',
];

/* ── INSTALL ── */
self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(ASSETS_ESTATICOS))
      .then(() => self.skipWaiting())
  );
});

/* ── ACTIVATE ── */
self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then(nombres => Promise.all(
        nombres
          .filter(n => n !== CACHE_NAME)
          .map(n => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

/* ── FETCH ── */
self.addEventListener('fetch', (evento) => {
  const url = evento.request.url;

  // ✅ Dejar pasar SIEMPRE las peticiones a la API sin interceptar
  if (url.includes('localhost:3000') || url.includes('/api/')) {
    return; // el navegador las maneja directamente
  }

  // Solo interceptar GET de assets del frontend
  if (evento.request.method !== 'GET') return;
  if (!url.startsWith('http')) return;

  evento.respondWith(
    caches.match(evento.request).then(cacheada => {
      if (cacheada) return cacheada;

      return fetch(evento.request)
        .then(respuesta => {
          if (!respuesta || respuesta.status !== 200) return respuesta;

          const copia = respuesta.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(evento.request, copia));
          return respuesta;
        })
        .catch(() => caches.match('/index.html'));
    })
  );
});
/**
 * sw.js — Service Worker (Offline-First, iOS compatible)
 * -------------------------------------------------
 * Correcciones iOS:
 *  · Cache-First agresivo — todos los assets se pre-cachean en install.
 *  · Las peticiones /api/ y a otros orígenes (localhost:3000) NUNCA
 *    se interceptan — van directo a la red.
 *  · Fallback a index.html para cualquier navegación sin caché.
 *  · CACHE_NAME versionado — incrementar para forzar actualización.
 * -------------------------------------------------
 */

'use strict';

const CACHE_NAME = 'peerreview-v4';

const ASSETS = [
  '/views/selector.html',
  '/views/editor.html',
  '/views/editor.js',
  '/views/revisor.html',
  '/views/revisor.js',
  '/views/autor.html',
  '/views/autor.js',
  '/db.js',
  '/controller.js',
  '/manifest.json',
];

/* ── INSTALL: pre-cachear todo el shell ── */
self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('[SW] Pre-cacheando assets…');
        // addAll falla si cualquier recurso no se puede cachear.
        // Usamos add individual para mayor tolerancia en iOS.
        return Promise.allSettled(ASSETS.map(url => cache.add(url)));
      })
      .then(() => {
        console.log('[SW] Assets cacheados. Activando inmediatamente.');
        return self.skipWaiting();
      })
  );
});

/* ── ACTIVATE: limpiar cachés obsoletos ── */
self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then(nombres => Promise.all(
        nombres
          .filter(n => n !== CACHE_NAME)
          .map(n => {
            console.log('[SW] Eliminando caché obsoleto:', n);
            return caches.delete(n);
          })
      ))
      .then(() => {
        console.log('[SW] Activado. Controlando todos los clientes.');
        return self.clients.claim();
      })
  );
});

/* ── FETCH: Cache-First para assets, pass-through para API ── */
self.addEventListener('fetch', (evento) => {
  const url = new URL(evento.request.url);

  // ── Regla 1: Ignorar peticiones que no son GET ──
  if (evento.request.method !== 'GET') return;

  // ── Regla 2: Dejar pasar SIEMPRE las peticiones a la API ──
  // Incluye localhost:3000, IP local, y cualquier /api/ path
  if (
    url.port === '3000' ||
    url.pathname.startsWith('/api/') ||
    url.hostname !== self.location.hostname
  ) {
    return; // El navegador maneja esta petición directamente
  }

  // ── Regla 3: Cache-First para assets del frontend ──
  evento.respondWith(
    caches.match(evento.request).then(cacheada => {
      if (cacheada) {
        // Cache hit — servir sin red
        return cacheada;
      }

      // Cache miss — intentar red y guardar para la próxima
      return fetch(evento.request)
        .then(respuesta => {
          // Solo cachear respuestas válidas
          if (!respuesta || respuesta.status !== 200 || respuesta.type === 'error') {
            return respuesta;
          }

          const copia = respuesta.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(evento.request, copia));
          return respuesta;
        })
        .catch(() => {
          // Sin red y sin caché: devolver index.html como fallback
          return caches.match('/views/selector.html');
        });
    })
  );
});
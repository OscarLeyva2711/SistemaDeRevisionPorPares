/**
 * db.js — Capa de persistencia híbrida (Offline-First)
 * -------------------------------------------------
 * Estrategia:
 *  · CON red  → escribe/lee en la API REST (PostgreSQL).
 *  · SIN red  → escribe/lee en IndexedDB local.
 *  · Al reconectar → sincroniza la cola de operaciones pendientes.
 *
 * La interfaz pública (nombres de funciones y firmas) es idéntica
 * a la versión anterior: controller.js no cambia nada.
 * -------------------------------------------------
 */

'use strict';

/* ======================================================
   Configuración
   ====================================================== */

/** URL base de la API REST. Cambiar en producción. */
const API_URL   = 'http://localhost:3000/api';

/** Nombre y versión de la base de datos IndexedDB local. */
const IDB_NAME    = 'peerreview_db';
const IDB_VERSION = 2; // versión 2 añade el store "cola_sync"

/* ======================================================
   1. IndexedDB — inicialización
   ====================================================== */

/**
 * Abre (o migra) la base de datos IndexedDB local.
 * Stores:
 *  · articulos  — caché local de artículos
 *  · revisores  — caché local del pool de revisores
 *  · cola_sync  — operaciones pendientes de enviar al servidor
 * @returns {Promise<IDBDatabase>}
 */
function _abrirIDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);

    req.onupgradeneeded = (evento) => {
      const db = evento.target.result;

      if (!db.objectStoreNames.contains('articulos')) {
        db.createObjectStore('articulos', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('revisores')) {
        const storeRevisores = db.createObjectStore('revisores', { keyPath: 'id' });
        // Sembrar pool inicial solo en la primera instalación
        const poolInicial = [
          { id: 'R01', alias: 'Revisor Anónimo A', especialidad: 'Ciencias de la Computación', disponible: true  },
          { id: 'R02', alias: 'Revisor Anónimo B', especialidad: 'Matemáticas Aplicadas',       disponible: true  },
          { id: 'R03', alias: 'Revisor Anónimo C', especialidad: 'Inteligencia Artificial',     disponible: false },
          { id: 'R04', alias: 'Revisor Anónimo D', especialidad: 'Ingeniería de Software',      disponible: true  },
          { id: 'R05', alias: 'Revisor Anónimo E', especialidad: 'Estadística y Datos',         disponible: false },
          { id: 'R06', alias: 'Revisor Anónimo F', especialidad: 'Redes y Comunicaciones',      disponible: true  },
        ];
        poolInicial.forEach(r => storeRevisores.add(r));
      }
      // Store de cola de sincronización (nuevo en versión 2)
      if (!db.objectStoreNames.contains('cola_sync')) {
        // autoIncrement genera la clave automáticamente
        db.createObjectStore('cola_sync', { keyPath: 'clave', autoIncrement: true });
      }
    };

    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror   = (e) => reject(new Error(`Error abriendo IndexedDB: ${e.target.error}`));
  });
}

/**
 * Helper: ejecuta una operación sobre un store de IndexedDB.
 * @param {string}   store
 * @param {'readonly'|'readwrite'} mode
 * @param {function(IDBObjectStore): IDBRequest} fn
 * @returns {Promise<any>}
 */
async function _idb(store, mode, fn) {
  const db = await _abrirIDB();
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror   = (e) => reject(new Error(`IDB [${store}]: ${e.target.error}`));
  });
}

/**
 * Helper: getAll sobre un store de IndexedDB.
 * @param {string} store
 * @returns {Promise<Array>}
 */
async function _idbGetAll(store) {
  const db = await _abrirIDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).getAll();
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror   = (e) => reject(new Error(`IDB getAll [${store}]: ${e.target.error}`));
  });
}

/* ======================================================
   2. Cola de sincronización offline → online
   ====================================================== */

/**
 * Encola una operación para enviar al servidor cuando haya red.
 * @param {{ metodo: string, endpoint: string, cuerpo?: object }} operacion
 */
async function _encolarOperacion(operacion) {
  await _idb('cola_sync', 'readwrite', store => store.add({
    ...operacion,
    timestamp: new Date().toISOString(),
  }));
  console.log('[DB] Operación encolada para sync:', operacion.metodo, operacion.endpoint);
}

/**
 * Procesa y vacía la cola de operaciones pendientes.
 * Se llama automáticamente al detectar reconexión (evento 'online').
 */
async function sincronizarCola() {
  const pendientes = await _idbGetAll('cola_sync');
  if (pendientes.length === 0) return;

  console.log(`[DB] Sincronizando ${pendientes.length} operación(es) pendiente(s)…`);

  for (const op of pendientes) {
    try {
      await _fetchAPI(op.endpoint, op.metodo, op.cuerpo);
      // Eliminar de la cola solo si tuvo éxito
      await _idb('cola_sync', 'readwrite', store => store.delete(op.clave));
      console.log(`[DB] Sincronizada: ${op.metodo} ${op.endpoint}`);
    } catch (err) {
      // Si falla, la operación permanece en la cola para el próximo intento
      console.warn(`[DB] No se pudo sincronizar: ${op.metodo} ${op.endpoint}`, err.message);
      break; // detener al primer error (orden garantizado)
    }
  }
}

// Escuchar reconexión y disparar sincronización automáticamente
window.addEventListener('online', () => {
  console.log('[DB] Red recuperada. Iniciando sincronización…');
  sincronizarCola();
});

/* ======================================================
   3. Helper de fetch a la API REST
   ====================================================== */

/**
 * Realiza una petición HTTP a la API REST.
 * @param {string}  endpoint  — ruta relativa, ej. '/articulos'
 * @param {string}  metodo    — 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
 * @param {object}  [cuerpo]  — body JSON (opcional)
 * @returns {Promise<any>}    — campo `data` de la respuesta
 * @throws {Error}            — si la respuesta no es ok
 */
async function _fetchAPI(endpoint, metodo = 'GET', cuerpo = null) {
  const opciones = {
    method:  metodo,
    headers: { 'Content-Type': 'application/json' },
  };
  if (cuerpo) opciones.body = JSON.stringify(cuerpo);

  const respuesta = await fetch(`${API_URL}${endpoint}`, opciones);
  const json      = await respuesta.json();

  if (!respuesta.ok || !json.ok) {
    throw new Error(json.error || `Error HTTP ${respuesta.status}`);
  }

  return json.data;
}

/* ======================================================
   4. API pública — Artículos
   Mismos nombres que la versión IndexedDB anterior.
   ====================================================== */

/**
 * Guarda un artículo.
 * · Con red  → POST /api/articulos + actualiza caché local.
 * · Sin red  → guarda en IndexedDB + encola para sync.
 * @param {object} articulo
 * @returns {Promise<void>}
 */
async function db_guardarArticulo(articulo) {
  // Normalizar fechaCreacion a string ISO para transporte y almacenamiento
  const registro = {
    ...articulo,
    fechaCreacion: articulo.fechaCreacion instanceof Date
      ? articulo.fechaCreacion.toISOString()
      : articulo.fechaCreacion,
  };

  if (navigator.onLine) {
    // Enviar al servidor (upsert: POST con ON CONFLICT en el backend)
    await _fetchAPI('/articulos', 'POST', registro);
  } else {
    // Encolar para cuando haya red
    await _encolarOperacion({ metodo: 'POST', endpoint: '/articulos', cuerpo: registro });
  }

  // Siempre actualizar caché local (fuente de verdad offline)
  await _idb('articulos', 'readwrite', store => store.put(registro));
}

/**
 * Elimina un artículo por su ID.
 * · Con red  → DELETE /api/articulos/:id + elimina de caché.
 * · Sin red  → elimina de IndexedDB + encola para sync.
 * @param {string} id
 * @returns {Promise<void>}
 */
async function db_eliminarArticulo(id) {
  if (navigator.onLine) {
    await _fetchAPI(`/articulos/${id}`, 'DELETE');
  } else {
    await _encolarOperacion({ metodo: 'DELETE', endpoint: `/articulos/${id}` });
  }

  // Siempre eliminar del caché local
  await _idb('articulos', 'readwrite', store => store.delete(id));
}

/**
 * Obtiene todos los artículos.
 * · Con red  → GET /api/articulos y actualiza caché local.
 * · Sin red  → lee desde IndexedDB.
 * @returns {Promise<Array>}
 */
async function db_obtenerArticulos() {
  if (navigator.onLine) {
    try {
      const articulos = await _fetchAPI('/articulos', 'GET');

      // Actualizar caché local con los datos del servidor
      const db = await _abrirIDB();
      const tx = db.transaction('articulos', 'readwrite');
      const store = tx.objectStore('articulos');
      // Limpiar y reescribir para mantener sincronía exacta
      store.clear();
      articulos.forEach(a => store.put(a));

      return articulos.map(a => ({ ...a, fechaCreacion: new Date(a.fechaCreacion) }));
    } catch (err) {
      console.warn('[DB] Fallo al obtener del servidor, usando caché local:', err.message);
      // Caer al caché si la API falla aunque haya red
    }
  }

  // Leer desde IndexedDB (offline o fallback)
  const locales = await _idbGetAll('articulos');
  return locales
    .map(a => ({ ...a, fechaCreacion: new Date(a.fechaCreacion) }))
    .sort((a, b) => b.fechaCreacion - a.fechaCreacion);
}

/**
 * Actualiza un artículo existente (usado al asignar revisores).
 * @param {object} articulo
 * @returns {Promise<void>}
 */
async function db_actualizarArticulo(articulo) {
  const registro = {
    ...articulo,
    fechaCreacion: articulo.fechaCreacion instanceof Date
      ? articulo.fechaCreacion.toISOString()
      : articulo.fechaCreacion,
  };

  if (navigator.onLine) {
    await _fetchAPI(`/articulos/${articulo.id}`, 'PUT', registro);
  } else {
    await _encolarOperacion({
      metodo:   'PUT',
      endpoint: `/articulos/${articulo.id}`,
      cuerpo:   registro,
    });
  }

  // Actualizar caché local
  await _idb('articulos', 'readwrite', store => store.put(registro));
}

/* ======================================================
   5. API pública — Revisores
   ====================================================== */

/**
 * Obtiene todos los revisores.
 * · Con red  → GET /api/revisores y actualiza caché local.
 * · Sin red  → lee desde IndexedDB.
 * @returns {Promise<Array>}
 */
async function db_obtenerRevisores() {
  if (navigator.onLine) {
    try {
      const revisores = await _fetchAPI('/revisores', 'GET');

      // Actualizar caché local
      const db    = await _abrirIDB();
      const tx    = db.transaction('revisores', 'readwrite');
      const store = tx.objectStore('revisores');
      store.clear();
      revisores.forEach(r => store.put(r));

      return revisores;
    } catch (err) {
      console.warn('[DB] Fallo al obtener revisores del servidor, usando caché:', err.message);
    }
  }

  return _idbGetAll('revisores');
}

/**
 * Actualiza la disponibilidad de un revisor.
 * @param {string}  revisorId
 * @param {boolean} disponible
 * @returns {Promise<void>}
 */
async function db_actualizarDisponibilidadRevisor(revisorId, disponible) {
  if (navigator.onLine) {
    await _fetchAPI(`/revisores/${revisorId}/disponibilidad`, 'PATCH', { disponible });
  } else {
    await _encolarOperacion({
      metodo:   'PATCH',
      endpoint: `/revisores/${revisorId}/disponibilidad`,
      cuerpo:   { disponible },
    });
  }

  // Actualizar caché local
  const db = await _abrirIDB();
  return new Promise((resolve, reject) => {
    const tx    = db.transaction('revisores', 'readwrite');
    const store = tx.objectStore('revisores');
    const get   = store.get(revisorId);
    get.onsuccess = (e) => {
      const revisor = e.target.result;
      if (!revisor) return reject(new Error(`Revisor ${revisorId} no encontrado en caché.`));
      revisor.disponible = disponible;
      const put = store.put(revisor);
      put.onsuccess = () => resolve();
      put.onerror   = (ev) => reject(new Error(`Error al actualizar revisor local: ${ev.target.error}`));
    };
    get.onerror = (e) => reject(new Error(`Error al leer revisor local: ${e.target.error}`));
  });
}
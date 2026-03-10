/**
 * db.js — Capa de persistencia híbrida v4
 * -------------------------------------------------
 * Nuevo en v4:
 *  · db_guardarPDF / db_obtenerURLPDF
 *  · db_guardarComentario / db_obtenerComentarios
 *  · db_guardarBorrador / db_obtenerBorrador
 *  · IDB_VERSION 3 — stores nuevos: pdfs, comentarios, borradores
 * -------------------------------------------------
 */

'use strict';

const API_URL     = 'http://localhost:3000/api';
const API_TIMEOUT = 3000;
const IDB_NAME    = 'peerreview_db';
const IDB_VERSION = 3;

/* ======================================================
   1. IndexedDB
   ====================================================== */

function _abrirIDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);

    req.onupgradeneeded = (evento) => {
      const db  = evento.target.result;
      const old = evento.oldVersion;

      // v1 stores
      if (!db.objectStoreNames.contains('articulos')) {
        db.createObjectStore('articulos', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('revisores')) {
        const s = db.createObjectStore('revisores', { keyPath: 'id' });
        [
          { id:'R01', alias:'Revisor Anónimo A', especialidad:'Ciencias de la Computación', disponible:true  },
          { id:'R02', alias:'Revisor Anónimo B', especialidad:'Matemáticas Aplicadas',       disponible:true  },
          { id:'R03', alias:'Revisor Anónimo C', especialidad:'Inteligencia Artificial',     disponible:false },
          { id:'R04', alias:'Revisor Anónimo D', especialidad:'Ingeniería de Software',      disponible:true  },
          { id:'R05', alias:'Revisor Anónimo E', especialidad:'Estadística y Datos',         disponible:false },
          { id:'R06', alias:'Revisor Anónimo F', especialidad:'Redes y Comunicaciones',      disponible:true  },
        ].forEach(r => s.add(r));
      }
      if (!db.objectStoreNames.contains('cola_sync')) {
        db.createObjectStore('cola_sync', { keyPath: 'clave', autoIncrement: true });
      }

      // v3 stores nuevos
      if (!db.objectStoreNames.contains('pdfs')) {
        // Guarda el Blob del PDF indexado por articulo_id
        db.createObjectStore('pdfs', { keyPath: 'articulo_id' });
      }
      if (!db.objectStoreNames.contains('comentarios')) {
        const s = db.createObjectStore('comentarios', { keyPath: 'id', autoIncrement: true });
        s.createIndex('por_articulo', 'articulo_id', { unique: false });
      }
      if (!db.objectStoreNames.contains('borradores')) {
        // keyPath compuesto: "articulo_id:revisor_id"
        db.createObjectStore('borradores', { keyPath: 'clave' });
      }
    };

    req.onsuccess = e => resolve(e.target.result);
    req.onerror   = e => reject(new Error(`IDB error: ${e.target.error}`));
  });
}

async function _idb(store, mode, fn) {
  const db = await _abrirIDB();
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    req.onsuccess = e => resolve(e.target.result);
    req.onerror   = e => reject(new Error(`IDB [${store}]: ${e.target.error}`));
  });
}

async function _idbGetAll(store) {
  const db = await _abrirIDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).getAll();
    req.onsuccess = e => resolve(e.target.result);
    req.onerror   = e => reject(new Error(`IDB getAll [${store}]: ${e.target.error}`));
  });
}

/* ======================================================
   2. Detección real de conectividad
   ====================================================== */

async function _servidorAccesible() {
  if (!navigator.onLine) return false;
  try {
    const ctrl    = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), API_TIMEOUT);
    const res     = await fetch(`${API_URL}/health`, { method:'GET', signal:ctrl.signal, cache:'no-store' });
    clearTimeout(timeout);
    return res.ok;
  } catch { return false; }
}

/* ======================================================
   3. Fetch con timeout
   ====================================================== */

async function _fetchAPI(endpoint, metodo = 'GET', cuerpo = null) {
  const ctrl    = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), API_TIMEOUT);

  const opts = { method:metodo, headers:{'Content-Type':'application/json'}, signal:ctrl.signal, cache:'no-store' };
  if (cuerpo) opts.body = JSON.stringify(cuerpo);

  try {
    const res  = await fetch(`${API_URL}${endpoint}`, opts);
    clearTimeout(timeout);
    const json = await res.json();
    if (!res.ok || !json.ok) throw new Error(json.error || `HTTP ${res.status}`);
    return json.data;
  } catch (err) {
    clearTimeout(timeout);
    throw err;
  }
}

/* Fetch multipart (para subir archivos) */
async function _fetchAPIMultipart(endpoint, formData) {
  const ctrl    = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 15000); // 15s para subida

  try {
    const res  = await fetch(`${API_URL}${endpoint}`, { method:'POST', body:formData, signal:ctrl.signal });
    clearTimeout(timeout);
    const json = await res.json();
    if (!res.ok || !json.ok) throw new Error(json.error || `HTTP ${res.status}`);
    return json.data;
  } catch (err) {
    clearTimeout(timeout);
    throw err;
  }
}

/* ======================================================
   4. Cola de sincronización
   ====================================================== */

async function _encolarOperacion(op) {
  await _idb('cola_sync', 'readwrite', s => s.add({ ...op, timestamp: new Date().toISOString() }));
}

async function sincronizarCola() {
  if (!(await _servidorAccesible())) return;
  const pendientes = await _idbGetAll('cola_sync');
  if (!pendientes.length) return;

  for (const op of pendientes) {
    try {
      await _fetchAPI(op.endpoint, op.metodo, op.cuerpo);
      await _idb('cola_sync', 'readwrite', s => s.delete(op.clave));
    } catch (err) {
      console.warn('[DB] Sync fallida:', op.metodo, op.endpoint, err.message);
      break;
    }
  }
}

window.addEventListener('online', () => sincronizarCola());

/* ======================================================
   5. Artículos
   ====================================================== */

async function db_guardarArticulo(articulo) {
  const registro = {
    ...articulo,
    fechaCreacion: articulo.fechaCreacion instanceof Date
      ? articulo.fechaCreacion.toISOString()
      : articulo.fechaCreacion,
  };

  await _idb('articulos', 'readwrite', s => s.put(registro));

  const ok = await _servidorAccesible();
  if (ok) {
    try { await _fetchAPI('/articulos', 'POST', registro); }
    catch { await _encolarOperacion({ metodo:'POST', endpoint:'/articulos', cuerpo:registro }); }
  } else {
    await _encolarOperacion({ metodo:'POST', endpoint:'/articulos', cuerpo:registro });
  }
}

async function db_eliminarArticulo(id) {
  await _idb('articulos', 'readwrite', s => s.delete(id));

  const ok = await _servidorAccesible();
  if (ok) {
    try { await _fetchAPI(`/articulos/${id}`, 'DELETE'); }
    catch { await _encolarOperacion({ metodo:'DELETE', endpoint:`/articulos/${id}` }); }
  } else {
    await _encolarOperacion({ metodo:'DELETE', endpoint:`/articulos/${id}` });
  }
}

async function db_obtenerArticulos() {
  const ok = await _servidorAccesible();
  if (ok) {
    try {
      const data = await _fetchAPI('/articulos');
      const db   = await _abrirIDB();
      const tx   = db.transaction('articulos', 'readwrite');
      const s    = tx.objectStore('articulos');
      s.clear();
      data.forEach(a => s.put(a));
      return data.map(a => ({ ...a, fechaCreacion: new Date(a.fechaCreacion) }));
    } catch (err) {
      console.warn('[DB] Fallback a IDB para artículos:', err.message);
    }
  }
  const locales = await _idbGetAll('articulos');
  return locales
    .map(a => ({ ...a, fechaCreacion: new Date(a.fechaCreacion) }))
    .sort((a, b) => b.fechaCreacion - a.fechaCreacion);
}

async function db_actualizarArticulo(articulo) {
  const registro = {
    ...articulo,
    fechaCreacion: articulo.fechaCreacion instanceof Date
      ? articulo.fechaCreacion.toISOString()
      : articulo.fechaCreacion,
  };

  await _idb('articulos', 'readwrite', s => s.put(registro));

  const ok = await _servidorAccesible();
  if (ok) {
    try { await _fetchAPI(`/articulos/${articulo.id}`, 'PUT', registro); }
    catch { await _encolarOperacion({ metodo:'PUT', endpoint:`/articulos/${articulo.id}`, cuerpo:registro }); }
  } else {
    await _encolarOperacion({ metodo:'PUT', endpoint:`/articulos/${articulo.id}`, cuerpo:registro });
  }
}

/* ======================================================
   6. Revisores
   ====================================================== */

async function db_obtenerRevisores() {
  const ok = await _servidorAccesible();
  if (ok) {
    try {
      const data = await _fetchAPI('/revisores');
      const db   = await _abrirIDB();
      const tx   = db.transaction('revisores', 'readwrite');
      const s    = tx.objectStore('revisores');
      s.clear();
      data.forEach(r => s.put(r));
      return data;
    } catch (err) {
      console.warn('[DB] Fallback a IDB para revisores:', err.message);
    }
  }
  return _idbGetAll('revisores');
}

async function db_actualizarDisponibilidadRevisor(revisorId, disponible) {
  const db = await _abrirIDB();
  await new Promise((resolve, reject) => {
    const tx  = db.transaction('revisores', 'readwrite');
    const s   = tx.objectStore('revisores');
    const get = s.get(revisorId);
    get.onsuccess = e => {
      const r = e.target.result;
      if (!r) return reject(new Error(`Revisor ${revisorId} no encontrado`));
      r.disponible = disponible;
      const put = s.put(r);
      put.onsuccess = () => resolve();
      put.onerror   = ev => reject(new Error(ev.target.error));
    };
    get.onerror = e => reject(new Error(e.target.error));
  });

  const ok = await _servidorAccesible();
  if (ok) {
    try { await _fetchAPI(`/revisores/${revisorId}/disponibilidad`, 'PATCH', { disponible }); }
    catch { await _encolarOperacion({ metodo:'PATCH', endpoint:`/revisores/${revisorId}/disponibilidad`, cuerpo:{ disponible } }); }
  } else {
    await _encolarOperacion({ metodo:'PATCH', endpoint:`/revisores/${revisorId}/disponibilidad`, cuerpo:{ disponible } });
  }
}

/* ======================================================
   7. PDFs
   ====================================================== */

/**
 * Guarda un PDF en IndexedDB (como Blob) y lo sube al servidor.
 * @param {string} articuloId
 * @param {File}   archivo
 */
async function db_guardarPDF(articuloId, archivo) {
  // Guardar Blob en IDB para acceso offline
  const blob = await archivo.arrayBuffer();
  await _idb('pdfs', 'readwrite', s => s.put({ articulo_id: articuloId, blob, tipo: archivo.type }));

  // Subir al servidor si hay red
  const ok = await _servidorAccesible();
  if (ok) {
    try {
      const form = new FormData();
      form.append('pdf', archivo);
      await _fetchAPIMultipart(`/articulos/${articuloId}/pdf`, form);
    } catch (err) {
      console.warn('[DB] PDF no subido al servidor, disponible offline:', err.message);
    }
  }
}

/**
 * Obtiene la URL del PDF para mostrar en un <iframe>.
 * Prioriza el servidor si hay red, cae a IDB si no.
 * @param {string} articuloId
 * @returns {Promise<string|null>}
 */
async function db_obtenerURLPDF(articuloId) {
  const ok = await _servidorAccesible();
  if (ok) {
    // Verificar si existe en servidor
    try {
      const res = await fetch(`${API_URL}/articulos/${articuloId}/pdf`, { method:'HEAD', cache:'no-store' });
      if (res.ok) return `${API_URL}/articulos/${articuloId}/pdf`;
    } catch { /* caer a IDB */ }
  }

  // Buscar en IDB
  try {
    const registro = await _idb('pdfs', 'readonly', s => s.get(articuloId));
    if (!registro) return null;
    const blob = new Blob([registro.blob], { type: registro.tipo || 'application/pdf' });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

/* ======================================================
   8. Comentarios
   ====================================================== */

/**
 * Guarda un comentario. Offline: solo IDB con flag _pendiente.
 * @param {{ articulo_id, revisor_id, contenido, fecha }} comentario
 */
async function db_guardarComentario(comentario) {
  const ok = await _servidorAccesible();

  if (ok) {
    try {
      // Enviar al servidor
      const guardado = await _fetchAPI(`/articulos/${comentario.articulo_id}/comentarios`, 'POST', comentario);
      // Guardar en IDB sin flag pendiente
      await _idb('comentarios', 'readwrite', s => s.add({ ...guardado, _pendiente: false }));
      return;
    } catch (err) {
      console.warn('[DB] Comentario no enviado al servidor:', err.message);
    }
  }

  // Offline: guardar en IDB con flag pendiente
  const local = { ...comentario, _pendiente: true };
  await _idb('comentarios', 'readwrite', s => s.add(local));
  // Encolar para sync
  await _encolarOperacion({ metodo:'POST', endpoint:`/articulos/${comentario.articulo_id}/comentarios`, cuerpo:comentario });
}

/**
 * Obtiene todos los comentarios de un artículo.
 * Mezcla servidor (si hay red) + IDB local.
 */
async function db_obtenerComentarios(articuloId) {
  const ok = await _servidorAccesible();

  if (ok) {
    try {
      const data = await _fetchAPI(`/articulos/${articuloId}/comentarios`);
      // Actualizar caché IDB
      const db = await _abrirIDB();
      // Eliminar comentarios del servidor para este artículo y reescribir
      await new Promise((resolve, reject) => {
        const tx    = db.transaction('comentarios', 'readwrite');
        const store = tx.objectStore('comentarios');
        const idx   = store.index('por_articulo');
        const req   = idx.getAll(articuloId);
        req.onsuccess = e => {
          // Eliminar los no-pendientes (ya sincronizados)
          e.target.result
            .filter(c => !c._pendiente)
            .forEach(c => store.delete(c.id));
          // Añadir los del servidor
          data.forEach(c => store.put({ ...c, _pendiente: false }));
          tx.oncomplete = () => resolve();
          tx.onerror    = () => reject(tx.error);
        };
      });
      // Devolver servidor + pendientes locales
      const pendientes = await _idbGetComentariosArticulo(articuloId);
      return [...data.map(c => ({ ...c, _pendiente:false })), ...pendientes.filter(c => c._pendiente)];
    } catch (err) {
      console.warn('[DB] Fallback a IDB para comentarios:', err.message);
    }
  }

  return _idbGetComentariosArticulo(articuloId);
}

async function _idbGetComentariosArticulo(articuloId) {
  const db = await _abrirIDB();
  return new Promise((resolve, reject) => {
    const tx  = db.transaction('comentarios', 'readonly');
    const idx = tx.objectStore('comentarios').index('por_articulo');
    const req = idx.getAll(articuloId);
    req.onsuccess = e => resolve(e.target.result);
    req.onerror   = e => reject(new Error(e.target.error));
  });
}

/* ======================================================
   9. Borradores (autoguardado del revisor)
   ====================================================== */

async function db_guardarBorrador(articuloId, revisorId, texto) {
  const clave = `${articuloId}:${revisorId}`;
  await _idb('borradores', 'readwrite', s => s.put({ clave, texto, fecha: new Date().toISOString() }));
}

async function db_obtenerBorrador(articuloId, revisorId) {
  const clave = `${articuloId}:${revisorId}`;
  try {
    const r = await _idb('borradores', 'readonly', s => s.get(clave));
    return r ? r.texto : null;
  } catch { return null; }
}

/* ======================================================
   10. Aprobar comentario (visible para el autor)
   ====================================================== */

/**
 * El editor aprueba o desaprueba un comentario para que sea visible al autor.
 * @param {number}  comentarioId
 * @param {boolean} visibleAutor
 */
async function db_aprobarComentario(comentarioId, visibleAutor) {
  // Actualizar en IDB
  const db = await _abrirIDB();
  await new Promise((resolve, reject) => {
    const tx    = db.transaction('comentarios', 'readwrite');
    const store = tx.objectStore('comentarios');
    const get   = store.get(comentarioId);
    get.onsuccess = e => {
      const c = e.target.result;
      if (!c) return resolve(); // no está en caché local, ok
      c.visible_autor = visibleAutor;
      const put = store.put(c);
      put.onsuccess = () => resolve();
      put.onerror   = ev => reject(new Error(ev.target.error));
    };
    get.onerror = e => resolve(); // ignorar si no existe en IDB
  });

  // Enviar al servidor
  const ok = await _servidorAccesible();
  if (ok) {
    await _fetchAPI(`/articulos/_/comentarios/${comentarioId}/aprobar`, 'PATCH', { visible_autor: visibleAutor });
  } else {
    await _encolarOperacion({
      metodo:   'PATCH',
      endpoint: `/articulos/_/comentarios/${comentarioId}/aprobar`,
      cuerpo:   { visible_autor: visibleAutor },
    });
  }
}

/**
 * Obtiene comentarios visibles para el autor (aprobados por el editor).
 * @param {string} articuloId
 * @returns {Promise<Array>}
 */
async function db_obtenerComentariosVisibles(articuloId) {
  const ok = await _servidorAccesible();
  if (ok) {
    try {
      return await _fetchAPI(`/articulos/${articuloId}/comentarios?visible_autor=true`);
    } catch (err) {
      console.warn('[DB] Fallback IDB para comentarios visibles:', err.message);
    }
  }
  const todos = await _idbGetComentariosArticulo(articuloId);
  return todos.filter(c => c.visible_autor);
}

/**
 * controller.js — Lógica de negocio (async/await)
 * -------------------------------------------------
 * NO toca el DOM. NO conoce IndexedDB ni la API directamente.
 * Delega toda persistencia a db.js.
 * -------------------------------------------------
 */

'use strict';

/* ======================================================
   1. Validación de títulos
   ====================================================== */

const _REGEX_ALFANUMERICO = /[a-zA-ZáéíóúàèìòùäëïöüñÁÉÍÓÚÑ0-9]/;

function validarTitulo(titulo) {
  const limpio = (titulo ?? '').trim();

  if (!limpio) {
    return {
      valido: false,
      mensaje: 'El título es obligatorio. Por favor, escribe un título para el manuscrito.',
    };
  }

  if (!_REGEX_ALFANUMERICO.test(limpio)) {
    return {
      valido: false,
      mensaje: 'El título no puede estar compuesto únicamente por caracteres especiales. Incluye al menos una letra o número.',
    };
  }

  return { valido: true, mensaje: '' };
}

/* ======================================================
   2. Gestión de artículos
   ====================================================== */

/**
 * Crea, persiste y devuelve el artículo.
 * @param {string} titulo
 * @returns {Promise<object>} artículo completo
 */
async function crearArticulo(titulo) {
  const { valido, mensaje } = validarTitulo(titulo);
  if (!valido) throw new Error(mensaje);

  const articulo = {
    id:            `ART-${Date.now()}`,
    titulo:        titulo.trim(),
    fechaCreacion: new Date(),
    estado:        'en_revision',
    revisores:     [],
  };

  await db_guardarArticulo(articulo);
  return articulo;   // ← devuelve el objeto en memoria, no lo busca en BD
}

async function eliminarArticulo(articuloId) {
  await db_eliminarArticulo(articuloId);
  return true;
}

async function obtenerArticulos() {
  return db_obtenerArticulos();
}

/* ======================================================
   3. Gestión de revisores
   ====================================================== */

function _barajar(arr) {
  const copia = [...arr];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

/**
 * Asigna 2 revisores disponibles al artículo.
 *
 * IMPORTANTE: recibe el objeto artículo directamente para evitar
 * la condición de carrera entre guardar en BD y volver a buscarlo.
 *
 * @param {object} articulo — objeto completo devuelto por crearArticulo()
 * @returns {Promise<{ articuloId, tituloArticulo, revisores }>}
 */
async function asignarRevisores(articulo) {
  if (!articulo || !articulo.id) {
    throw new Error('Se requiere el objeto artículo completo.');
  }

  // Solo necesitamos consultar revisores — el artículo ya está en memoria
  const todosRevisores = await db_obtenerRevisores();
  const candidatos     = todosRevisores.filter(r => r.disponible);

  if (candidatos.length < 2) {
    throw new Error(
      `No hay suficientes revisores disponibles. ` +
      `Se necesitan al menos 2 y actualmente hay ${candidatos.length}. ` +
      `Contacta al administrador del sistema.`
    );
  }

  const asignados = _barajar(candidatos).slice(0, 2);

  // Mutar el artículo en memoria y persistir
  articulo.revisores = asignados.map(r => r.id);
  await db_actualizarArticulo(articulo);

  return {
    articuloId:     articulo.id,
    tituloArticulo: articulo.titulo,
    revisores:      asignados,
  };
}

async function obtenerRevisores() {
  return db_obtenerRevisores();
}

async function actualizarDisponibilidadRevisor(revisorId, disponible) {
  await db_actualizarDisponibilidadRevisor(revisorId, disponible);
  return true;
}
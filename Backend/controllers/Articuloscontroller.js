/**
 * controllers/articulosController.js
 * -------------------------------------------------
 * Lógica de negocio del lado del servidor para artículos.
 * Cada función corresponde a un endpoint de la API.
 *
 * Formato de respuesta uniforme:
 *   { ok: true,  data: ... }
 *   { ok: false, error: "mensaje" }
 * -------------------------------------------------
 */

'use strict';

const pool = require('../db/pool');

/* ======================================================
   GET /api/articulos
   Devuelve todos los artículos ordenados por fecha desc.
   ====================================================== */
async function obtenerArticulos(req, res) {
  try {
    const resultado = await pool.query(
      `SELECT
         id,
         titulo,
         fecha_creacion  AS "fechaCreacion",
         estado,
         revisores
       FROM articulos
       ORDER BY fecha_creacion DESC`
    );

    res.json({ ok: true, data: resultado.rows });
  } catch (err) {
    console.error('[articulosController] obtenerArticulos:', err.message);
    res.status(500).json({ ok: false, error: 'Error al obtener los artículos.' });
  }
}

/* ======================================================
   POST /api/articulos
   Crea un artículo nuevo.
   Body esperado: { id, titulo, fechaCreacion, estado, revisores }
   ====================================================== */
async function crearArticulo(req, res) {
  const { id, titulo, fechaCreacion, estado, revisores } = req.body;

  // Validación básica en el servidor (defensa en profundidad)
  if (!id || !titulo || !titulo.trim()) {
    return res.status(400).json({ ok: false, error: 'id y titulo son obligatorios.' });
  }

  try {
    const resultado = await pool.query(
      `INSERT INTO articulos (id, titulo, fecha_creacion, estado, revisores)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE
         SET titulo        = EXCLUDED.titulo,
             estado        = EXCLUDED.estado,
             revisores     = EXCLUDED.revisores
       RETURNING
         id,
         titulo,
         fecha_creacion AS "fechaCreacion",
         estado,
         revisores`,
      [
        id,
        titulo.trim(),
        fechaCreacion ? new Date(fechaCreacion) : new Date(),
        estado || 'en_revision',
        revisores || [],
      ]
    );

    res.status(201).json({ ok: true, data: resultado.rows[0] });
  } catch (err) {
    console.error('[articulosController] crearArticulo:', err.message);
    res.status(500).json({ ok: false, error: 'Error al guardar el artículo.' });
  }
}

/* ======================================================
   DELETE /api/articulos/:id
   Elimina un artículo por su ID.
   ====================================================== */
async function eliminarArticulo(req, res) {
  const { id } = req.params;

  try {
    const resultado = await pool.query(
      'DELETE FROM articulos WHERE id = $1 RETURNING id',
      [id]
    );

    if (resultado.rowCount === 0) {
      return res.status(404).json({ ok: false, error: `Artículo ${id} no encontrado.` });
    }

    res.json({ ok: true, data: { id } });
  } catch (err) {
    console.error('[articulosController] eliminarArticulo:', err.message);
    res.status(500).json({ ok: false, error: 'Error al eliminar el artículo.' });
  }
}

/* ======================================================
   PUT /api/articulos/:id
   Actualiza un artículo existente (usado al asignar revisores).
   Body esperado: campos a actualizar
   ====================================================== */
async function actualizarArticulo(req, res) {
  const { id } = req.params;
  const { estado, revisores } = req.body;

  try {
    const resultado = await pool.query(
      `UPDATE articulos
       SET estado    = COALESCE($1, estado),
           revisores = COALESCE($2, revisores)
       WHERE id = $3
       RETURNING
         id,
         titulo,
         fecha_creacion AS "fechaCreacion",
         estado,
         revisores`,
      [estado || null, revisores || null, id]
    );

    if (resultado.rowCount === 0) {
      return res.status(404).json({ ok: false, error: `Artículo ${id} no encontrado.` });
    }

    res.json({ ok: true, data: resultado.rows[0] });
  } catch (err) {
    console.error('[articulosController] actualizarArticulo:', err.message);
    res.status(500).json({ ok: false, error: 'Error al actualizar el artículo.' });
  }
}

module.exports = {
  obtenerArticulos,
  crearArticulo,
  eliminarArticulo,
  actualizarArticulo,
};
/**
 * controllers/revisoresController.js
 * -------------------------------------------------
 * Lógica de negocio del lado del servidor para revisores.
 * -------------------------------------------------
 */

'use strict';

const pool = require('../db/pool');

/* ======================================================
   GET /api/revisores
   Devuelve todos los revisores del pool con su estado.
   ====================================================== */
async function obtenerRevisores(req, res) {
  try {
    const resultado = await pool.query(
      `SELECT id, alias, especialidad, disponible
       FROM revisores
       ORDER BY id`
    );

    res.json({ ok: true, data: resultado.rows });
  } catch (err) {
    console.error('[revisoresController] obtenerRevisores:', err.message);
    res.status(500).json({ ok: false, error: 'Error al obtener los revisores.' });
  }
}

/* ======================================================
   PATCH /api/revisores/:id/disponibilidad
   Actualiza el estado disponible/no disponible de un revisor.
   Body esperado: { disponible: boolean }
   ====================================================== */
async function actualizarDisponibilidad(req, res) {
  const { id } = req.params;
  const { disponible } = req.body;

  if (typeof disponible !== 'boolean') {
    return res.status(400).json({ ok: false, error: '"disponible" debe ser true o false.' });
  }

  try {
    const resultado = await pool.query(
      `UPDATE revisores
       SET disponible = $1
       WHERE id = $2
       RETURNING id, alias, especialidad, disponible`,
      [disponible, id]
    );

    if (resultado.rowCount === 0) {
      return res.status(404).json({ ok: false, error: `Revisor ${id} no encontrado.` });
    }

    res.json({ ok: true, data: resultado.rows[0] });
  } catch (err) {
    console.error('[revisoresController] actualizarDisponibilidad:', err.message);
    res.status(500).json({ ok: false, error: 'Error al actualizar el revisor.' });
  }
}

module.exports = {
  obtenerRevisores,
  actualizarDisponibilidad,
};
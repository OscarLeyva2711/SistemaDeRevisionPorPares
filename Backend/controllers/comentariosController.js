'use strict';

const pool = require('../db/pool');

exports.obtenerComentarios = async (req, res) => {
  try {
    const { id } = req.params;
    const soloVisibles = req.query.visible_autor === 'true';

    let query = 'SELECT * FROM comentarios WHERE articulo_id = $1';
    if (soloVisibles) query += ' AND visible_autor = TRUE';
    query += ' ORDER BY fecha ASC';

    const { rows } = await pool.query(query, [id]);
    res.json({ ok: true, data: rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
};

exports.crearComentario = async (req, res) => {
  try {
    const { id } = req.params;
    const { revisor_id, contenido, fecha } = req.body;

    if (!revisor_id || !contenido) {
      return res.status(400).json({ ok: false, error: 'revisor_id y contenido son obligatorios' });
    }

    const { rows } = await pool.query(
      `INSERT INTO comentarios (articulo_id, revisor_id, contenido, fecha, visible_autor)
       VALUES ($1, $2, $3, $4, FALSE) RETURNING *`,
      [id, revisor_id, contenido, fecha || new Date()]
    );

    res.status(201).json({ ok: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
};

// PATCH /api/articulos/:id/comentarios/:comentarioId/aprobar
exports.aprobarComentario = async (req, res) => {
  try {
    const { comentarioId } = req.params;
    const { visible_autor } = req.body;

    const { rows } = await pool.query(
      'UPDATE comentarios SET visible_autor = $1 WHERE id = $2 RETURNING *',
      [visible_autor, comentarioId]
    );

    if (!rows.length) {
      return res.status(404).json({ ok: false, error: 'Comentario no encontrado' });
    }

    res.json({ ok: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
};

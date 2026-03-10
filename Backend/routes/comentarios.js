'use strict';

const express = require('express');
const router  = express.Router({ mergeParams: true });
const ctrl    = require('../controllers/comentariosController');

// GET  /api/articulos/:id/comentarios
// GET  /api/articulos/:id/comentarios?visible_autor=true  (solo los aprobados)
router.get('/',  ctrl.obtenerComentarios);

// POST /api/articulos/:id/comentarios
router.post('/', ctrl.crearComentario);

// PATCH /api/articulos/:id/comentarios/:comentarioId/aprobar
router.patch('/:comentarioId/aprobar', ctrl.aprobarComentario);

module.exports = router;

/**
 * routes/articulos.js — Rutas de la API para artículos
 * -------------------------------------------------
 * Prefijo montado en server.js: /api/articulos
 *
 * GET    /api/articulos          → listar todos
 * POST   /api/articulos          → crear uno nuevo
 * PUT    /api/articulos/:id      → actualizar (revisores/estado)
 * DELETE /api/articulos/:id      → eliminar
 * -------------------------------------------------
 */

'use strict';

const { Router } = require('express');
const ctrl       = require('../controllers/Articuloscontroller');

const router = Router();

router.get   ('/',    ctrl.obtenerArticulos);
router.post  ('/',    ctrl.crearArticulo);
router.put   ('/:id', ctrl.actualizarArticulo);
router.delete('/:id', ctrl.eliminarArticulo);

module.exports = router;
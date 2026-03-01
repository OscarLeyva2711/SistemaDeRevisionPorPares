/**
 * routes/revisores.js — Rutas de la API para revisores
 * -------------------------------------------------
 * Prefijo montado en server.js: /api/revisores
 *
 * GET   /api/revisores                        → listar todos
 * PATCH /api/revisores/:id/disponibilidad     → cambiar disponibilidad
 * -------------------------------------------------
 */

'use strict';

const { Router } = require('express');
const ctrl       = require('../controllers/Revisorescontroller');

const router = Router();

router.get  ('/',                       ctrl.obtenerRevisores);
router.patch('/:id/disponibilidad',     ctrl.actualizarDisponibilidad);

module.exports = router;
/**
 * server.js — Servidor Express (punto de entrada)
 * -------------------------------------------------
 * Responsabilidades:
 *  · Cargar variables de entorno.
 *  · Configurar middlewares globales (JSON, CORS).
 *  · Montar las rutas de la API.
 *  · Arrancar el servidor HTTP.
 * -------------------------------------------------
 */

'use strict';

require('dotenv').config();
const express = require('express');
const cors    = require('cors');

const rutasArticulos = require('./routes/articulos');
const rutasRevisores = require('./routes/revisores');

const app  = express();
const PORT = process.env.PORT || 3000;

/* ======================================================
   Middlewares globales
   ====================================================== */

// Parsear cuerpos JSON en todas las peticiones
app.use(express.json());

// CORS: permitir peticiones desde el frontend en desarrollo
// En producción, reemplazar origin por el dominio real
app.use(cors({
  origin: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
}));

/* ======================================================
   Rutas de la API
   ====================================================== */
app.use('/api/articulos', rutasArticulos);
app.use('/api/revisores', rutasRevisores);

/* ======================================================
   Ruta de salud — útil para verificar que el servidor corre
   GET /api/health → { ok: true, mensaje: "...", timestamp: "..." }
   ====================================================== */
app.get('/api/health', (req, res) => {
  res.json({
    ok:        true,
    mensaje:   'PeerReview API funcionando correctamente',
    timestamp: new Date().toISOString(),
  });
});

/* ======================================================
   Manejador de rutas no encontradas (404)
   ====================================================== */
app.use((req, res) => {
  res.status(404).json({ ok: false, error: `Ruta no encontrada: ${req.method} ${req.path}` });
});

/* ======================================================
   Manejador global de errores
   ====================================================== */
app.use((err, req, res, next) => {
  console.error('[Server] Error no manejado:', err);
  res.status(500).json({ ok: false, error: 'Error interno del servidor.' });
});

/* ======================================================
   Arranque
   ====================================================== */
app.listen(PORT, () => {
  console.log(`🚀 PeerReview API corriendo en http://localhost:${PORT}`);
  console.log(`   Health check → http://localhost:${PORT}/api/health`);
});
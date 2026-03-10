'use strict';

require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const path    = require('path');

const rutasArticulos  = require('./routes/articulos');
const rutasRevisores  = require('./routes/revisores');
const rutasPDFs       = require('./routes/pdfs');
const rutasComentarios = require('./routes/comentarios');

const app  = express();
const PORT = process.env.PORT || 3000;

/* ── Middlewares ── */
app.use(express.json());
app.use(cors({ origin: true, methods: ['GET','POST','PUT','PATCH','DELETE','HEAD'] }));

// Servir PDFs estáticos también (para acceso directo)
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

/* ── Rutas ── */
app.use('/api/articulos',                   rutasArticulos);
app.use('/api/articulos/:id/pdf',           rutasPDFs);
app.use('/api/articulos/:id/comentarios',   rutasComentarios);
app.use('/api/revisores',                   rutasRevisores);

/* ── Health ── */
app.get('/api/health', (req, res) => {
  res.json({ ok:true, mensaje:'PeerReview API v2 funcionando', timestamp: new Date().toISOString() });
});

/* ── 404 ── */
app.use((req, res) => {
  res.status(404).json({ ok:false, error:`Ruta no encontrada: ${req.method} ${req.path}` });
});

/* ── Error global ── */
app.use((err, req, res, next) => {
  console.error('[Server] Error:', err.message);
  res.status(500).json({ ok:false, error: err.message || 'Error interno del servidor' });
});

/* ── Arranque ── */
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 PeerReview API v2 corriendo en http://0.0.0.0:${PORT}`);
  console.log(`   Health → http://localhost:${PORT}/api/health`);
});

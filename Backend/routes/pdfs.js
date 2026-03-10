'use strict';

const express  = require('express');
const router   = express.Router({ mergeParams: true });
const ctrl     = require('../controllers/pdfsController');
const multer   = require('multer');
const path     = require('path');
const fs       = require('fs');

// Directorio de uploads
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename:    (req, file, cb) => cb(null, `${req.params.id}.pdf`),
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') cb(null, true);
    else cb(new Error('Solo se aceptan archivos PDF'));
  },
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB
});

// POST /api/articulos/:id/pdf
router.post('/', upload.single('pdf'), ctrl.subirPDF);

// GET  /api/articulos/:id/pdf
router.get('/',  ctrl.obtenerPDF);

// HEAD /api/articulos/:id/pdf — verificar existencia
router.head('/', ctrl.existePDF);

module.exports = router;

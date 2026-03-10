'use strict';

const path = require('path');
const fs   = require('fs');
const pool = require('../db/pool');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');

exports.subirPDF = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ ok:false, error:'No se recibió ningún archivo' });

    const { id } = req.params;
    const pdfPath = req.file.filename;

    await pool.query(
      'UPDATE articulos SET pdf_path = $1 WHERE id = $2',
      [pdfPath, id]
    );

    res.json({ ok:true, data:{ articulo_id:id, pdf_path:pdfPath } });
  } catch (err) {
    console.error('[PDF] Error subiendo:', err);
    res.status(500).json({ ok:false, error:err.message });
  }
};

exports.obtenerPDF = async (req, res) => {
  try {
    const { id } = req.params;
    const filePath = path.join(UPLOAD_DIR, `${id}.pdf`);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ ok:false, error:'PDF no encontrado' });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${id}.pdf"`);
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    res.status(500).json({ ok:false, error:err.message });
  }
};

exports.existePDF = (req, res) => {
  const { id } = req.params;
  const filePath = path.join(UPLOAD_DIR, `${id}.pdf`);
  if (fs.existsSync(filePath)) res.status(200).end();
  else res.status(404).end();
};

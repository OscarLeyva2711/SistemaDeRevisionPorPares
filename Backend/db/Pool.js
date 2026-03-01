/**
 * db/pool.js — Conexión a PostgreSQL
 * -------------------------------------------------
 * Crea y exporta un pool de conexiones reutilizable.
 * El pool gestiona automáticamente conexiones concurrentes.
 *
 * Lee las credenciales desde variables de entorno (.env).
 * Nunca hardcodear credenciales aquí.
 * -------------------------------------------------
 */

'use strict';

const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host:     process.env.DB_HOST,
  port:     parseInt(process.env.DB_PORT, 10),
  database: process.env.DB_NAME,
  user:     process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

// Verificar la conexión al arrancar
pool.connect((err, client, release) => {
  if (err) {
    console.error('❌ Error al conectar con PostgreSQL:', err.message);
    process.exit(1); // detener si no hay BD
  }
  release();
  console.log('✅ Conectado a PostgreSQL →', process.env.DB_NAME);
});

module.exports = pool;
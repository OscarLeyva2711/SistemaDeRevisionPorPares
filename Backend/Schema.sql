-- ============================================================
-- schema.sql — Estructura de la base de datos PeerReview
-- Ejecutar una sola vez:
--   psql -U peerreview_user -d peerreview_db -f schema.sql
-- ============================================================

-- ── Tabla de artículos ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS articulos (
  id              VARCHAR(30)  PRIMARY KEY,         -- ej. ART-1718000000000
  titulo          TEXT         NOT NULL,
  fecha_creacion  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  estado          VARCHAR(20)  NOT NULL DEFAULT 'en_revision',
  revisores       TEXT[]       NOT NULL DEFAULT '{}'  -- array de IDs: {R01, R04}
);

-- ── Tabla de revisores ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS revisores (
  id              VARCHAR(10)  PRIMARY KEY,          -- ej. R01
  alias           VARCHAR(60)  NOT NULL,
  especialidad    VARCHAR(80)  NOT NULL,
  disponible      BOOLEAN      NOT NULL DEFAULT TRUE
);

-- ── Datos iniciales del pool de revisores ───────────────────
-- INSERT ... ON CONFLICT DO NOTHING para que sea idempotente
INSERT INTO revisores (id, alias, especialidad, disponible) VALUES
  ('R01', 'Revisor Anónimo A', 'Ciencias de la Computación', TRUE),
  ('R02', 'Revisor Anónimo B', 'Matemáticas Aplicadas',      TRUE),
  ('R03', 'Revisor Anónimo C', 'Inteligencia Artificial',    FALSE),
  ('R04', 'Revisor Anónimo D', 'Ingeniería de Software',     TRUE),
  ('R05', 'Revisor Anónimo E', 'Estadística y Datos',        FALSE),
  ('R06', 'Revisor Anónimo F', 'Redes y Comunicaciones',     TRUE)
ON CONFLICT (id) DO NOTHING;
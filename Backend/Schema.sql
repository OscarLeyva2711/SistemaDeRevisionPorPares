-- schema.sql v3
-- psql -U peerreview_user -d peerreview_db -f schema.sql

CREATE TABLE IF NOT EXISTS articulos (
  id              VARCHAR(30)  PRIMARY KEY,
  titulo          TEXT         NOT NULL,
  fecha_creacion  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  estado          VARCHAR(20)  NOT NULL DEFAULT 'sin_asignar',
  revisores       TEXT[]       NOT NULL DEFAULT '{}',
  pdf_path        TEXT
);

CREATE TABLE IF NOT EXISTS revisores (
  id              VARCHAR(10)  PRIMARY KEY,
  alias           VARCHAR(60)  NOT NULL,
  especialidad    VARCHAR(80)  NOT NULL,
  disponible      BOOLEAN      NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS comentarios (
  id              SERIAL       PRIMARY KEY,
  articulo_id     VARCHAR(30)  NOT NULL REFERENCES articulos(id) ON DELETE CASCADE,
  revisor_id      VARCHAR(10)  NOT NULL,
  contenido       TEXT         NOT NULL,
  fecha           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  visible_autor   BOOLEAN      NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_comentarios_articulo ON comentarios(articulo_id);

-- Migración: añadir columna si ya existe la tabla sin ella
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name='comentarios' AND column_name='visible_autor'
  ) THEN
    ALTER TABLE comentarios ADD COLUMN visible_autor BOOLEAN NOT NULL DEFAULT FALSE;
  END IF;
END $$;

INSERT INTO revisores (id, alias, especialidad, disponible) VALUES
  ('R01', 'Revisor Anónimo A', 'Ciencias de la Computación', TRUE),
  ('R02', 'Revisor Anónimo B', 'Matemáticas Aplicadas',      TRUE),
  ('R03', 'Revisor Anónimo C', 'Inteligencia Artificial',    FALSE),
  ('R04', 'Revisor Anónimo D', 'Ingeniería de Software',     TRUE),
  ('R05', 'Revisor Anónimo E', 'Estadística y Datos',        FALSE),
  ('R06', 'Revisor Anónimo F', 'Redes y Comunicaciones',     TRUE)
ON CONFLICT (id) DO NOTHING;

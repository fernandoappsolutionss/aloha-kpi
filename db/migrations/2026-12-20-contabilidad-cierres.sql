BEGIN;
-- Cierre de cada mes por empresa: la foto de los informes el día que se cerró, quién y cuándo.
CREATE TABLE IF NOT EXISTS contabilidad_cierres (
  empresa TEXT NOT NULL,
  mes TEXT NOT NULL CHECK (mes ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  datos JSONB NOT NULL,
  usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
  cerrado TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa, mes)
);
COMMIT;

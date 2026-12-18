BEGIN;
-- Novedades de cada quincena tal como las manda la administradora: una fila por quincena.
-- Guarda datos personales del personal (cédula, salario, cuenta de banco): solo los leen el Master y la administradora.
CREATE TABLE IF NOT EXISTS contabilidad_planilla (
  anio INT NOT NULL,
  mes INT NOT NULL CHECK (mes BETWEEN 1 AND 12),
  quincena INT NOT NULL CHECK (quincena IN (1, 2)),
  archivo TEXT NOT NULL,
  datos JSONB NOT NULL,
  usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
  subido TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (anio, mes, quincena)
);
COMMIT;

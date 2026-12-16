BEGIN;
-- Quién aprobó qué renglón del banco para registrarlo en Zoho, y cuándo.
-- Zoho anota todo a nombre de la misma conexión; esta tabla es la que distingue a la persona.
CREATE TABLE IF NOT EXISTS contabilidad_aprobaciones (
  id BIGSERIAL PRIMARY KEY,
  creado TIMESTAMPTZ NOT NULL DEFAULT now(),
  usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
  cuenta_id INT NOT NULL REFERENCES caja_cuentas(id),
  renglon_id TEXT NOT NULL,
  fecha DATE NOT NULL,
  monto NUMERIC(14,2) NOT NULL,
  detalle TEXT NOT NULL DEFAULT '',
  registro TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS contabilidad_aprobaciones_creado ON contabilidad_aprobaciones (creado DESC);
COMMIT;

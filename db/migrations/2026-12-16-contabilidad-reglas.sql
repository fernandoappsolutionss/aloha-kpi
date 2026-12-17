BEGIN;
-- Lo que la administradora indicó para un tipo de renglón del banco («esto es tal gasto»).
-- La próxima vez que el banco traiga un renglón igual, KPI ya lo propone solo.
CREATE TABLE IF NOT EXISTS contabilidad_reglas (
  id BIGSERIAL PRIMARY KEY,
  empresa TEXT NOT NULL CHECK (empresa IN ('altavia','ff')),
  patron TEXT NOT NULL CHECK (patron <> ''),
  cuenta_zoho_id TEXT NOT NULL,
  cuenta_zoho TEXT NOT NULL,
  usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
  actualizado TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (empresa, patron)
);
COMMIT;

BEGIN;
-- Lo que la IA sugirió para un tipo de renglón del banco y ninguna persona ha confirmado todavía.
-- Va aparte de contabilidad_reglas a propósito: una sugerencia nunca pisa lo que indicó una persona.
CREATE TABLE IF NOT EXISTS contabilidad_sugerencias_ia (
  empresa TEXT NOT NULL CHECK (empresa IN ('altavia','ff')),
  patron TEXT NOT NULL CHECK (patron <> ''),
  cuenta_zoho_id TEXT NOT NULL,
  cuenta_zoho TEXT NOT NULL,
  modelo TEXT NOT NULL,
  creado TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa, patron)
);
COMMIT;

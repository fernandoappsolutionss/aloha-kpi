BEGIN;
-- Hasta qué movimiento de cada cuenta de caja KPI ya envió el extracto a Zoho Books.
-- Lo cargado después de esa marca es lo que falta enviar: así una sola subida sirve a caja y a Zoho.
CREATE TABLE IF NOT EXISTS contabilidad_extracto_zoho (
  cuenta_id INT PRIMARY KEY REFERENCES caja_cuentas(id),
  ultimo_movimiento_id INT NOT NULL,
  actualizado TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMIT;

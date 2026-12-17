// Lo que KPI aprende de las indicaciones de la administradora (tabla contabilidad_reglas):
// «un renglón del banco con este texto es tal gasto».
import { sql } from '../db'

export function reglasGasto() {
  return sql`SELECT empresa, patron, cuenta_zoho_id AS "cuentaId", cuenta_zoho AS cuenta FROM contabilidad_reglas`
}

// La indicación más reciente reemplaza a la anterior para el mismo texto.
export function guardarRegla({ empresa, patron, cuentaId, cuenta, usuarioId }) {
  return sql`
    INSERT INTO contabilidad_reglas (empresa, patron, cuenta_zoho_id, cuenta_zoho, usuario_id)
    VALUES (${empresa}, ${patron}, ${cuentaId}, ${cuenta}, ${usuarioId})
    ON CONFLICT (empresa, patron) DO UPDATE SET
      cuenta_zoho_id = EXCLUDED.cuenta_zoho_id, cuenta_zoho = EXCLUDED.cuenta_zoho, usuario_id = EXCLUDED.usuario_id, actualizado = now()`
}

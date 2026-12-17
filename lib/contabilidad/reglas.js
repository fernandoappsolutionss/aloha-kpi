// Lo que KPI aprende de las indicaciones de la administradora (tabla contabilidad_reglas):
// «un renglón del banco con este texto es tal gasto».
import { sql } from '../db'
import { MODELO, preguntarIA, sugerencias } from './ia.mjs'

export function reglasGasto() {
  // Una sugerencia de la IA solo cuenta mientras ninguna persona haya indicado algo para ese mismo texto.
  return sql`
    SELECT empresa, patron, cuenta_zoho_id AS "cuentaId", cuenta_zoho AS cuenta, 'persona' AS origen FROM contabilidad_reglas
    UNION ALL
    SELECT s.empresa, s.patron, s.cuenta_zoho_id, s.cuenta_zoho, 'ia' FROM contabilidad_sugerencias_ia s
    WHERE NOT EXISTS (SELECT 1 FROM contabilidad_reglas r WHERE r.empresa = s.empresa AND r.patron = s.patron)`
}

// Cada mañana: lo que la revisión no supo proponer se le pregunta a la IA y queda como sugerencia por aprobar.
export async function sugerirConIA(revision, token) {
  const nuevas = await sugerencias(revision, await reglasGasto(), (texto) => preguntarIA(texto, token))
  await Promise.all(nuevas.map((s) => sql`
    INSERT INTO contabilidad_sugerencias_ia (empresa, patron, cuenta_zoho_id, cuenta_zoho, modelo)
    VALUES (${s.empresa}, ${s.patron}, ${s.cuentaId}, ${s.cuenta}, ${MODELO}) ON CONFLICT (empresa, patron) DO NOTHING`))
  return nuevas.length
}

// La indicación más reciente reemplaza a la anterior para el mismo texto.
export function guardarRegla({ empresa, patron, cuentaId, cuenta, usuarioId }) {
  return sql`
    INSERT INTO contabilidad_reglas (empresa, patron, cuenta_zoho_id, cuenta_zoho, usuario_id)
    VALUES (${empresa}, ${patron}, ${cuentaId}, ${cuenta}, ${usuarioId})
    ON CONFLICT (empresa, patron) DO UPDATE SET
      cuenta_zoho_id = EXCLUDED.cuenta_zoho_id, cuenta_zoho = EXCLUDED.cuenta_zoho, usuario_id = EXCLUDED.usuario_id, actualizado = now()`
}

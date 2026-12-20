// Hasta qué movimiento de cada cuenta de caja KPI ya envió el extracto a Zoho Books (tabla contabilidad_extracto_zoho).
import { sql } from '../db'
import { zohoRefreshToken } from '../zoho-conexion'
import { enviarPendientes } from './extracto-zoho.mjs'

const repo = {
  async marca(cuentaId) {
    const [f] = await sql`
      SELECT (SELECT COALESCE(max(id), 0) FROM caja_movimientos WHERE cuenta_id = ${cuentaId}) AS tope,
             (SELECT ultimo_movimiento_id FROM contabilidad_extracto_zoho WHERE cuenta_id = ${cuentaId}) AS enviado_hasta`
    return { tope: Number(f.tope), enviadoHasta: f.enviado_hasta === null ? null : Number(f.enviado_hasta) }
  },
  // Con marca manda el id (lo cargado después del último envío); sin ella, la fecha. El otro llega en null y no filtra.
  pendientes: (cuentaId, { tope, desdeId, desdeFecha }) => sql`
    SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, monto::float8 AS monto, memo, fitid FROM caja_movimientos
    WHERE cuenta_id = ${cuentaId} AND id <= ${tope} AND (id > ${desdeId}::int OR fecha > ${desdeFecha}::date)
    ORDER BY fecha, id`,
  guardarMarca: (cuentaId, tope) => sql`
    INSERT INTO contabilidad_extracto_zoho (cuenta_id, ultimo_movimiento_id) VALUES (${cuentaId}, ${tope})
    ON CONFLICT (cuenta_id) DO UPDATE SET ultimo_movimiento_id = EXCLUDED.ultimo_movimiento_id, actualizado = now()`,
}

export const enviarExtractoAZoho = async (cuenta) => enviarPendientes(cuenta, await zohoRefreshToken(), repo)

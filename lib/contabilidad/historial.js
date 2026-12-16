// Historial de aprobaciones de Contabilidad diaria (tabla contabilidad_aprobaciones).
import { sql } from '../db'

export function guardarAprobacion({ usuarioId, cuentaId, linea, registro }) {
  return sql`
    INSERT INTO contabilidad_aprobaciones (usuario_id, cuenta_id, renglon_id, fecha, monto, detalle, registro)
    VALUES (${usuarioId}, ${cuentaId}, ${String(linea.id)}, ${linea.fecha}, ${linea.monto}, ${linea.detalle || ''}, ${registro})`
}

// Día y hora en Panamá: es como lo lee quien supervisa.
export function aprobacionesDesde(desde) {
  return sql`
    SELECT a.id::text AS id, to_char(a.creado AT TIME ZONE 'America/Panama', 'YYYY-MM-DD') AS dia,
           to_char(a.creado AT TIME ZONE 'America/Panama', 'HH24:MI') AS hora,
           COALESCE(u.nombre, 'Usuario eliminado') AS quien, c.empresa, c.nombre AS cuenta,
           to_char(a.fecha, 'YYYY-MM-DD') AS fecha, a.monto::float8 AS monto, a.detalle, a.registro
    FROM contabilidad_aprobaciones a
    JOIN caja_cuentas c ON c.id = a.cuenta_id
    LEFT JOIN usuarios u ON u.id = a.usuario_id
    WHERE a.creado >= (${desde}::timestamp AT TIME ZONE 'America/Panama')
    ORDER BY a.creado DESC`
}

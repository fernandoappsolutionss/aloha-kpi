// Novedades de cada quincena guardadas en KPI (tabla contabilidad_planilla). Llevan datos personales:
// solo las leen el Master y la administradora, y la pantalla no muestra cédula ni cuenta de banco.
import { sql } from '../db'

// Subir otra vez la misma quincena la reemplaza: es la forma de corregirla.
export function guardarNovedades({ anio, mes, quincena, ...datos }, archivo, usuarioId) {
  return sql`
    INSERT INTO contabilidad_planilla (anio, mes, quincena, archivo, datos, usuario_id)
    VALUES (${anio}, ${mes}, ${quincena}, ${archivo}, ${JSON.stringify(datos)}::jsonb, ${usuarioId})
    ON CONFLICT (anio, mes, quincena) DO UPDATE SET archivo = EXCLUDED.archivo, datos = EXCLUDED.datos, usuario_id = EXCLUDED.usuario_id, subido = now()`
}

export function quincenas() {
  return sql`
    SELECT p.anio, p.mes, p.quincena, COALESCE(u.nombre, 'Usuario eliminado') AS quien,
           to_char(p.subido AT TIME ZONE 'America/Panama', 'YYYY-MM-DD') AS subido
    FROM contabilidad_planilla p LEFT JOIN usuarios u ON u.id = p.usuario_id
    ORDER BY p.anio DESC, p.mes DESC, p.quincena DESC LIMIT 24`
}

export async function novedadesDe(anio, mes, quincena) {
  const [fila] = await sql`SELECT datos FROM contabilidad_planilla WHERE anio = ${anio} AND mes = ${mes} AND quincena = ${quincena}`
  return fila?.datos || null
}

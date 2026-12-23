// Novedades de cada quincena guardadas en KPI (tabla contabilidad_planilla). Llevan datos personales:
// solo las leen el Master y la administradora, y la pantalla no muestra cédula ni cuenta de banco.
import { sql } from '../db'
import { conHistoria } from './planilla.mjs'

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

// Las novedades de una quincena, con lo que KPI ya sabe por las siete anteriores (vacaciones avisadas, base del décimo).
export async function novedadesDe(anio, mes, quincena) {
  const [actual, ...anteriores] = await sql`
    SELECT anio, mes, quincena, datos FROM contabilidad_planilla
    WHERE (anio, mes, quincena) <= (${anio}::int, ${mes}::int, ${quincena}::int)
    ORDER BY anio DESC, mes DESC, quincena DESC LIMIT 8`
  if (!actual || Number(actual.anio) !== anio || Number(actual.mes) !== mes || Number(actual.quincena) !== quincena) return null
  return conHistoria(actual.datos, { anio, mes, quincena }, anteriores)
}

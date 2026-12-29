// Composición server-only del paquete anual: informes del año según Zoho, lo guardado en los cierres mensuales
// y lo facturado por centro. Solo lee. Quien llama responde por la autorización.
import { hoyPanama } from '../caja/semanas.mjs'
import { zohoRefreshToken } from '../zoho-conexion'
import { ORGS_ZOHO, zohoToken, listarFacturas } from '../zoho-cobranza.mjs'
import { sql } from '../db'
import { ORGS_EMPRESA, informeZoho } from './zoho.mjs'
import { filas } from './cierre.mjs'
import { mensaje } from './cierre'
import { rangoAnual, mesesHasta, resumenCierres, ingresosPorCentro } from './anual.mjs'

export async function paqueteAnual(anio) {
  try {
    const hoy = hoyPanama()
    if (anio > hoy.slice(0, 4)) return { error: 'Año inválido' }
    const { desde, hasta, parcial } = rangoAnual(anio, hoy)
    const refresh = await zohoRefreshToken()
    await zohoToken(refresh) // se renueva una vez, antes de abrir las colas por organización
    const cierres = await sql`
      SELECT c.empresa, c.mes, c.datos, COALESCE(u.nombre, 'Usuario eliminado') AS quien, to_char(c.cerrado AT TIME ZONE 'America/Panama', 'YYYY-MM-DD') AS dia
      FROM contabilidad_cierres c LEFT JOIN usuarios u ON u.id = c.usuario_id WHERE left(c.mes, 4) = ${anio}`
    const empresas = Object.fromEntries(await Promise.all(Object.entries(ORGS_EMPRESA).map(async ([empresa, orgId]) => {
      try {
        const [resultados, balance] = await Promise.all([
          informeZoho(orgId, 'profitandloss', { from_date: desde, to_date: hasta }, refresh),
          informeZoho(orgId, 'balancesheet', { to_date: hasta }, refresh),
        ])
        return [empresa, { resultados: filas(resultados), balance: filas(balance), ...resumenCierres(anio, cierres.filter((c) => c.empresa === empresa), hoy) }]
      } catch (e) { return [empresa, { error: mensaje(e) }] }
    })))
    return { anio, desde, hasta, parcial, empresas }
  } catch (e) { return { error: mensaje(e) } }
}

// Las facturas se piden de mes en mes: un año entero de dos centros puede pasar del tope de páginas de una sola lista.
export async function ingresosAnuales(empresa, anio) {
  try {
    const hoy = hoyPanama()
    if (anio > hoy.slice(0, 4)) return { error: 'Año inválido' }
    const { desde, hasta, parcial } = rangoAnual(anio, hoy)
    const org = ORGS_ZOHO.find((o) => o.orgId === ORGS_EMPRESA[empresa])
    const refresh = await zohoRefreshToken()
    const facturas = []
    for (const m of mesesHasta(anio, hasta)) facturas.push(...await listarFacturas(org.orgId, { date_start: m.desde, date_end: m.hasta }, refresh))
    // Una factura que Zoho devuelva en dos meses (si ignorara el filtro de fecha) no se cuenta dos veces.
    const unicas = [...new Map(facturas.map((f) => [String(f.invoice_id), f])).values()]
    return { anio, desde, hasta, parcial, ...ingresosPorCentro(org, unicas, desde, hasta) }
  } catch (e) {
    console.error('[contabilidad] ingresos por centro', e?.message)
    return { error: mensaje(e) }
  }
}

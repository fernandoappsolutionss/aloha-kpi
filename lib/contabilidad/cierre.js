// Composición server-only del cierre mensual: conciliación bancaria del mes, estado de resultados, balance y
// depreciación. `cierreMensual` solo lee; `asentarDepreciacion` escribe UN asiento en Zoho y `cerrarMes` guarda
// la foto del mes en KPI. Quien llama responde por la autorización.
import { listarCuentas, movimientosDesde } from '../caja/repo'
import { hoyPanama, sumarDias } from '../caja/semanas.mjs'
import { zohoRefreshToken } from '../zoho-conexion'
import { zohoToken, consultarZoho } from '../zoho-cobranza.mjs'
import { sql } from '../db'
import { cruzar } from './cruce.mjs'
import { MARGEN, cuentaZoho, ORGS_EMPRESA, movimientosZoho, informeZoho, asientosZoho, faltaPermiso } from './zoho.mjs'
import { MES, rangoMes, mesAnterior, filas, saldoCuenta, saldoBancoAl, conciliacion, depreciacion, copiaAsiento, pendientes, foto, cambioDesdeCierre } from './cierre.mjs'
import { tipoZoho } from './revision'

export const mensaje = (e) => faltaPermiso(e)
  ? 'Zoho todavía no dio permiso para leer los informes. Fernando Pérez debe entrar a Conexión Zoho y volver a conectar.'
  : e?.message || 'Error inesperado'

export async function cierreMensual(mes) {
  try {
    const hoy = hoyPanama()
    if (!MES.test(String(mes)) || mes > hoy.slice(0, 7)) return { error: 'Mes inválido' }
    const { desde, hasta: finDeMes } = rangoMes(mes)
    const hasta = finDeMes < hoy ? finDeMes : hoy // el mes en curso se corta hoy
    const previo = rangoMes(mesAnterior(mes))
    const [desdeCarga, hastaCarga] = [sumarDias(desde, -MARGEN), sumarDias(hasta, MARGEN)]
    const refresh = await zohoRefreshToken()
    await zohoToken(refresh) // se renueva una vez, antes de abrir las colas por organización
    const cuentas = (await listarCuentas()).map((c) => ({ ...c, zoho: cuentaZoho(c) })).filter((c) => c.zoho)
    // El saldo del banco se camina desde su última fecha conocida: hay que cargar desde la más antigua.
    const cerrados = new Map((await sql`
      SELECT c.empresa, c.datos, COALESCE(u.nombre, 'Usuario eliminado') AS quien, to_char(c.cerrado AT TIME ZONE 'America/Panama', 'YYYY-MM-DD') AS dia
      FROM contabilidad_cierres c LEFT JOIN usuarios u ON u.id = c.usuario_id WHERE c.mes = ${mes}`).map((c) => [c.empresa, c]))
    const movs = await movimientosDesde([desdeCarga, ...cuentas.map((c) => c.base_fecha).filter(Boolean)].sort()[0])

    const empresas = Object.fromEntries(await Promise.all(Object.entries(ORGS_EMPRESA).map(async ([empresa, orgId]) => {
      try {
        const [resultados, balance, asientos, antes] = await Promise.all([
          informeZoho(orgId, 'profitandloss', { from_date: desde, to_date: hasta }, refresh),
          informeZoho(orgId, 'balancesheet', { to_date: hasta }, refresh),
          asientosZoho(orgId, desde, hasta, refresh),
          asientosZoho(orgId, previo.desde, previo.hasta, refresh),
        ])
        const bancos = []
        for (const c of cuentas.filter((x) => x.empresa === empresa)) {
          const delBanco = movs.filter((m) => m.cuenta_id === c.id)
          const r = cruzar(delBanco.filter((m) => m.fecha >= desdeCarga && m.fecha <= hastaCarga),
            await movimientosZoho(c.zoho, desdeCarga, hastaCarga, refresh), { desde, holgura: 7 })
          const delMes = (l) => l.filter((x) => x.fecha <= hasta)
          const [bancoSinZoho, zohoSinBanco] = [delMes(r.bancoSinZoho), delMes(r.zohoSinBanco)]
          bancos.push({
            id: c.id, nombre: c.nombre, extractoHasta: c.ultimo_movimiento,
            ...conciliacion({ saldoBanco: saldoBancoAl(c, delBanco, hasta), saldoLibros: saldoCuenta(balance, c.zoho.accountId), bancoSinZoho, zohoSinBanco }),
            partidas: [
              ...bancoSinZoho.map((l) => ({ clave: `b${l.id}`, lado: 'banco', fecha: l.fecha, monto: l.monto, detalle: l.memo })),
              ...zohoSinBanco.map((z) => ({ clave: `z${z.id}`, lado: 'zoho', fecha: z.fecha, monto: z.monto, detalle: [tipoZoho(z.tipo), z.nombre, z.referencia].filter(Boolean).join(' · ') })),
            ].sort((a, b) => a.fecha.localeCompare(b.fecha)),
          })
        }
        const e = { bancos, resultados: filas(resultados), balance: filas(balance), depreciacion: depreciacion(asientos, antes) }
        const c = cerrados.get(empresa)
        return [empresa, { ...e, pendientes: pendientes(e, hasta), cierre: c ? { quien: c.quien, dia: c.dia, pendientes: c.datos.pendientes || [], cambio: cambioDesdeCierre(e, c.datos) } : null }]
      } catch (e) { return [empresa, { error: mensaje(e) }] }
    })))
    return { mes, desde, hasta, parcial: hasta !== finDeMes, empresas }
  } catch (e) { return { error: mensaje(e) } }
}

// Registra en Zoho la depreciación que el mes anterior se hizo y este no: copia ese asiento con fecha del último
// día del mes. Se vuelve a leer Zoho en este momento: si alguien ya lo registró, no lo duplica.
export async function asentarDepreciacion(empresa, mes, asientoId) {
  try {
    const orgId = ORGS_EMPRESA[empresa]
    const { desde, hasta } = rangoMes(mes)
    if (hasta > hoyPanama()) return { error: 'El mes no ha terminado: la depreciación se registra al cierre.' }
    const previo = rangoMes(mesAnterior(mes))
    const refresh = await zohoRefreshToken()
    const [delMes, antes] = [await asientosZoho(orgId, desde, hasta, refresh), await asientosZoho(orgId, previo.desde, previo.hasta, refresh)]
    if (!depreciacion(delMes, antes).faltan.some((a) => a.id === asientoId)) return { error: 'Ese asiento ya está registrado este mes o cambió en Zoho. Vuelve a cargar el cierre.' }
    const { journal } = await consultarZoho(orgId, `journals/${encodeURIComponent(asientoId)}`, {}, refresh)
    await consultarZoho(orgId, 'journals', {}, refresh, copiaAsiento(journal, hasta))
    return { ok: true }
  } catch (e) {
    console.error('[contabilidad] depreciación sin registrar', e?.message, e?.detalle || '')
    return { error: faltaPermiso(e) ? 'Zoho todavía no dio permiso para registrar asientos. Fernando Pérez debe entrar a Conexión Zoho y volver a conectar.'
      : e?.detalle ? `Zoho no lo aceptó: ${e.detalle}` : 'No se pudo registrar la depreciación. Intenta de nuevo.' }
  }
}

// Deja el mes cerrado en KPI: guarda la foto de los informes y de lo pendiente, con quién y cuándo.
// Cerrar otra vez reemplaza la foto: es la forma de corregir un cierre.
export async function cerrarMes(empresa, mes, usuarioId) {
  const r = await cierreMensual(mes)
  if (r.error) return r
  if (r.parcial) return { error: 'El mes no ha terminado: todavía no se puede cerrar.' }
  const e = r.empresas[empresa]
  if (!e || e.error) return { error: e?.error || 'Solicitud inválida' }
  await sql`
    INSERT INTO contabilidad_cierres (empresa, mes, datos, usuario_id) VALUES (${empresa}, ${mes}, ${JSON.stringify(foto(e, r.hasta))}::jsonb, ${usuarioId})
    ON CONFLICT (empresa, mes) DO UPDATE SET datos = EXCLUDED.datos, usuario_id = EXCLUDED.usuario_id, cerrado = now()`
  return { ok: true }
}

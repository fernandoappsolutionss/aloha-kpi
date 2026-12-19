// Composición server-only del cierre mensual: conciliación bancaria del mes, estado de
// resultados, balance y control de la depreciación. Solo lectura. Quien llama responde por la autorización.
import { listarCuentas, movimientosDesde } from '../caja/repo'
import { hoyPanama, sumarDias } from '../caja/semanas.mjs'
import { zohoRefreshToken } from '../zoho-conexion'
import { zohoToken } from '../zoho-cobranza.mjs'
import { cruzar } from './cruce.mjs'
import { MARGEN, cuentaZoho, ORGS_EMPRESA, movimientosZoho, informeZoho, asientosZoho, faltaPermiso } from './zoho.mjs'
import { MES, rangoMes, mesAnterior, filas, saldoCuenta, saldoBancoAl, conciliacion, depreciacion } from './cierre.mjs'
import { tipoZoho } from './revision'

const mensaje = (e) => faltaPermiso(e)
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
        return [empresa, { bancos, resultados: filas(resultados), balance: filas(balance), depreciacion: depreciacion(asientos, antes) }]
      } catch (e) { return [empresa, { error: mensaje(e) }] }
    })))
    return { mes, desde, hasta, parcial: hasta !== finDeMes, empresas }
  } catch (e) { return { error: mensaje(e) } }
}

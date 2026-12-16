'use server'
import { requireCurrentMaster } from '../../lib/auth'
import { listarCuentas, movimientosDesde } from '../../lib/caja/repo'
import { soloDigitos } from '../../lib/caja/extracto.mjs'
import { hoyPanama, sumarDias, diasEntre } from '../../lib/caja/semanas.mjs'
import { zohoRefreshToken } from '../../lib/zoho-conexion'
import { zohoToken } from '../../lib/zoho-cobranza.mjs'
import { cruzar, motivo } from '../../lib/contabilidad/cruce.mjs'
import { CUENTAS_ZOHO, ORGS_EMPRESA, movimientosZoho, sinRegistrar, facturasVencidas, faltaPermiso } from '../../lib/contabilidad/zoho.mjs'
import { proponer, registrar, firma } from '../../lib/contabilidad/registro.mjs'

const DIAS = 21 // lo que se revisa
const MARGEN = 7 // días extra que se cargan para que el borde del rango tenga con qué calzar
const TIPOS = { customer_payment: 'Pago de cliente', vendor_payment: 'Pago a proveedor', expense: 'Gasto', journal: 'Asiento manual', transfer_fund: 'Traspaso', deposit: 'Depósito' }
const r2 = (n) => Math.round(n * 100) / 100
const mensaje = (e) => faltaPermiso(e)
  ? 'Zoho todavía no dio permiso para leer banca y compras. Entra a Conexión Zoho y vuelve a conectar.'
  : e?.message || 'Error inesperado'
const cuentaZoho = (c) => CUENTAS_ZOHO[soloDigitos(c.numero).slice(-4)]
const etiqueta = (z) => [TIPOS[z.tipo] || z.tipo, z.nombre, z.fecha.slice(8) + '/' + z.fecha.slice(5, 7)].filter(Boolean).join(' · ')

// Lo que la persona lee antes de aprobar: tiene que decir exactamente qué se va a escribir en Zoho.
function textoPropuesta(p) {
  if (p?.accion === 'gasto') return `Registrar como gasto en «${p.cuenta}», igual que las ${p.veces} veces anteriores`
  if (p?.accion !== 'calzar') return ''
  if (p.con.length === 1) return `Calzar con: ${etiqueta(p.con[0])}`
  return `Calzar con ${p.con.length} registros que suman lo mismo: ${p.con.map(etiqueta).join('; ')}`
}

// Actividades diarias 1, 2 y 3 de contabilidad: pagos de clientes y de proveedores
// contra el banco, y qué movimientos del banco siguen sin registro en Zoho.
export async function getContabilidadDiaria() {
  try { await requireCurrentMaster() } catch { return { error: 'No autorizado' } }
  try {
    const hoy = hoyPanama()
    const desde = sumarDias(hoy, -DIAS)
    const carga = sumarDias(desde, -MARGEN)
    const refresh = await zohoRefreshToken()
    await zohoToken(refresh) // se renueva una vez, antes de abrir las colas por organización
    const [cuentas, movs] = await Promise.all([listarCuentas(), movimientosDesde(carga)])

    const revisar = cuentas.map((c) => ({ ...c, zoho: cuentaZoho(c) })).filter((c) => c.zoho)
    const porCuenta = Promise.all(revisar.map(async (c) => {
      const base = { id: c.id, empresa: c.empresa, nombre: c.nombre }
      try {
        const banco = movs.filter((m) => m.cuenta_id === c.id)
        const zoho = await movimientosZoho(c.zoho, carga, hoy, refresh)
        const r = cruzar(banco, zoho, { desde })
        const pendientes = [
          ...r.bancoSinZoho.map((l) => ({ clave: `b${l.id}`, lado: 'banco', fecha: l.fecha, monto: l.monto, detalle: l.memo, motivo: motivo(l) })),
          ...r.zohoSinBanco.map((z) => ({ clave: `z${z.id}`, lado: 'zoho', fecha: z.fecha, monto: z.monto,
            detalle: [TIPOS[z.tipo] || z.tipo, z.nombre, z.referencia].filter(Boolean).join(' · '), motivo: motivo(z) })),
        ].sort((a, b) => b.fecha.localeCompare(a.fecha))
        const cola = proponer([...zoho, ...await sinRegistrar(c.zoho, refresh)]).map((l) => ({
          id: l.id, fecha: l.fecha, monto: l.monto, detalle: l.detalle, propuesta: textoPropuesta(l.propuesta), firma: firma(l.propuesta),
        }))
        return { ...base, hasta: r.hasta, atraso: r.hasta ? diasEntre(r.hasta, hoy) : null, calzados: r.calzados, enTransito: r.enTransito, pendientes, cola }
      } catch (e) { return { ...base, error: mensaje(e) } }
    }))
    const porEmpresa = Promise.all(Object.entries(ORGS_EMPRESA).map(async ([empresa, orgId]) => {
      try {
        const lista = await facturasVencidas(orgId, refresh)
        return [empresa, { lista, total: r2(lista.reduce((s, f) => s + f.saldo, 0)) }]
      } catch (e) { return [empresa, { error: mensaje(e) }] }
    }))
    const [resultado, facturas] = await Promise.all([porCuenta, porEmpresa])
    return { hoy, desde, cuentas: resultado, facturas: Object.fromEntries(facturas) }
  } catch (e) { return { error: mensaje(e) } }
}

// Escribe en Zoho UN renglón de la cola, y solo si la propuesta sigue siendo la que la persona
// vio: se vuelve a calcular con los datos de Zoho de este momento y se compara su firma.
export async function aprobarRegistro(cuentaId, lineaId, firmaVista) {
  try { await requireCurrentMaster() } catch { return { error: 'No autorizado' } }
  if (!Number.isInteger(cuentaId) || !/^\d{1,30}$/.test(String(lineaId)) || typeof firmaVista !== 'string' || !firmaVista) return { error: 'Solicitud inválida' }
  try {
    const cuenta = (await listarCuentas()).find((c) => c.id === cuentaId)
    const zoho = cuenta && cuentaZoho(cuenta)
    if (!zoho) return { error: 'Cuenta sin conexión a Zoho' }
    const hoy = hoyPanama()
    const refresh = await zohoRefreshToken()
    const [libros, cola] = await Promise.all([movimientosZoho(zoho, sumarDias(hoy, -DIAS - MARGEN), hoy, refresh), sinRegistrar(zoho, refresh)])
    const linea = proponer([...libros, ...cola]).find((l) => l.id === String(lineaId))
    if (!linea?.propuesta || firma(linea.propuesta) !== firmaVista) return { error: 'Este renglón cambió en Zoho desde que cargaste la pantalla. Vuelve a cargarla.' }
    await registrar(zoho, linea, refresh)
    return { ok: true }
  } catch (e) {
    if (faltaPermiso(e)) return { error: 'Zoho no dio permiso para registrar. Entra a Conexión Zoho y vuelve a conectar.' }
    return { error: e?.detalle ? `Zoho no lo aceptó: ${e.detalle}` : 'No se pudo registrar en Zoho. Revisa en Zoho si quedó hecho antes de reintentar.' }
  }
}

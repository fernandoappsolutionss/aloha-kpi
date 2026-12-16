'use server'
import { requireCurrentMaster } from '../../lib/auth'
import { listarCuentas, movimientosDesde } from '../../lib/caja/repo'
import { soloDigitos } from '../../lib/caja/extracto.mjs'
import { hoyPanama, sumarDias, diasEntre } from '../../lib/caja/semanas.mjs'
import { zohoRefreshToken } from '../../lib/zoho-conexion'
import { zohoToken } from '../../lib/zoho-cobranza.mjs'
import { cruzar, motivo } from '../../lib/contabilidad/cruce.mjs'
import { CUENTAS_ZOHO, ORGS_EMPRESA, movimientosZoho, facturasVencidas, faltaPermiso } from '../../lib/contabilidad/zoho.mjs'

const DIAS = 21 // lo que se revisa
const MARGEN = 7 // días extra que se cargan para que el borde del rango tenga con qué calzar
const TIPOS = { customer_payment: 'Pago de cliente', vendor_payment: 'Pago a proveedor', expense: 'Gasto', journal: 'Asiento manual', transfer_fund: 'Traspaso', deposit: 'Depósito' }
const r2 = (n) => Math.round(n * 100) / 100
const mensaje = (e) => faltaPermiso(e)
  ? 'Zoho todavía no dio permiso para leer banca y compras. Entra a Conexión Zoho y vuelve a conectar.'
  : e?.message || 'Error inesperado'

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

    const revisar = cuentas.map((c) => ({ ...c, zoho: CUENTAS_ZOHO[soloDigitos(c.numero).slice(-4)] })).filter((c) => c.zoho)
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
        return { ...base, hasta: r.hasta, atraso: r.hasta ? diasEntre(r.hasta, hoy) : null, calzados: r.calzados, enTransito: r.enTransito, pendientes }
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

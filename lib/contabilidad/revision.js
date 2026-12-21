// Composición server-only de la revisión diaria: la usan la pantalla (app/actions/contabilidad.js)
// y la tarea de cada mañana (app/api/cron/contabilidad). Quien llama responde por la autorización.
import { listarCuentas, movimientosDesde } from '../caja/repo'
import { hoyPanama, sumarDias, diasEntre } from '../caja/semanas.mjs'
import { zohoRefreshToken } from '../zoho-conexion'
import { zohoToken } from '../zoho-cobranza.mjs'
import { cruzar, motivo } from './cruce.mjs'
import { DIAS, MARGEN, cuentaZoho, ORGS_EMPRESA, movimientosZoho, sinRegistrar, facturasPorPagar, efectivo, cuentasDeGasto, proveedoresZoho, extractoZohoHasta, cuentasBancoZoho, informeZoho, faltaPermiso } from './zoho.mjs'
import { saldoCuenta, saldoBancoHoy, conciliacion } from './cierre.mjs'
import { proponer, firma, pista } from './registro.mjs'
import { calendario } from './obligaciones.mjs'
import { aprobacionesDesde } from './historial'
import { reglasGasto } from './reglas'

const DIAS_HISTORIAL = 7 // aprobaciones que se muestran en la pantalla
const DIAS_EFECTIVO = 60 // hasta dónde se busca el último depósito de efectivo al banco
export const TIPOS = {
  customer_payment: 'Pago de cliente', vendor_payment: 'Pago a proveedor', expense: 'Gasto', journal: 'Asiento manual', transfer_fund: 'Traspaso', deposit: 'Depósito',
  other_income: 'Otro ingreso', interest_income: 'Intereses ganados', sales_without_invoices: 'Venta sin factura', payment_refund: 'Devolución a cliente', refund: 'Devolución',
  expense_refund: 'Devolución de un gasto', vendor_payment_refund: 'Devolución de proveedor', credit_notes_refund: 'Devolución de nota de crédito', vendor_credit_refund: 'Devolución de crédito de proveedor',
  owner_contribution: 'Aporte del dueño', owner_drawings: 'Retiro del dueño', card_payment: 'Pago de tarjeta', opening_balance: 'Saldo inicial', base_currency_adjustment: 'Ajuste de moneda',
}
// Zoho nombra los tipos en inglés y con guiones bajos; uno que no esté en la lista se muestra al menos sin los guiones.
export const tipoZoho = (tipo) => TIPOS[tipo] || String(tipo || '').replace(/_/g, ' ')
const r2 = (n) => Math.round(n * 100) / 100
const mensaje = (e) => faltaPermiso(e)
  ? 'Zoho todavía no dio permiso para leer banca y compras. Entra a Conexión Zoho y vuelve a conectar.'
  : e?.message || 'Error inesperado'
const etiqueta = (z) => [tipoZoho(z.tipo), z.nombre, z.fecha.slice(8) + '/' + z.fecha.slice(5, 7)].filter(Boolean).join(' · ')

// Lo que la persona lee antes de aprobar: tiene que decir exactamente qué se va a escribir en Zoho.
export function textoPropuesta(p) {
  if (p?.accion === 'pago_proveedor') {
    return `Registrar el pago a ${p.proveedor} contra su${p.facturas.length > 1 ? 's facturas' : ' factura'} ${p.facturas.map((f) => f.numero || 'sin número').join(' y ')}, que ${p.facturas.length > 1 ? 'suman' : 'tiene'} ese saldo`
  }
  if (p?.accion === 'gasto_cuenta') return p.origen === 'ia' ? `Sugerencia de la IA: gasto en «${p.cuenta}». Revísala antes de aprobar`
    : `Registrar como gasto en «${p.cuenta}», como lo indicaste la vez anterior`
  if (p?.accion === 'gasto') return `Registrar como gasto en «${p.cuenta}», igual que las ${p.veces} veces anteriores`
  if (p?.accion !== 'calzar') return ''
  if (p.con.length === 1) return `Calzar con: ${etiqueta(p.con[0])}`
  return `Calzar con ${p.con.length} registros que suman lo mismo: ${p.con.map(etiqueta).join('; ')}`
}

// Actividades diarias 1, 2 y 3 de contabilidad: pagos de clientes y de proveedores
// contra el banco, y qué movimientos del banco siguen sin registro en Zoho.
export async function revisionDiaria() {
  try {
    const hoy = hoyPanama()
    const desde = sumarDias(hoy, -DIAS)
    const carga = sumarDias(desde, -MARGEN)
    const refresh = await zohoRefreshToken()
    await zohoToken(refresh) // se renueva una vez, antes de abrir las colas por organización
    // Sin reglas la revisión sigue: solo deja de proponer lo aprendido.
    const [cuentas, movs, reglas] = await Promise.all([listarCuentas(), movimientosDesde(carga),
      reglasGasto().catch((e) => { console.error('[contabilidad] reglas', e?.message); return [] })])

    const revisar = cuentas.map((c) => ({ ...c, zoho: cuentaZoho(c) })).filter((c) => c.zoho)
    const conciliadas = new Set(revisar.map((c) => c.zoho.accountId))
    // El balance de Zoho a una fecha, una sola vez por empresa y día. Si falla, la revisión sigue sin el saldo en libros.
    const balances = new Map()
    const saldoLibros = ({ orgId, accountId }, fecha) => {
      const clave = `${orgId}:${fecha}`
      if (!balances.has(clave)) balances.set(clave, informeZoho(orgId, 'balancesheet', { to_date: fecha }, refresh).catch((e) => { console.error('[contabilidad] balance', e?.message); return null }))
      return balances.get(clave).then((b) => b && saldoCuenta(b, accountId))
    }

    // Facturas por pagar y efectivo, por empresa. Va primero: la cola usa las facturas.
    const porEmpresa = Object.fromEntries(await Promise.all(Object.entries(ORGS_EMPRESA).map(async ([empresa, orgId]) => {
      const [facturas, caja, cuentasGasto, bancosFuera, proveedores] = await Promise.all([
        facturasPorPagar(orgId, refresh).then((todas) => {
          const lista = todas.map((f) => ({ ...f, vencida: f.vencimiento < hoy }))
          return { lista, total: r2(lista.reduce((s, f) => s + f.saldo, 0)), vencido: r2(lista.filter((f) => f.vencida).reduce((s, f) => s + f.saldo, 0)) }
        }, (e) => ({ error: mensaje(e) })),
        efectivo(orgId, sumarDias(hoy, -DIAS_EFECTIVO), hoy, refresh).then((r) => ({
          ...r, fondos: r.fondos.map((f) => ({ ...f, dias: f.desde ? diasEntre(f.desde, hoy) : null })),
        }), (e) => ({ error: mensaje(e) })),
        // Sin el catálogo no se puede indicar un gasto; aprobar lo propuesto sigue funcionando.
        cuentasDeGasto(orgId, refresh).catch(() => []),
        // Bancos y tarjetas que Zoho lleva y KPI no concilia porque no recibe su extracto.
        cuentasBancoZoho(orgId, refresh).then((l) => l.filter((b) => !conciliadas.has(b.id)), () => []),
        // Sin la lista, una factura solo se puede cargar con «proveedor nuevo».
        proveedoresZoho(orgId, refresh).catch(() => []),
      ])
      return [empresa, { facturas, efectivo: caja, cuentasGasto, bancosFuera, proveedores }]
    })))
    const porCuenta = Promise.all(revisar.map(async (c) => {
      const base = { id: c.id, empresa: c.empresa, nombre: c.nombre }
      try {
        const banco = movs.filter((m) => m.cuenta_id === c.id)
        const [zoho, zohoHasta] = await Promise.all([movimientosZoho(c.zoho, carga, hoy, refresh), extractoZohoHasta(c.zoho, refresh)])
        const r = cruzar(banco, zoho, { desde })
        // Lo que el banco trae después del último extracto que Zoho tiene cargado no es una diferencia: Zoho aún no lo conoce.
        const sinExtractoEnZoho = (l) => Boolean(zohoHasta) && l.fecha > zohoHasta
        const pendientes = [
          ...r.bancoSinZoho.filter((l) => !sinExtractoEnZoho(l)).map((l) => ({ clave: `b${l.id}`, lado: 'banco', fecha: l.fecha, monto: l.monto, detalle: l.memo, motivo: motivo(l) })),
          ...r.zohoSinBanco.map((z) => ({ clave: `z${z.id}`, lado: 'zoho', fecha: z.fecha, monto: z.monto,
            detalle: [tipoZoho(z.tipo), z.nombre, z.referencia].filter(Boolean).join(' · '), motivo: motivo(z) })),
        ].sort((a, b) => b.fecha.localeCompare(a.fecha))
        const cola = proponer([...zoho, ...await sinRegistrar(c.zoho, refresh)], porEmpresa[c.empresa]?.facturas.lista, reglas.filter((x) => x.empresa === c.empresa)).map((l) => ({
          id: l.id, fecha: l.fecha, monto: l.monto, detalle: l.detalle, firma: firma(l.propuesta), ia: l.propuesta?.origen === 'ia',
          propuesta: l.propuesta ? textoPropuesta(l.propuesta) : pista(l, porEmpresa[c.empresa]?.facturas.lista),
        }))
        // Conciliación del día: saldo del banco contra saldo en libros a la misma fecha, y cuánto de la
        // diferencia son los movimientos que esta revisión ya tiene a la vista.
        const alBanco = saldoBancoHoy(c)
        const enLibros = (l) => l.filter((x) => x.fecha <= alBanco.fecha)
        const conciliado = { fecha: alBanco.fecha, ...conciliacion({ saldoBanco: alBanco.saldo, saldoLibros: alBanco.fecha ? await saldoLibros(c.zoho, alBanco.fecha) : null,
          bancoSinZoho: r.bancoSinZoho, zohoSinBanco: enLibros([...r.zohoSinBanco, ...r.zohoEnTransito]) }) }
        return { ...base, conciliacion: conciliado, hasta: r.hasta, atraso: r.hasta ? diasEntre(r.hasta, hoy) : null, calzados: r.calzados, enTransito: r.enTransito, pendientes, cola,
          zohoHasta, esperanZoho: r.bancoSinZoho.filter(sinExtractoEnZoho).length }
      } catch (e) { return { ...base, error: mensaje(e) } }
    }))
    const pick = (k) => Object.fromEntries(Object.entries(porEmpresa).map(([empresa, v]) => [empresa, v[k]]))
    // Si el historial falla, la revisión sigue: lo pendiente no puede depender de él.
    const aprobados = await aprobacionesDesde(sumarDias(hoy, -DIAS_HISTORIAL)).catch((e) => { console.error('[contabilidad] historial', e?.message); return [] })
    return { hoy, desde, cuentas: await porCuenta, facturas: pick('facturas'), efectivo: pick('efectivo'), obligaciones: calendario(hoy), aprobados, cuentasGasto: pick('cuentasGasto'), bancosFuera: pick('bancosFuera'), proveedores: pick('proveedores') }
  } catch (e) { return { error: mensaje(e) } }
}

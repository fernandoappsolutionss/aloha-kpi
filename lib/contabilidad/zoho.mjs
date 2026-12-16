// Lecturas de Zoho Books para el cruce diario. Solo lectura: nada de aquí escribe en Zoho.
import { consultarZoho } from '../zoho-cobranza.mjs'

// Cuenta de caja (últimos 4 dígitos de su número) → organización y cuenta bancaria en Zoho Books.
export const CUENTAS_ZOHO = Object.freeze({
  6460: { orgId: '903355420', accountId: '7408520000000112483' }, // Altavia · St. Georges corriente
  2838: { orgId: '903355420', accountId: '7408520000000111823' }, // Altavia · Banco General
  9550: { orgId: '667522360', accountId: '1355552000000070003' }, // F&F · Banco General corriente
  8094: { orgId: '667522360', accountId: '1355552000003845149' }, // F&F · St. Georges corriente
})

export const ORGS_EMPRESA = Object.freeze({ altavia: '903355420', ff: '667522360' })

// Lo que Zoho tiene en libros en una cuenta bancaria entre dos fechas (pagos de clientes,
// gastos, pagos a proveedores, traspasos y asientos).
export const movimientosZoho = ({ orgId, accountId }, desde, hasta, refreshToken, consultar = consultarZoho) =>
  // Sin filter_by a propósito: con él Zoho ignora el rango de fechas (comprobado el 14-dic-2026).
  paginar(orgId, { account_id: accountId, date_start: desde, date_end: hasta }, refreshToken, consultar)

// La cola completa de renglones del extracto que Zoho tiene sin asiento. La lista anterior
// no los trae, y este filtro ignora las fechas: devuelve todos los pendientes de la cuenta.
export const sinRegistrar = ({ orgId, accountId }, refreshToken, consultar = consultarZoho) =>
  paginar(orgId, { account_id: accountId, filter_by: 'Status.Uncategorized' }, refreshToken, consultar)

async function paginar(orgId, filtros, refreshToken, consultar) {
  const todos = []
  for (let page = 1; page <= 25; page++) {
    const data = await consultar(orgId, 'banktransactions', { ...filtros, per_page: '200', page: String(page) }, refreshToken)
    if (!Array.isArray(data.banktransactions)) throw new Error(`Zoho org ${orgId}: faltan movimientos en la respuesta`)
    todos.push(...data.banktransactions)
    if (typeof data.page_context?.has_more_page !== 'boolean') throw new Error(`Zoho org ${orgId}: paginación sin confirmar`)
    if (!data.page_context.has_more_page) return todos
  }
  throw new Error(`Zoho org ${orgId}: paginación incompleta`)
}

// Facturas de proveedor cargadas en Zoho que ya vencieron y siguen con saldo.
export async function facturasVencidas(orgId, refreshToken, consultar = consultarZoho) {
  // shortcut: una página de 200; si una empresa llega a tener más vencidas, paginar.
  const data = await consultar(orgId, 'bills', { status: 'overdue', per_page: '200' }, refreshToken)
  if (!Array.isArray(data.bills)) throw new Error(`Zoho org ${orgId}: faltan facturas de proveedor en la respuesta`)
  return data.bills.map((b) => ({
    id: String(b.bill_id), proveedor: String(b.vendor_name || '').trim(), numero: String(b.bill_number || '').trim(),
    vencimiento: String(b.due_date || '').slice(0, 10), saldo: Number(b.balance) || 0,
  })).filter((b) => b.saldo > 0).sort((a, b) => a.vencimiento.localeCompare(b.vencimiento))
}

// El permiso de banca y de compras se pide al conectar; un token anterior no lo trae.
export const faltaPermiso = (e) => /HTTP 401|código 57\b/.test(String(e?.message || ''))

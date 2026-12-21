// Lecturas de Zoho Books para el cruce diario. Solo lectura: nada de aquí escribe en Zoho.
import { consultarZoho } from '../zoho-cobranza.mjs'
import { esFondoSinDepositar, resumenFondo } from './efectivo.mjs'

// Cuenta de caja (últimos 4 dígitos de su número) → organización y cuenta bancaria en Zoho Books.
export const CUENTAS_ZOHO = Object.freeze({
  6460: { orgId: '903355420', accountId: '7408520000000112483' }, // Altavia · St. Georges corriente
  2838: { orgId: '903355420', accountId: '7408520000000111823' }, // Altavia · Banco General
  9550: { orgId: '667522360', accountId: '1355552000000070003' }, // F&F · Banco General corriente
  8094: { orgId: '667522360', accountId: '1355552000003845149' }, // F&F · St. Georges corriente
})

export const ORGS_EMPRESA = Object.freeze({ altavia: '903355420', ff: '667522360' })
export const DIAS = 21 // lo que se revisa
export const MARGEN = 7 // días extra que se cargan para que el borde del rango tenga con qué calzar
export const cuentaZoho = (c) => CUENTAS_ZOHO[String(c.numero).replace(/\D/g, '').slice(-4)]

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

// Facturas de proveedor cargadas en Zoho que siguen con saldo, vencidas o no.
export async function facturasPorPagar(orgId, refreshToken, consultar = consultarZoho) {
  // shortcut: una página de 200; si una empresa llega a tener más por pagar, paginar.
  const data = await consultar(orgId, 'bills', { filter_by: 'Status.Unpaid', per_page: '200' }, refreshToken)
  if (!Array.isArray(data.bills)) throw new Error(`Zoho org ${orgId}: faltan facturas de proveedor en la respuesta`)
  return data.bills.map((b) => ({
    id: String(b.bill_id), proveedorId: String(b.vendor_id || ''), proveedor: String(b.vendor_name || '').trim(), numero: String(b.bill_number || '').trim(),
    vencimiento: String(b.due_date || '').slice(0, 10), saldo: Number(b.balance) || 0, adjunto: Boolean(b.has_attachment),
  })).filter((b) => b.saldo > 0).sort((a, b) => a.vencimiento.localeCompare(b.vencimiento))
}

// Efectivo de una organización: cuánto hay sin depositar por centro y qué cajas quedaron en negativo.
export async function efectivo(orgId, desde, hasta, refreshToken, consultar = consultarZoho) {
  const data = await consultar(orgId, 'bankaccounts', { per_page: '200' }, refreshToken)
  if (!Array.isArray(data.bankaccounts)) throw new Error(`Zoho org ${orgId}: faltan cuentas en la respuesta`)
  const cajas = data.bankaccounts.filter((c) => c.account_type === 'cash' && c.is_active !== false)
    .map((c) => ({ id: String(c.account_id), nombre: String(c.account_name || '').trim(), saldo: Number(c.balance) || 0 }))
  const fondos = []
  for (const c of cajas.filter((x) => esFondoSinDepositar(x.nombre) && x.saldo > 0.005)) {
    const movimientos = await paginar(orgId, { account_id: c.id, date_start: desde, date_end: hasta }, refreshToken, consultar)
    fondos.push({ id: c.id, nombre: c.nombre, ...resumenFondo(c.saldo, movimientos) })
  }
  // Una caja no puede tener menos de cero: hay gastos registrados sin su reposición.
  return { fondos, negativas: cajas.filter((c) => c.saldo < -0.005).map(({ nombre, saldo }) => ({ nombre, saldo })) }
}

// Cuentas contables de gasto de la organización (permiso accountants.READ): entre ellas elige
// la administradora cuando indica qué es un renglón.
export async function cuentasDeGasto(orgId, refreshToken, consultar = consultarZoho) {
  const todas = []
  for (let page = 1; page <= 5; page++) {
    const data = await consultar(orgId, 'chartofaccounts', { filter_by: 'AccountType.Expense', per_page: '200', page: String(page) }, refreshToken)
    if (!Array.isArray(data.chartofaccounts)) throw new Error(`Zoho org ${orgId}: faltan cuentas contables en la respuesta`)
    todas.push(...data.chartofaccounts)
    if (!data.page_context?.has_more_page) break
  }
  return todas.filter((c) => c.is_active !== false && c.account_id)
    .map((c) => ({ id: String(c.account_id), nombre: String(c.account_name || '').trim() }))
    .sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'))
}

// Proveedores activos de la organización (permiso contacts.READ): entre ellos se elige al cargar una factura.
export async function proveedoresZoho(orgId, refreshToken, consultar = consultarZoho) {
  const todos = []
  // shortcut: hasta 1.000 proveedores (5 páginas); si una empresa pasa de ahí, buscar por nombre en vez de listar.
  for (let page = 1; page <= 5; page++) {
    const data = await consultar(orgId, 'contacts', { contact_type: 'vendor', per_page: '200', page: String(page) }, refreshToken)
    if (!Array.isArray(data.contacts)) throw new Error(`Zoho org ${orgId}: faltan proveedores en la respuesta`)
    todos.push(...data.contacts)
    if (!data.page_context?.has_more_page) break
  }
  // Se filtra otra vez aquí: si Zoho ignorara el filtro, un cliente no debe aparecer como proveedor.
  return todos.filter((c) => c.contact_id && c.contact_type !== 'customer' && c.status !== 'inactive')
    .map((c) => ({ id: String(c.contact_id), nombre: String(c.contact_name || '').trim() }))
    .sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'))
}

// Último día del extracto que Zoho tiene cargado en una cuenta. Los renglones posteriores todavía
// no existen en Zoho: no se pueden registrar hasta que ese extracto se suba allá. null = no se sabe.
export async function extractoZohoHasta({ orgId, accountId }, refreshToken, consultar = consultarZoho) {
  const data = await consultar(orgId, `bankaccounts/${accountId}/statement/lastimported`, {}, refreshToken).catch(() => null)
  // La documentación de Zoho lo muestra como lista y la cuenta real lo ha entregado como objeto: sirven los dos.
  return String([data?.statement].flat()[0]?.to_date || '').slice(0, 10) || null
}

// Bancos y tarjetas activos que Zoho lleva en una empresa (no el efectivo de los centros, que va aparte).
export async function cuentasBancoZoho(orgId, refreshToken, consultar = consultarZoho) {
  const data = await consultar(orgId, 'bankaccounts', { per_page: '200' }, refreshToken)
  if (!Array.isArray(data.bankaccounts)) throw new Error(`Zoho org ${orgId}: faltan cuentas bancarias en la respuesta`)
  return data.bankaccounts.filter((c) => c.is_active !== false && ['bank', 'credit_card'].includes(c.account_type))
    .map((c) => ({ id: String(c.account_id), nombre: String(c.account_name || '').trim(), saldo: Number(c.balance) || 0 }))
}

// Informes del cierre mensual (permiso reports.READ): 'profitandloss' o 'balancesheet'.
const CLAVE_INFORME = { profitandloss: 'profit_and_loss', balancesheet: 'balance_sheet' }
export async function informeZoho(orgId, informe, filtros, refreshToken, consultar = consultarZoho) {
  const data = await consultar(orgId, `reports/${informe}`, filtros, refreshToken)
  if (!Array.isArray(data[CLAVE_INFORME[informe]])) throw new Error(`Zoho org ${orgId}: falta el informe en la respuesta`)
  return data[CLAVE_INFORME[informe]]
}

// Asientos manuales entre dos fechas (permiso accountants.READ). Ahí vive la depreciación.
export async function asientosZoho(orgId, desde, hasta, refreshToken, consultar = consultarZoho) {
  const data = await consultar(orgId, 'journals', { date_start: desde, date_end: hasta, per_page: '200' }, refreshToken)
  if (!Array.isArray(data.journals)) throw new Error(`Zoho org ${orgId}: faltan asientos en la respuesta`)
  // shortcut: una página (F&F hace unos 20 asientos al mes); si un mes pasa de 200, paginar.
  if (data.page_context?.has_more_page) throw new Error(`Zoho org ${orgId}: más de 200 asientos en el periodo`)
  return data.journals.map((j) => ({ id: String(j.journal_id || ''), fecha: String(j.journal_date || '').slice(0, 10), total: Number(j.total) || 0, nota: String(j.notes || '').trim() }))
}

// El permiso de banca y de compras se pide al conectar; un token anterior no lo trae.
export const faltaPermiso = (e) => /HTTP 401|código 57\b/.test(String(e?.message || ''))

// Cola diaria de registro: los renglones del extracto que Zoho Books tiene sin asiento
// ('uncategorized') y qué hacer con cada uno. KPI solo propone; `registrar` escribe en
// Zoho un renglón a la vez y solo lo llama la acción que un Master aprueba.
import { consultarZoho } from '../zoho-cobranza.mjs'
import { cruzar, normalizarZoho, centavos, sinTildes, esLote, parecido } from './cruce.mjs'
import { sumarDias } from '../caja/semanas.mjs'

// "COMISION TRANSACCIONES YAPPY alohapanama 457" y la de ayer son el mismo cobro: se comparan sin cifras.
const patron = (detalle) => sinTildes(detalle).replace(/[^A-Z]+/g, ' ').trim()

// Identifica la propuesta que vio la persona: si Zoho cambió entre que la vio y aprobó, no se ejecuta.
export const firma = (p) => (p?.accion === 'calzar' ? `calzar:${p.con.map((z) => z.id).sort().join(',')}`
  : p?.accion === 'gasto' ? `gasto:${p.como}` : '')

// zoho: GET /banktransactions de UNA cuenta bancaria, tal cual.
export function proponer(zoho) {
  const todo = zoho.map(normalizarZoho).filter((z) => z.id && z.fecha)
  const lineas = todo.filter((z) => z.estado === 'uncategorized').map((z) => ({ ...z, memo: z.detalle }))
  // 1) Ya está en libros y nadie lo ató al extracto: mismo cruce que la revisión diaria.
  const { calces } = cruzar(lineas, zoho.filter((t) => t?.status === 'manually_added'), { gracia: 0 })
  const calce = new Map(calces.map((c) => [c.linea.id, c.zoho]))
  // 2) Cobros que el banco hace solo (comisiones): igual que las veces anteriores.
  const previos = new Map()
  for (const z of todo) {
    if (z.estado !== 'categorized' || z.tipo !== 'expense' || z.monto >= 0 || !z.cuenta) continue
    const k = patron(z.detalle)
    if (k) previos.set(k, [...(previos.get(k) || []), z])
  }
  return lineas.map((l) => {
    const con = calce.get(l.id)
    if (con) return { ...l, propuesta: { accion: 'calzar', con } }
    const iguales = l.monto < 0 ? previos.get(patron(l.detalle)) || [] : []
    // Solo si las anteriores (dos o más) fueron todas a la misma cuenta contable.
    if (iguales.length < 2 || new Set(iguales.map((z) => z.cuenta)).size !== 1) return { ...l, propuesta: null }
    const ultima = iguales.reduce((a, b) => (b.fecha > a.fecha ? b : a))
    return { ...l, propuesta: { accion: 'gasto', como: ultima.id, cuenta: ultima.cuenta, veces: iguales.length } }
  }).sort((a, b) => b.fecha.localeCompare(a.fecha))
}

// Renglón sin propuesta: qué falta en Zoho para poder registrarlo. Solo texto, no ejecuta nada.
// facturas: las de proveedor por pagar de esa empresa.
export function pista(linea, facturas = []) {
  if (linea.monto > 0) return esLote(linea.detalle)
    ? 'Los pagos de clientes registrados en Zoho esos días no suman este depósito'
    : 'No hay un pago de cliente registrado en Zoho por este monto'
  // Mismo saldo Y el proveedor nombrado en el detalle del banco: el monto solo no basta.
  const f = facturas.find((x) => centavos(x.saldo) === centavos(linea.monto) && parecido(x.proveedor, linea.detalle) > 0)
  return f ? `Coincide con la factura ${f.numero} de ${f.proveedor}: falta registrar el pago en Zoho`
    : 'No hay pago ni factura de proveedor por este monto en Zoho'
}

// Ejecuta en Zoho la propuesta de un renglón. Lanza si Zoho ya no ofrece lo que se propuso.
export async function registrar({ orgId, accountId }, linea, refreshToken, consultar = consultarZoho) {
  const p = linea.propuesta
  const base = `banktransactions/uncategorized/${encodeURIComponent(linea.id)}`
  if (p?.accion === 'calzar') {
    // El id que pide Zoho para calzar es el de su propia lista de candidatos, que no siempre
    // coincide con el de la lista de la cuenta (comprobado el 16-dic-2026 con pagos a proveedor).
    // shortcut: una sola página de 200 candidatos, acotada al día siguiente del último registro
    // (date_before sí recorta; date_after no, comprobado el 16-dic-2026). Si no alcanza, falla sin escribir.
    const tope = sumarDias(p.con.map((z) => z.fecha).sort().at(-1), 1)
    const data = await consultar(orgId, `${base}/match`, { per_page: '200', date_before: tope }, refreshToken)
    const libres = [...(data.matching_transactions || [])]
    const elegidos = p.con.map((z) => {
      const iguales = libres.filter((m) => m.transaction_type === z.tipo && centavos(m.amount) === centavos(z.monto)
        && String(m.date || '').slice(0, 10) === z.fecha)
      const m = iguales.find((x) => sinTildes(x.contact_name) === sinTildes(z.nombre)) || iguales[0]
      if (!m) throw Object.assign(new Error('candidato ausente'), { detalle: 'Zoho ya no ofrece ese registro para calzar con este renglón. Resuélvelo directamente en Zoho.' })
      libres.splice(libres.indexOf(m), 1)
      return { transaction_id: String(m.transaction_id), transaction_type: m.transaction_type }
    })
    return consultar(orgId, `${base}/match`, { account_id: accountId }, refreshToken, { transactions_to_be_matched: elegidos })
  }
  if (p?.accion === 'gasto') {
    const { expense } = await consultar(orgId, `expenses/${encodeURIComponent(p.como)}`, {}, refreshToken)
    if (!expense?.account_id) throw Object.assign(new Error('gasto modelo ausente'), { detalle: 'No se pudo leer el gasto anterior que sirve de modelo.' })
    return consultar(orgId, `${base}/categorize/expenses`, {}, refreshToken, {
      account_id: expense.account_id, paid_through_account_id: accountId, date: linea.fecha, amount: Math.abs(linea.monto),
      description: linea.detalle, ...(linea.referencia && { reference_number: linea.referencia }),
      ...(expense.tax_id && { tax_id: expense.tax_id, is_inclusive_tax: Boolean(expense.is_inclusive_tax) }),
      ...(expense.vendor_id && { vendor_id: expense.vendor_id }),
    })
  }
  throw new Error('Renglón sin propuesta')
}

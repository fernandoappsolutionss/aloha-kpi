// Cola diaria de registro: los renglones del extracto que Zoho Books tiene sin asiento
// ('uncategorized') y qué hacer con cada uno. KPI solo propone; `registrar` escribe en
// Zoho un renglón a la vez y solo lo llama la acción con la que la administradora o el Master aprueban.
import { consultarZoho } from '../zoho-cobranza.mjs'
import { cruzar, normalizarZoho, centavos, sinTildes, esLote, parecido, subconjunto } from './cruce.mjs'
import { sumarDias } from '../caja/semanas.mjs'

// "COMISION TRANSACCIONES YAPPY alohapanama 457" y la de ayer son el mismo cobro: se comparan sin cifras.
export const patron = (detalle) => sinTildes(detalle).replace(/[^A-Z]+/g, ' ').trim()

// Identifica la propuesta que vio la persona: si Zoho cambió entre que la vio y aprobó, no se ejecuta.
export const firma = (p) => (p?.accion === 'calzar' ? `calzar:${p.con.map((z) => z.id).sort().join(',')}`
  : p?.accion === 'pago_proveedor' ? `pago:${p.facturas.map((f) => f.id).sort().join(',')}`
  : p?.accion === 'gasto_cuenta' ? `cuenta:${p.cuentaId}`
  : p?.accion === 'gasto' ? `gasto:${p.como}` : '')

// Palabras que comparten muchos proveedores: no bastan para decir que el banco nombra a este.
const GENERICAS = /\b(SERVICIOS?|PANAMA|GRUPO|INVERSIONES|COMERCIAL|INTERNACIONAL|COMPANIA|CORP|INC)\b/g
const nombra = (proveedor, detalle) => parecido(sinTildes(proveedor).replace(GENERICAS, ' '), detalle) > 0

// Facturas por pagar que este pago cubre completas: las de UN proveedor que el banco nombra y
// que suman exactamente el monto (primero las más viejas). Así lo ha registrado siempre la firma
// contable. Si dos proveedores calzan, no se propone nada: decide una persona en Zoho.
function facturasDelPago(linea, facturas, usadas) {
  const porProveedor = new Map()
  for (const f of facturas) {
    if (!f.proveedorId || usadas.has(f.id) || !nombra(f.proveedor, linea.detalle)) continue
    porProveedor.set(f.proveedorId, [...(porProveedor.get(f.proveedorId) || []), f])
  }
  const opciones = [...porProveedor.values()].map((lista) => {
    const elegidas = subconjunto(lista.map((f) => centavos(f.saldo)), centavos(linea.monto))
    return elegidas && elegidas.sort((a, b) => a - b).map((i) => lista[i])
  }).filter(Boolean)
  return opciones.length === 1 ? opciones[0] : null
}

// zoho: GET /banktransactions de UNA cuenta bancaria, tal cual. facturas: las de proveedor por pagar de esa
// empresa. reglas: lo que la administradora ya indicó para esa empresa, o lo que sugirió la IA y nadie
// ha confirmado ({ patron, cuentaId, cuenta, origen }).
export function proponer(zoho, facturas = [], reglas = []) {
  const aprendido = new Map(reglas.map((r) => [r.patron, r]))
  const todo = zoho.map(normalizarZoho).filter((z) => z.id && z.fecha)
  const lineas = todo.filter((z) => z.estado === 'uncategorized').map((z) => ({ ...z, memo: z.detalle }))
  // 1) Ya está en libros y nadie lo ató al extracto: mismo cruce que la revisión diaria.
  const { calces } = cruzar(lineas, zoho.filter((t) => t?.status === 'manually_added'), { gracia: 0 })
  const calce = new Map(calces.map((c) => [c.linea.id, c.zoho]))
  // 4) Cobros que el banco hace solo (comisiones): igual que las veces anteriores.
  const previos = new Map()
  for (const z of todo) {
    if (z.estado !== 'categorized' || z.tipo !== 'expense' || z.monto >= 0 || !z.cuenta) continue
    const k = patron(z.detalle)
    if (k) previos.set(k, [...(previos.get(k) || []), z])
  }
  const usadas = new Set() // una factura no se le ofrece a dos renglones
  // De la más vieja a la más nueva: el pago más antiguo se queda con la factura.
  return [...lineas].sort((a, b) => a.fecha.localeCompare(b.fecha)).map((l) => {
    const con = calce.get(l.id)
    if (con) return { ...l, propuesta: { accion: 'calzar', con } }
    // 2) Pago a proveedor que nadie registró, con su factura ya cargada: registrar el pago contra ella.
    const pagadas = l.monto < 0 ? facturasDelPago(l, facturas, usadas) : null
    if (pagadas) {
      for (const f of pagadas) usadas.add(f.id)
      return { ...l, propuesta: { accion: 'pago_proveedor', proveedorId: pagadas[0].proveedorId, proveedor: pagadas[0].proveedor,
        facturas: pagadas.map(({ id, numero, saldo }) => ({ id, numero, saldo })) } }
    }
    // 3) Lo que la administradora ya indicó para un renglón con este mismo texto.
    const regla = l.monto < 0 ? aprendido.get(patron(l.detalle)) : null
    if (regla) return { ...l, propuesta: { accion: 'gasto_cuenta', cuentaId: regla.cuentaId, cuenta: regla.cuenta, ...(regla.origen === 'ia' && { origen: 'ia' }) } }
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
  // Con la factura cargada y el monto exacto ya habría propuesta (facturasDelPago).
  const suyas = facturas.filter((x) => nombra(x.proveedor, linea.detalle))
  return suyas.length ? `${suyas[0].proveedor} tiene ${suyas.length} facturas por pagar en Zoho, pero ninguna combinación suma este monto: falta cargar la factura de este pago`
    : 'No hay pago ni factura de proveedor por este monto en Zoho: falta cargar la factura'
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
  if (p?.accion === 'pago_proveedor') {
    // Zoho crea el pago, lo aplica completo a cada factura y deja el renglón registrado.
    return consultar(orgId, `${base}/categorize/vendorpayments`, {}, refreshToken, {
      vendor_id: p.proveedorId, bills: p.facturas.map((f) => ({ bill_id: f.id, amount_applied: f.saldo })),
      paid_through_account_id: accountId, date: linea.fecha, amount: Math.abs(linea.monto),
      description: linea.detalle, ...(linea.referencia && { reference_number: linea.referencia }),
    })
  }
  if (p?.accion === 'gasto_cuenta') {
    // Gasto en la cuenta contable que indicó la administradora (ahora o en un renglón igual anterior).
    return consultar(orgId, `${base}/categorize/expenses`, {}, refreshToken, {
      account_id: p.cuentaId, paid_through_account_id: accountId, date: linea.fecha, amount: Math.abs(linea.monto),
      description: linea.detalle, ...(linea.referencia && { reference_number: linea.referencia }),
    })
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

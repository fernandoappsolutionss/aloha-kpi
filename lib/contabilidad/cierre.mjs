// Cierre mensual (actividades 10, 11 y 13 de contabilidad): cuentas puras sobre lo que
// entregan Zoho y el extracto del banco. Nada de aquí lee ni escribe en ningún lado.
import { sinTildes, centavos } from './cruce.mjs'

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100
const dos = (n) => String(n).padStart(2, '0')

export const MES = /^\d{4}-(0[1-9]|1[0-2])$/
export function rangoMes(mes) {
  const [a, m] = mes.split('-').map(Number)
  return { desde: `${mes}-01`, hasta: `${mes}-${dos(new Date(Date.UTC(a, m, 0)).getUTCDate())}` }
}
export function mesAnterior(mes) {
  const [a, m] = mes.split('-').map(Number)
  return m === 1 ? `${a - 1}-12` : `${a}-${dos(m - 1)}`
}

// Informe de Zoho (estado de resultados o balance) → filas para la pantalla.
// Zoho lo entrega como árbol: secciones, grupos y cuentas. La sección va al final de lo suyo,
// como total («Beneficio bruto», «Activos»).
export function filas(arbol) {
  const out = []
  const bajar = (nodo, nivel) => {
    const vistas = new Set()
    for (const h of nodo.account_transactions || []) {
      if (!h.account_id) { out.push({ nivel, nombre: String(h.name || ''), total: r2(h.total), grupo: true }); bajar(h, nivel + 1); continue }
      // Una cuenta con subcuentas viene dos veces (encabezado y pie), con sus subcuentas al lado
      // (depth > 0); su saldo completo está en total_sub_account.
      if (h.depth > 0 || vistas.has(h.account_id)) continue
      vistas.add(h.account_id)
      const total = r2(h.is_child_present ? h.total_sub_account : h.total)
      if (total) out.push({ nivel, nombre: String(h.name || ''), total })
    }
  }
  for (const s of arbol) { bajar(s, 1); out.push({ nivel: 0, nombre: String(s.name || ''), total: r2(s.total), grupo: true }) }
  return out
}

// Saldo en libros de una cuenta, tal como sale en el balance de Zoho. null = la cuenta no aparece.
export function saldoCuenta(arbol, accountId) {
  for (const n of arbol || []) {
    if (n.account_id && String(n.account_id) === String(accountId)) return r2(n.total)
    const dentro = saldoCuenta(n.account_transactions, accountId)
    if (dentro !== null) return dentro
  }
  return null
}

// Saldo del banco a una fecha: se parte del último saldo conocido del extracto (base, al cierre
// de base_fecha) y se camina con los movimientos hacia adelante o hacia atrás.
export function saldoBancoAl(cuenta, movimientos, fecha) {
  if (cuenta.base == null || !cuenta.base_fecha) return null
  const suma = (desde, hasta) => movimientos.filter((m) => m.fecha > desde && m.fecha <= hasta).reduce((s, m) => s + Number(m.monto), 0)
  return r2(fecha >= cuenta.base_fecha ? cuenta.base + suma(cuenta.base_fecha, fecha) : cuenta.base - suma(fecha, cuenta.base_fecha))
}

// Saldo del banco al último día que KPI conoce de una cuenta de caja (listarCuentas): el último saldo
// del extracto más lo que se movió después. Sin saldo del banco no hay con qué conciliar.
export function saldoBancoHoy(cuenta) {
  const fecha = [cuenta.base_fecha, cuenta.ultimo_movimiento].filter(Boolean).sort().at(-1) || null
  return cuenta.base == null || !fecha ? { fecha, saldo: null } : { fecha, saldo: r2(cuenta.base + (Number(cuenta.posterior) || 0)) }
}

// Banco = libros + lo que el banco tiene y Zoho no − lo que Zoho tiene y el banco no.
// Lo que las partidas del mes no explican viene de meses anteriores o de un extracto incompleto.
export function conciliacion({ saldoBanco, saldoLibros, bancoSinZoho, zohoSinBanco }) {
  if (saldoBanco == null || saldoLibros == null) return { saldoBanco, saldoLibros, diferencia: null, delMes: null, porExplicar: null }
  const suma = (l) => l.reduce((s, x) => s + Number(x.monto), 0)
  const diferencia = r2(saldoBanco - saldoLibros)
  const delMes = r2(suma(bancoSinZoho) - suma(zohoSinBanco))
  return { saldoBanco, saldoLibros, diferencia, delMes, porExplicar: r2(diferencia - delMes) }
}

// La depreciación se registra con asientos manuales que se repiten cada mes. Se muestran los
// del mes y se avisa de los que el mes anterior sí se hicieron y este no.
const ES_DEPRECIACION = /DEPREC|AMORTIZ/
export function depreciacion(delMes, delAnterior) {
  const es = (a) => ES_DEPRECIACION.test(sinTildes(a.nota))
  const asientos = delMes.filter(es).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const hechos = new Set(asientos.map((a) => sinTildes(a.nota)))
  return {
    asientos, total: r2(asientos.reduce((s, a) => s + a.total, 0)),
    faltan: delAnterior.filter((a) => es(a) && !hechos.has(sinTildes(a.nota))).map(({ id, nota, total }) => ({ id, nota, total })),
  }
}

// Cuerpo para crear en Zoho el mismo asiento del mes anterior con otra fecha: mismas cuentas, montos y nota.
// Lanza (con `detalle` legible) si el asiento modelo no cuadra: así nunca se manda a Zoho algo a medias.
export function copiaAsiento(modelo, fecha) {
  const lineas = (modelo?.line_items || []).map((l) => ({
    account_id: String(l.account_id || ''), debit_or_credit: l.debit_or_credit, amount: Number(l.amount),
    ...(l.description && { description: l.description }), ...(l.customer_id && { customer_id: l.customer_id }),
    ...(l.tax_id && { tax_id: l.tax_id }), ...(l.location_id && { location_id: l.location_id }),
    ...(l.tags?.length && { tags: l.tags.map(({ tag_id, tag_option_id }) => ({ tag_id, tag_option_id })) }),
  }))
  const lado = (x) => lineas.filter((l) => l.debit_or_credit === x).reduce((s, l) => s + centavos(l.amount), 0)
  const completo = lineas.length >= 2 && lineas.every((l) => l.account_id && l.amount > 0 && ['debit', 'credit'].includes(l.debit_or_credit))
  if (!completo || lado('debit') !== lado('credit') || !String(modelo?.notes || '').trim()) {
    throw Object.assign(new Error('asiento modelo incompleto'), { detalle: 'El asiento del mes anterior no se pudo leer completo. Regístralo directamente en Zoho.' })
  }
  return { journal_date: fecha, notes: modelo.notes, ...(modelo.location_id && { location_id: modelo.location_id }), line_items: lineas }
}

// Lo que queda sin resolver de una empresa al cerrar el mes. No impide cerrar: queda escrito en el cierre.
export function pendientes(e, hasta) {
  const lista = []
  for (const b of e.bancos) {
    if (b.extractoHasta < hasta) lista.push(`${b.nombre}: falta cargar el extracto hasta fin de mes`)
    if (b.diferencia === null) lista.push(`${b.nombre}: sin saldo para comparar`)
    else if (Math.abs(b.porExplicar) >= 0.01) lista.push(`${b.nombre}: diferencia por explicar de ${b.porExplicar.toFixed(2)}`)
  }
  for (const a of e.depreciacion.faltan) lista.push(`Sin registrar este mes: ${a.nota}`)
  return lista
}

// La foto que se guarda al cerrar: los informes tal como estaban ese día, sin las partidas de detalle.
export const foto = (e, hasta) => ({
  resultados: e.resultados, balance: e.balance, depreciacion: e.depreciacion.total, pendientes: pendientes(e, hasta),
  bancos: e.bancos.map(({ nombre, saldoBanco, saldoLibros, diferencia, porExplicar }) => ({ nombre, saldoBanco, saldoLibros, diferencia, porExplicar })),
})
// Zoho deja corregir meses pasados: si los informes de hoy ya no son los de la foto, hay que mirarlo.
export const cambioDesdeCierre = (e, guardado) => JSON.stringify([e.resultados, e.balance]) !== JSON.stringify([guardado.resultados, guardado.balance])

// Cruce diario banco ↔ Zoho Books de UNA cuenta bancaria. Módulo puro.
//   banco: líneas del extracto que ya guarda caja  [{ id, fecha, monto, memo }]  (monto + entra, − sale)
//   zoho:  lo que Zoho tiene en esa cuenta         (GET /banktransactions, sin tocar)
// Devuelve solo lo que NO calza: es lo que una persona tiene que mirar.

const DIA_MS = 86400000
const dias = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DIA_MS)
export const centavos = (n) => Math.round(Math.abs(Number(n) || 0) * 100)
export const sinTildes = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()

// El banco deposita en un solo renglón lo que en Zoho son varios pagos de clientes:
// la liquidación diaria de tarjetas (St. Georges) y el depósito diario de Yappy (Banco General).
export const esLote = (memo) => /^REMISION\b|^DEPOSITO YAPPY\b/.test(sinTildes(memo).trim())

// Zoho ya trae en la misma lista los renglones del extracto que alguien subió y aún
// no tienen asiento ('uncategorized') y los que descartó ('excluded'): no son libros.
const FUERA_DE_LIBROS = new Set(['uncategorized', 'excluded'])

export function normalizarZoho(t) {
  // En el libro de una cuenta bancaria, débito = entra dinero.
  const signo = String(t?.debit_or_credit || '').toLowerCase() === 'debit' ? 1 : -1
  return {
    id: String(t?.transaction_id ?? ''),
    fecha: String(t?.date || '').slice(0, 10),
    monto: signo * centavos(t?.amount) / 100,
    tipo: String(t?.transaction_type || ''),
    estado: String(t?.status || ''),
    nombre: String(t?.payee || '').trim(),
    referencia: String(t?.reference_number || '').trim(),
    detalle: String(t?.description || '').replace(/\s+/g, ' ').trim(),
    cuenta: String(t?.offset_account_name || '').trim(),
  }
}

// Cuántas palabras del nombre en Zoho aparecen en el detalle del banco: desempata
// entre varios pagos del mismo monto (hay muchas mensualidades iguales).
export function parecido(nombre, memo) {
  const texto = sinTildes(memo)
  return sinTildes(nombre).split(/[^A-Z0-9]+/).filter((p) => p.length >= 3 && texto.includes(p)).length
}

// Subconjunto de `items` (centavos) que suma exactamente `meta`; null si no hay.
// Recorre en orden, así que prefiere los más antiguos.
export function subconjunto(items, meta) {
  // shortcut: tabla de meta+1 casillas; con lotes de más de $50.000 o 400 pagos en la ventana, no se intenta.
  if (meta <= 0 || meta > 5_000_000 || items.length > 400) return null
  const quien = new Int16Array(meta + 1).fill(-1)
  quien[0] = -2
  for (let i = 0; i < items.length && quien[meta] === -1; i++) {
    const c = items[i]
    if (c <= 0) continue
    for (let s = meta; s >= c; s--) if (quien[s] === -1 && quien[s - c] !== -1) quien[s] = i
  }
  if (quien[meta] === -1) return null
  const elegidos = []
  for (let s = meta; s > 0; s -= items[quien[s]]) elegidos.push(quien[s])
  return elegidos
}

export function cruzar(banco, zoho, { desde, tolerancia = 3, ventanaLote = 5, gracia = 2, holgura = 0 } = {}) {
  const libros = zoho.map(normalizarZoho).filter((z) => z.id && z.fecha && !FUERA_DE_LIBROS.has(z.estado))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
  const lineas = banco.map((b) => ({ ...b, monto: Number(b.monto) })).sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.id).localeCompare(String(b.id), 'en', { numeric: true }))
  const usado = new Set()
  const calzado = new Set()
  const calces = [] // qué registros de Zoho respaldan cada renglón del banco
  const libre = (z, l) => !usado.has(z.id) && Math.sign(z.monto) === Math.sign(l.monto)

  // 1) Uno a uno: mismo monto, misma dirección, pocos días de diferencia.
  const unoAUno = (maxDias) => {
    for (const l of lineas) {
      if (calzado.has(l.id) || esLote(l.memo)) continue
      const candidatos = libros.filter((z) => libre(z, l) && centavos(z.monto) === centavos(l.monto) && Math.abs(dias(z.fecha, l.fecha)) <= maxDias)
      if (!candidatos.length) continue
      candidatos.sort((a, b) => parecido(b.nombre, l.memo) - parecido(a.nombre, l.memo) || Math.abs(dias(a.fecha, l.fecha)) - Math.abs(dias(b.fecha, l.fecha)))
      usado.add(candidatos[0].id)
      calzado.add(l.id)
      calces.push({ linea: l, zoho: [candidatos[0]] })
    }
  }
  unoAUno(tolerancia)

  // 2) Varios a uno: un renglón del banco contra varios registros de Zoho que suman lo mismo.
  //    Lotes: los pagos de los días previos. Lo demás (un pago que cubre dos facturas): mismos días que el uno a uno.
  for (const l of lineas) {
    if (calzado.has(l.id)) continue
    const [antes, despues] = esLote(l.memo) ? [ventanaLote, 1] : [tolerancia, tolerancia]
    const candidatos = libros.filter((z) => libre(z, l) && dias(l.fecha, z.fecha) <= antes && dias(z.fecha, l.fecha) <= despues)
    const elegidos = subconjunto(candidatos.map((z) => centavos(z.monto)), centavos(l.monto))
    if (!elegidos) continue
    for (const i of elegidos) usado.add(candidatos[i].id)
    calzado.add(l.id)
    calces.push({ linea: l, zoho: elegidos.map((i) => candidatos[i]) })
  }

  // 3) Solo si se pide (el cierre del mes): lo que quedó suelto, uno a uno con más días. Un pago que
  //    Zoho registró varios días después de salir del banco es el mismo pago, no dos partidas.
  if (holgura > tolerancia) unoAUno(holgura)

  const hasta = lineas.at(-1)?.fecha || null
  const enRango = (f) => !desde || f >= desde
  const bancoSinZoho = lineas.filter((l) => !calzado.has(l.id) && enRango(l.fecha))
  // Lo registrado en Zoho después del último día del extracto (o en sus últimos días:
  // tarjetas y Yappy tardan en caer) todavía no se puede juzgar.
  const sueltos = libros.filter((z) => !usado.has(z.id) && enRango(z.fecha))
  const juzgable = (z) => hasta && dias(hasta, z.fecha) >= gracia
  return {
    hasta,
    calzados: calzado.size,
    calces,
    bancoSinZoho,
    zohoSinBanco: sueltos.filter(juzgable),
    enTransito: sueltos.filter((z) => !juzgable(z)).length,
    // En libros y aún no en el extracto: no es una diferencia, pero sí separa el saldo del banco del de Zoho.
    zohoEnTransito: sueltos.filter((z) => !juzgable(z)),
  }
}

// A qué actividad diaria pertenece cada pendiente (texto para la pantalla).
export function motivo(p) {
  if ('memo' in p && esLote(p.memo)) return 'Depósito de varios pagos: lo registrado en Zoho esos días no suma este monto'
  if ('memo' in p) return p.monto > 0 ? 'Entró al banco y no está registrado en Zoho' : 'Salió del banco y no está registrado en Zoho'
  if (p.tipo === 'customer_payment') return 'Pago de cliente registrado en Zoho sin depósito en el banco'
  if (p.monto < 0) return 'Pago registrado en Zoho sin salida del banco'
  return 'Ingreso registrado en Zoho sin depósito en el banco'
}

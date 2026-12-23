// Planilla quincenal (actividades 4 a 7 de Servatec): borrador armado con las novedades que la
// administradora manda cada quincena. Sirve para compararlo con la planilla de Servatec; no es una orden de pago.
const r2 = (n) => Math.round(n * 100) / 100

// Descuentos de ley al colaborador sobre el salario base (Ley 51 de 2005; Código Fiscal, art. 700).
// Al décimo se le descuenta el 7,25 % de seguro social y no lleva seguro educativo.
export const TASAS = Object.freeze({ seguroSocial: 0.0975, seguroSocialDecimo: 0.0725, seguroEducativo: 0.0125, rentaExenta: 11000, rentaTramo: 50000 })

// Renta del año sobre 13 salarios (12 meses y el décimo). Cada pago retiene su parte: una quincena, 1/26; una partida del décimo, 1/39.
const impuestoAnual = (salarioMensual) => {
  const anual = salarioMensual * 13
  return anual <= TASAS.rentaExenta ? 0 : anual <= TASAS.rentaTramo ? (anual - TASAS.rentaExenta) * 0.15 : 5850 + (anual - TASAS.rentaTramo) * 0.25
}
export const rentaQuincenal = (salarioMensual) => r2(impuestoAnual(salarioMensual) / 26)

// «PRÉSTAMO … QUINCENAL 55.25$» → 55.25. «NO» o vacío → 0. Con texto y sin monto legible → null: hay que mirarlo.
export function montoDescuento(texto) {
  const t = String(texto || '').trim()
  if (!t || /^no$/i.test(t)) return 0
  const montos = t.match(/\d+[.,]\d{2}(?!\d)/g)
  return montos ? Number(montos.at(-1).replace(',', '.')) : null
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const MES = '(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*\\.?'
// «7-19 dic», «del 7 al 19 de diciembre», «28 dic - 10 ene», «3 dic», «7-19» (del mes de la quincena).
const FECHAS = new RegExp(`^(?:del?\\s+|el\\s+)?(\\d{1,2})(?:\\s*(?:de\\s+)?${MES})?(?:\\s*(?:-|–|al?|hasta(?:\\s+el)?)\\s*(\\d{1,2})(?:\\s*(?:de\\s+)?${MES})?)?$`)
const TIPOS = [[/^vacaciones?\b/, 'vacaciones'], [/^(?:incapacidad|licencia por enfermedad)\b/, 'incapacidad']]
const plano = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const nMes = (t) => (t ? MESES.findIndex((m) => m.startsWith(t === 'set' ? 'sep' : t)) + 1 : 0)

// La planilla cuenta meses de 30 días: el día 31 y el último de febrero son el 30. Así dos quincenas suman siempre un salario.
const mesAbs = (p) => p.anio * 12 + p.mes - 1
const dia = (m, d) => m * 30 + (d >= new Date(Math.floor(m / 12), (m % 12) + 1, 0).getDate() ? 30 : d)
const diasDe = (p) => ({ a: mesAbs(p) * 30 + (p.quincena === 1 ? 1 : 16), b: mesAbs(p) * 30 + (p.quincena === 1 ? 15 : 30) })
// La partida del décimo se paga con la primera quincena de abril, agosto y diciembre (Decreto de Gabinete 221 de 1971).
export const esDecimo = (p) => p?.quincena === 1 && [4, 8, 12].includes(p.mes)

// Lo que KPI entiende de la columna «Novedad»: vacaciones e incapacidades con sus fechas, y el décimo.
// Lo que no entiende vuelve en `resto` tal como vino, para que alguien lo mire.
export function leerNovedad(texto, periodo) {
  const rangos = [], resto = []
  for (const original of String(texto || '').split(';').map((x) => x.trim()).filter(Boolean)) {
    const t = plano(original)
    if (periodo && /^decimo( tercer mes)?$/.test(t) && esDecimo(periodo)) continue
    const tipo = periodo && TIPOS.find(([re]) => re.test(t))
    const css = /\b(css|subsidio)\b/.test(t)
    const m = tipo && FECHAS.exec(t.replace(tipo[0], '').replace(/\b(?:(?:de|por) (?:la )?)?(?:css|subsidio)\b/, '').replace(/[:,]/g, ' ').trim())
    const [d1, d2] = m ? [Number(m[1]), Number(m[3] || m[1])] : []
    if (!m || d1 < 1 || d1 > 31 || d2 < 1 || d2 > 31) { resto.push(original); continue }
    const P = mesAbs(periodo), m1 = nMes(m[2]), m2 = nMes(m[4])
    // Sin año en el texto: el mes nombrado es el más cercano a la quincena.
    const cerca = (mes) => [-1, 0, 1].map((k) => (periodo.anio + k) * 12 + mes - 1).sort((x, y) => Math.abs(x - P) - Math.abs(y - P))[0]
    const fin = m2 ? cerca(m2) : (m1 ? cerca(m1) : P) + (d2 >= d1 ? 0 : 1)
    const inicio = m1 ? (m2 ? fin - ((fin - m1 + 1) % 12 + 12) % 12 : cerca(m1)) : fin - (d1 <= d2 ? 0 : 1)
    const r = { tipo: tipo[1], css: tipo[1] === 'incapacidad' && css, desde: dia(inicio, d1), hasta: dia(fin, d2), texto: original }
    if (r.desde > r.hasta || r.hasta - r.desde >= 60) resto.push(original); else rangos.push(r)
  }
  return { rangos, resto }
}

const plural = (n) => `${n} ${n === 1 ? 'día' : 'días'}`

// Lo que le toca a una persona en la quincena. Sin `periodo` no puede ubicar las fechas y deja todas las novedades por revisar.
// Vacaciones (art. 54 del Código de Trabajo): se pagan completas por adelantado en la quincena en que se avisan, y los días
// de descanso no se vuelven a pagar. Incapacidad (art. 200): la paga la empresa mientras dure el fondo; con «CSS», no se paga.
// shortcut: la vacación se paga al salario de hoy; la ley pide el promedio de once meses si es mayor (bonos, comisiones).
// shortcut: KPI no lleva el saldo de vacaciones ni el del fondo de incapacidad; se añade cuando guarde la fecha de ingreso.
export function borrador(c, periodo) {
  const descuento = montoDescuento(c.descuento)
  const { rangos, resto: porRevisar } = leerNovedad(c.novedad, periodo)
  const notas = []
  let trabajados = 15, vacPagar = 0
  if (periodo) {
    const q = diasDe(periodo), previos = c.arrastre || []
    const nuevos = rangos.filter((r) => !previos.some((p) => p.tipo === r.tipo && p.css === r.css && p.desde === r.desde && p.hasta === r.hasta))
    const enQuincena = (f) => Math.min(15, [...previos, ...nuevos].filter(f).reduce((t, r) => t + Math.max(0, Math.min(r.hasta, q.b) - Math.max(r.desde, q.a) + 1), 0))
    const vac = enQuincena((r) => r.tipo === 'vacaciones'), css = enQuincena((r) => r.css), fondo = enQuincena((r) => r.tipo === 'incapacidad' && !r.css)
    trabajados = Math.max(0, 15 - vac - css)
    vacPagar = nuevos.filter((r) => r.tipo === 'vacaciones').reduce((t, r) => t + Math.max(0, r.hasta - Math.max(r.desde, q.a) + 1), 0)
    if (vac || vacPagar) notas.push(`Vacaciones: ${plural(vac)} en esta quincena; ${vacPagar ? `se pagan ${plural(vacPagar)} por adelantado` : 'ya se pagaron por adelantado'}`)
    if (css) notas.push(`Incapacidad: ${plural(css)} que paga la CSS y no van en esta planilla`)
    if (fondo) porRevisar.push(`Incapacidad: ${plural(fondo)} que paga la empresa del fondo de 18 días al año. Si ya lo agotó, escribe «Incapacidad CSS» con las fechas`)
    for (const r of nuevos) if (r.desde < q.a) porRevisar.push(`«${r.texto}» empezó en una quincena anterior y KPI no lo tenía: revisa esos días`)
  }
  const trabajado = r2(c.salario / 2 * trabajados / 15), vacaciones = r2(c.salario / 2 * vacPagar / 15)
  const bruto = r2(trabajado + vacaciones)
  let decimo = 0
  if (esDecimo(periodo)) {
    const desde = MESES[(periodo.mes + 7) % 12]
    if (c.decimoBase !== undefined) { decimo = r2((c.decimoBase + bruto) / 12); notas.push(`Décimo: partida sobre lo ganado del 16 de ${desde} al 15 de ${MESES[periodo.mes - 1]}`) }
    else { decimo = r2(c.salario / 3); porRevisar.push(`Décimo de referencia (un tercio del salario): KPI no tiene las ocho quincenas del periodo. Ajústalo si entró o cambió de salario después del 16 de ${desde}`) }
  }
  const l = {
    trabajado, vacaciones, bruto, decimo, bono: c.bono || 0,
    seguroSocial: r2(bruto * TASAS.seguroSocial + decimo * TASAS.seguroSocialDecimo), seguroEducativo: r2(bruto * TASAS.seguroEducativo),
    renta: c.salario > 0 ? r2(impuestoAnual(c.salario) / (13 * c.salario) * (bruto + decimo)) : 0, descuento: descuento ?? 0,
  }
  if (descuento === null) porRevisar.push('Descuento directo sin monto legible')
  const neto = r2(l.bruto + l.decimo + l.bono - l.seguroSocial - l.seguroEducativo - l.renta - l.descuento)
  if (neto < 0) porRevisar.push('El neto queda en negativo: revisa los descuentos de esta quincena')
  return { ...l, neto, notas, porRevisar }
}

// Añade a cada persona lo que KPI ya sabe por las quincenas anteriores (`anteriores`: [{ anio, mes, quincena, datos }], la más
// reciente primero): las vacaciones e incapacidades ya avisadas y, si toca décimo y están las siete quincenas previas, lo ganado en ellas.
export function conHistoria(datos, periodo, anteriores = []) {
  const n = (p) => mesAbs(p) * 2 + p.quincena
  const mismo = (q, c) => (q.datos?.colaboradores || []).find((p) => (p.cedula || p.nombre) === (c.cedula || c.nombre))
  const arrastre = (c, previas) => previas.flatMap((q) => { const p = mismo(q, c); return p ? leerNovedad(p.novedad, q).rangos : [] })
  const periodoCompleto = esDecimo(periodo) && anteriores.length >= 7 && anteriores.slice(0, 7).every((q, i) => n(q) === n(periodo) - 1 - i)
  return {
    ...datos, periodo,
    colaboradores: (datos?.colaboradores || []).map((c) => ({
      ...c, arrastre: arrastre(c, anteriores),
      ...(periodoCompleto && { decimoBase: r2(anteriores.slice(0, 7).reduce((t, q, i) => { const p = mismo(q, c); return p ? t + borrador({ ...p, arrastre: arrastre(p, anteriores.slice(i + 1)) }, q).bruto : t }, 0)) }),
    })),
  }
}

// La empresa que pone el dinero. El Excel la escribe de varias formas («ALTAVIA GRUOP», «V&A SOLUCIONES Integrales»).
export const fuente = (texto) => /altavia/i.test(texto) ? 'Altavia' : /f\s*&\s*f/i.test(texto) ? 'F&F' : /v\s*&\s*a/i.test(texto) ? 'V&A' : String(texto || '').trim() || 'Sin fuente'

// V&A Soluciones Integrales (Condado del Rey) no se lleva en KPI: su personal viene en el mismo Excel y queda fuera.
// Una fuente vacía o desconocida sí se muestra: así nadie de F&F o Altavia desaparece por un error al escribirla.
export const fueraDeKpi = (p) => fuente(p.fuente) === 'V&A'

// Lo que se muestra en pantalla, por empresa que paga. A propósito no lleva cédula ni cuenta de banco: no hacen falta para revisar.
export function vistaPlanilla(datos) {
  const grupos = new Map()
  const grupo = (f) => { if (!grupos.has(f)) grupos.set(f, { fuente: f, colaboradores: [], servicios: [] }); return grupos.get(f) }
  const propios = (lista) => (lista || []).filter((p) => !fueraDeKpi(p)) // también limpia quincenas guardadas antes de esta regla
  for (const c of propios(datos.colaboradores)) grupo(fuente(c.fuente)).colaboradores.push({ nombre: c.nombre, puesto: c.puesto, empresa: c.empresa, ...borrador(c, datos.periodo) })
  for (const s of propios(datos.servicios)) grupo(fuente(s.fuente)).servicios.push({ nombre: s.nombre, puesto: s.puesto, centro: s.centro, rutinas: s.rutinas, monto: s.monto })
  return [...grupos.values()].map((g) => {
    const suma = (k) => r2(g.colaboradores.reduce((t, c) => t + c[k], 0))
    return {
      ...g,
      totales: { trabajado: suma('trabajado'), vacaciones: suma('vacaciones'), bruto: suma('bruto'), decimo: suma('decimo'), bono: suma('bono'), seguroSocial: suma('seguroSocial'), seguroEducativo: suma('seguroEducativo'), renta: suma('renta'), descuento: suma('descuento'), neto: suma('neto'), servicios: r2(g.servicios.reduce((t, s) => t + s.monto, 0)) },
      porRevisar: g.colaboradores.filter((c) => c.porRevisar.length).length,
    }
  })
}

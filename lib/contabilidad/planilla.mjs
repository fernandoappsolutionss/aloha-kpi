// Planilla quincenal (actividades 4 a 7 de Servatec): borrador armado con las novedades que la
// administradora manda cada quincena. Sirve para compararlo con la planilla de Servatec; no es una orden de pago.
const r2 = (n) => Math.round(n * 100) / 100

// Descuentos de ley al colaborador sobre el salario base (Ley 51 de 2005; Código Fiscal, art. 700).
// Al décimo se le descuenta el 7,25 % de seguro social y no lleva seguro educativo.
export const TASAS = Object.freeze({ seguroSocial: 0.0975, seguroSocialDecimo: 0.0725, seguroEducativo: 0.0125, rentaExenta: 11000, rentaTramo: 50000 })

// Renta del año sobre 13 salarios (12 meses y el décimo), repartida en 26 pagos: la parte del décimo se retiene en el décimo.
export function rentaQuincenal(salarioMensual) {
  const anual = salarioMensual * 13
  const impuesto = anual <= TASAS.rentaExenta ? 0
    : anual <= TASAS.rentaTramo ? (anual - TASAS.rentaExenta) * 0.15
      : 5850 + (anual - TASAS.rentaTramo) * 0.25
  return r2(impuesto / 26)
}

// «PRÉSTAMO … QUINCENAL 55.25$» → 55.25. «NO» o vacío → 0. Con texto y sin monto legible → null: hay que mirarlo.
export function montoDescuento(texto) {
  const t = String(texto || '').trim()
  if (!t || /^no$/i.test(t)) return 0
  const montos = t.match(/\d+[.,]\d{2}(?!\d)/g)
  return montos ? Number(montos.at(-1).replace(',', '.')) : null
}

// shortcut: no calcula décimo, vacaciones, incapacidades ni la ley sobre el bono; esas novedades salen en porRevisar.
// Se completa cuando llegue una planilla calculada por Servatec con la que cuadrar al centavo.
export function borrador(c) {
  const bruto = r2(c.salario / 2)
  const descuento = montoDescuento(c.descuento)
  const l = { bruto, bono: c.bono || 0, seguroSocial: r2(bruto * TASAS.seguroSocial), seguroEducativo: r2(bruto * TASAS.seguroEducativo), renta: rentaQuincenal(c.salario), descuento: descuento ?? 0 }
  const porRevisar = String(c.novedad || '').split(';').map((x) => x.trim()).filter(Boolean)
  if (descuento === null) porRevisar.push('Descuento directo sin monto legible')
  return { ...l, neto: r2(l.bruto + l.bono - l.seguroSocial - l.seguroEducativo - l.renta - l.descuento), porRevisar }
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
  for (const c of propios(datos.colaboradores)) grupo(fuente(c.fuente)).colaboradores.push({ nombre: c.nombre, puesto: c.puesto, empresa: c.empresa, ...borrador(c) })
  for (const s of propios(datos.servicios)) grupo(fuente(s.fuente)).servicios.push({ nombre: s.nombre, puesto: s.puesto, centro: s.centro, rutinas: s.rutinas, monto: s.monto })
  return [...grupos.values()].map((g) => {
    const suma = (k) => r2(g.colaboradores.reduce((t, c) => t + c[k], 0))
    return {
      ...g,
      totales: { bruto: suma('bruto'), bono: suma('bono'), seguroSocial: suma('seguroSocial'), seguroEducativo: suma('seguroEducativo'), renta: suma('renta'), descuento: suma('descuento'), neto: suma('neto'), servicios: r2(g.servicios.reduce((t, s) => t + s.monto, 0)) },
      porRevisar: g.colaboradores.filter((c) => c.porRevisar.length).length,
    }
  })
}

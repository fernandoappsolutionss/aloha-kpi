// SIPE de la CSS e Informe 03 de la DGI (actividades 8 y 12 de Servatec): lo que ganó cada persona en el mes
// y la renta retenida, por la empresa que la tiene en planilla. KPI no presenta nada: son los números que se
// pasan al Excel que entrega cada portal (SIPE: «Exportar planilla»; e-Tax 2.0: «Descargar formulario»).
import { borrador, fueraDeKpi } from './planilla.mjs'

const r2 = (n) => Math.round(n * 100) / 100
// Meses en que se paga una partida del décimo: 15 de abril, de agosto y de diciembre.
const MESES_DECIMO = [4, 8, 12]

// `quincenas`: [{ quincena: 1 | 2, datos }] con las que haya subidas de ese mes; `datos.periodo` ubica las fechas de las novedades.
// El sueldo incluye las vacaciones pagadas; el décimo y su renta salen de la primera quincena de abril, agosto y diciembre.
// shortcut: las horas extra no se calculan; se añaden cuando el Excel de novedades las traiga con su monto.
export function resumenMensual(mes, quincenas) {
  const conDecimo = MESES_DECIMO.includes(mes)
  const grupos = new Map()
  for (const { datos } of quincenas) {
    for (const c of (datos?.colaboradores || []).filter((p) => !fueraDeKpi(p))) {
      const empresa = String(c.empresa || '').trim().toUpperCase() || 'SIN EMPRESA'
      if (!grupos.has(empresa)) grupos.set(empresa, new Map())
      const personas = grupos.get(empresa)
      const id = c.cedula || c.nombre
      const p = personas.get(id) || { cedula: c.cedula || '', nombre: c.nombre, sueldo: 0, bonificaciones: 0, decimo: 0, renta: 0, porRevisar: [] }
      const b = borrador(c, datos.periodo)
      p.sueldo = r2(p.sueldo + b.bruto)
      p.bonificaciones = r2(p.bonificaciones + b.bono)
      p.renta = r2(p.renta + b.renta)
      p.decimo = r2(p.decimo + b.decimo)
      p.porRevisar = [...new Set([...p.porRevisar, ...b.porRevisar])]
      personas.set(id, p)
    }
  }
  const empleadores = [...grupos].map(([empresa, mapa]) => {
    const personas = [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre))
    const suma = (k) => r2(personas.reduce((t, p) => t + p[k], 0))
    return { empresa, personas, totales: { sueldo: suma('sueldo'), bonificaciones: suma('bonificaciones'), decimo: suma('decimo'), renta: suma('renta') } }
  })
  const cargadas = quincenas.map((q) => q.quincena).sort()
  // V&A no se guarda en KPI: si alguien de V&A está en la misma planilla, hay que añadirlo a mano en el portal.
  return { quincenas: cargadas, completo: cargadas.length === 2, conDecimo, fuera: Math.max(0, ...quincenas.map((q) => q.datos?.fuera || 0)), empleadores }
}

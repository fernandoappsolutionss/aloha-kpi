// Paquete anual (actividades 16 y 17 de contabilidad): lo que el contador necesita para la renta y los
// ingresos del año por centro para la declaración municipal. Cuentas puras: nada de aquí lee ni escribe.
import { clasificarCentro } from '../zoho-cobranza.mjs'
import { rangoMes } from './cierre.mjs'

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100
const dos = (n) => String(n).padStart(2, '0')

export const ANIO = /^20\d{2}$/

// Del 1 de enero al 31 de diciembre. El año en curso se corta hoy y sus cifras son parciales.
export function rangoAnual(anio, hoy) {
  const fin = `${anio}-12-31`
  return { desde: `${anio}-01-01`, hasta: fin < hoy ? fin : hoy, parcial: fin >= hoy }
}

// Los meses del año hasta el corte, para pedir las facturas a Zoho de mes en mes.
export function mesesHasta(anio, hasta) {
  return Array.from({ length: Number(hasta.slice(5, 7)) }, (_, i) => {
    const r = rangoMes(`${anio}-${dos(i + 1)}`)
    return { desde: r.desde, hasta: r.hasta < hasta ? r.hasta : hasta }
  })
}

// Los doce meses con lo que se guardó al cerrarlos en Cierre mensual (`cierres`: filas de una empresa).
// La conciliación bancaria de fin de año es la del cierre de diciembre; sin ese cierre no hay.
export function resumenCierres(anio, cierres, hoy) {
  const mesHoy = hoy.slice(0, 7)
  const meses = Array.from({ length: 12 }, (_, i) => {
    const mes = `${anio}-${dos(i + 1)}`
    const c = cierres.find((x) => x.mes === mes)
    if (c) return { mes, estado: 'cerrado', quien: c.quien, dia: c.dia, depreciacion: r2(c.datos?.depreciacion), pendientes: c.datos?.pendientes || [] }
    return { mes, estado: mes < mesHoy ? 'sin_cerrar' : mes === mesHoy ? 'en_curso' : 'futuro' }
  })
  return {
    meses,
    sinCerrar: meses.filter((m) => m.estado === 'sin_cerrar').length,
    depreciacion: r2(meses.reduce((s, m) => s + (m.depreciacion || 0), 0)),
    bancos: cierres.find((x) => x.mes === `${anio}-12`)?.datos?.bancos || null,
  }
}

// Lo facturado entre dos fechas, por centro. `facturas` es la lista de Zoho (sin el detalle de artículos):
// el centro sale de la referencia o del vendedor, y lo que no se identifica queda aparte, sin repartirlo.
// shortcut: no resta notas de crédito (KPI no tiene ese permiso en Zoho); se comparan contra el estado de resultados.
export function ingresosPorCentro(org, facturas, desde, hasta) {
  const centros = org.centros.map(({ centroId, nombre }) => ({ centroId, nombre, facturas: 0, total: 0 }))
  const sinCentro = { facturas: 0, total: 0 }
  for (const f of facturas) {
    const fecha = String(f.date || '').slice(0, 10)
    // El rango se vuelve a aplicar aquí: Zoho ha ignorado filtros de fecha en otras listas.
    if (['void', 'draft'].includes(f.status) || fecha < desde || fecha > hasta) continue
    const monto = Number(f.total)
    if (f.total == null || !Number.isFinite(monto)) throw new Error(`Zoho org ${org.orgId}: factura sin monto`)
    const centroId = clasificarCentro(org, f)
    const destino = centros.find((c) => c.centroId === centroId) || sinCentro
    destino.facturas++
    destino.total = r2(destino.total + monto)
  }
  return { centros, sinCentro, total: r2(centros.reduce((s, c) => s + c.total, sinCentro.total)) }
}

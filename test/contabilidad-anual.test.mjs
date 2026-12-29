import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ANIO, rangoAnual, resumenCierres, ingresosPorCentro, mesesHasta } from '../lib/contabilidad/anual.mjs'
import { ORGS_ZOHO } from '../lib/zoho-cobranza.mjs'

const leer = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')

test('el año va de enero a diciembre; el que está en curso se corta hoy y queda como parcial', () => {
  assert.deepEqual(rangoAnual('2025', '2026-12-29'), { desde: '2025-01-01', hasta: '2025-12-31', parcial: false })
  assert.deepEqual(rangoAnual('2026', '2026-12-29'), { desde: '2026-01-01', hasta: '2026-12-29', parcial: true })
  assert.deepEqual(rangoAnual('2026', '2026-12-31'), { desde: '2026-01-01', hasta: '2026-12-31', parcial: true }, 'el 31 todavía no cerró el día')
  assert.deepEqual(rangoAnual('2026', '2027-01-01'), { desde: '2026-01-01', hasta: '2026-12-31', parcial: false })
  for (const malo of ['26', '1999', '2026-12', '', "2026' OR 1=1"]) assert.equal(ANIO.test(malo), false, malo)
})

test('los meses que se piden a Zoho llegan hasta el corte, sin pasarse', () => {
  assert.deepEqual(mesesHasta('2026', '2026-03-10'), [
    { desde: '2026-01-01', hasta: '2026-01-31' }, { desde: '2026-02-01', hasta: '2026-02-28' }, { desde: '2026-03-01', hasta: '2026-03-10' }])
  assert.equal(mesesHasta('2025', '2025-12-31').length, 12)
})

const cierre = (mes, datos) => ({ mes, quien: 'Carmen', dia: '2026-12-02', datos })

test('cada mes dice si quedó cerrado, su depreciación y lo que se anotó pendiente', () => {
  const r = resumenCierres('2026', [
    cierre('2026-10', { depreciacion: 410.5, pendientes: [] }),
    cierre('2026-11', { depreciacion: 410.5, pendientes: ['Banco General: diferencia por explicar de 12.00'] }),
  ], '2026-12-29')
  assert.equal(r.meses.length, 12)
  assert.deepEqual(r.meses.map((m) => m.estado), [...Array(9).fill('sin_cerrar'), 'cerrado', 'cerrado', 'en_curso'])
  assert.deepEqual(r.meses[10], { mes: '2026-11', estado: 'cerrado', quien: 'Carmen', dia: '2026-12-02', depreciacion: 410.5, pendientes: ['Banco General: diferencia por explicar de 12.00'] })
  assert.equal(r.depreciacion, 821, 'suma solo los meses cerrados')
  assert.equal(r.sinCerrar, 9)
  assert.equal(r.bancos, null, 'sin diciembre cerrado no hay conciliación de fin de año')
})

test('la conciliación de fin de año sale del cierre de diciembre, y un año futuro no cuenta meses sin cerrar', () => {
  const bancos = [{ nombre: 'Banco General', saldoBanco: 100, saldoLibros: 90, diferencia: 10, porExplicar: 0 }]
  const r = resumenCierres('2026', [cierre('2026-12', { depreciacion: 5, pendientes: [], bancos })], '2027-01-15')
  assert.deepEqual(r.bancos, bancos)
  assert.equal(r.sinCerrar, 11)
  assert.deepEqual(resumenCierres('2027', [], '2027-01-15').meses.map((m) => m.estado), ['en_curso', ...Array(11).fill('futuro')])
  assert.equal(resumenCierres('2027', [], '2027-01-15').sinCerrar, 0)
})

const FF = ORGS_ZOHO.find((o) => o.orgId === '667522360')
const fac = (date, total, reference_number, status = 'paid') => ({ date, total, reference_number, status })

test('lo facturado se reparte por centro; lo que no se identifica queda aparte, a la vista', () => {
  const r = ingresosPorCentro(FF, [
    fac('2026-01-05', 100.1, 'Calle50-Kids-01'), fac('2026-06-30', 200.2, 'Calle50-Tiny-02', 'overdue'),
    fac('2026-03-01', 50, 'David-1Tiny'), fac('2026-04-01', 75.25, ''), fac('2026-04-02', 10, 'Calle50 y David'),
  ], '2026-01-01', '2026-12-31')
  assert.deepEqual(r.centros, [
    { centroId: 5, nombre: 'DAVID', facturas: 1, total: 50 },
    { centroId: 3, nombre: 'CALLE 50', facturas: 2, total: 300.3 },
  ])
  assert.deepEqual(r.sinCentro, { facturas: 2, total: 85.25 }, 'sin referencia o con señal de dos centros')
  assert.equal(r.total, 435.55)
})

test('no cuentan las anuladas, los borradores ni las facturas de otro año, aunque Zoho las devuelva', () => {
  const r = ingresosPorCentro(FF, [
    fac('2026-02-01', 100, 'David-A'), fac('2026-02-01', 999, 'David-B', 'void'), fac('2026-02-01', 999, 'David-C', 'draft'),
    fac('2025-12-31', 999, 'David-D'), fac('2027-01-01', 999, 'David-E'),
  ], '2026-01-01', '2026-12-31')
  assert.equal(r.total, 100)
  assert.equal(r.centros[0].facturas, 1)
})

test('una factura sin monto legible detiene el cálculo en vez de sumar cero', () => {
  assert.throws(() => ingresosPorCentro(FF, [fac('2026-02-01', undefined, 'David-A')], '2026-01-01', '2026-12-31'), /sin monto/)
})

test('la pantalla y sus acciones: solo quien dirige la caja, con la empresa y el año validados', () => {
  const acciones = leer('app/actions/contabilidad.js')
  for (const nombre of ['getPaqueteAnual', 'getIngresosPorCentro']) {
    const cuerpo = acciones.slice(acciones.indexOf(`export async function ${nombre}(`)).split('\n}\n')[0]
    assert.match(cuerpo, /if \(!puedeDirigirCaja\(u\)\) return \{ error: 'No autorizado' \}/, nombre)
    assert.match(cuerpo, /ANIO\.test\(String\(anio\)\)/, nombre)
  }
  assert.match(acciones.slice(acciones.indexOf('export async function getIngresosPorCentro(')).split('\n}\n')[0], /Object\.hasOwn\(ORGS_EMPRESA, String\(empresa\)\)/)
  // Las facturas del año se leen mes por mes: necesita más tiempo que el resto de Contabilidad.
  assert.match(leer('app/dashboard/contabilidad/anual/layout.js'), /export const maxDuration = 300/)
  // Nada de esta pantalla escribe en Zoho.
  assert.doesNotMatch(leer('lib/contabilidad/anual.js'), /consultarZoho\(/)
})

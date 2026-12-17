import test from 'node:test'
import assert from 'node:assert/strict'
import { calendario, OBLIGACIONES } from '../lib/contabilidad/obligaciones.mjs'

const de = (r, texto) => r.proximos.filter((x) => x.nombre.includes(texto)).map((x) => x.fecha)

test('calendario: mensuales, fin de mes, anuales y cambio de año dentro de la ventana', () => {
  const r = calendario('2026-12-16', 60)
  assert.equal(r.hasta, '2027-02-14')
  assert.deepEqual(de(r, 'IVA del mes anterior'), ['2027-01-15'])
  assert.deepEqual(de(r, 'Planilla de la CSS'), ['2026-12-31', '2027-01-31'])
  assert.deepEqual(de(r, 'Impuesto estimado'), ['2026-12-31'])
  // F&F, Altavia y Movemedia se inscribieron entre enero y junio: su tasa única vence solo el 15 de julio.
  assert.deepEqual(de(r, 'Tasa única'), [])
  assert.deepEqual(de(calendario('2027-06-01', 60), 'Tasa única'), ['2027-07-15'])
  assert.deepEqual(de(r, 'INCES'), ['2027-01-08'])
  assert.deepEqual(r.proximos.map((x) => x.fecha), r.proximos.map((x) => x.fecha).sort())
  assert.equal(calendario('2027-06-01', 60).proximos.find((x) => x.nombre.startsWith('Tasa única')).quien, 'Servatec')
})

test('calendario: febrero bisiesto, fechas únicas y lo que no tiene fecha', () => {
  assert.deepEqual(de(calendario('2028-02-01', 28), 'Planilla de la CSS'), ['2028-02-29'])
  assert.deepEqual(de(calendario('2027-02-20', 60), 'cuota patronal'), ['2027-03-01'])
  assert.deepEqual(de(calendario('2027-03-02', 60), 'cuota patronal'), [])
  const r = calendario('2026-12-16')
  assert.ok(r.sinFecha.some((x) => x.nombre.startsWith('Agente residente') && x.quien === 'Lic. Juan Carlos Cedeño Peña'))
  assert.equal(r.sinFecha.length, OBLIGACIONES.filter((o) => o.cuando).length)
})

test('cada obligación tiene una sola forma de fecha y ninguna habla de ITBMS', () => {
  for (const o of OBLIGACIONES) {
    assert.equal([o.dia, o.fecha, o.cuando].filter(Boolean).length, 1, o.nombre)
    assert.doesNotMatch(o.nombre, /ITBMS/)
  }
})

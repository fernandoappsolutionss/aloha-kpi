import test from 'node:test'
import assert from 'node:assert/strict'
import { resumenMensual } from '../lib/contabilidad/mensual.mjs'

// Personas inventadas. ANA está en la planilla de F&F; BETO y ELSA, en la de Movemedia; ELSA es de V&A y no se lleva en KPI.
const ANA = { fuente: 'F&F Soluciones Integrales', empresa: 'F&F Soluciones Integrales S.A', nombre: 'ANA PRUEBA UNO', cedula: '0-000-001', salario: 1400, descuento: 'NO', novedad: 'Decimo', bono: 0 }
const BETO = { fuente: 'ALTAVIA GRUOP', empresa: 'Movemedia SA', nombre: 'BETO PRUEBA DOS', cedula: '0-000-002', salario: 880, descuento: 'NO', novedad: '', bono: 75 }
const ELSA = { fuente: 'V&A SOLUCIONES Integrales', empresa: 'MOVEMEDIA SA', nombre: 'ELSA PRUEBA CUATRO', cedula: '0-000-005', salario: 700, descuento: 'NO', novedad: '', bono: 0 }
const q = (quincena, colaboradores, fuera = 0, mes = 11) => ({ quincena, datos: { colaboradores, fuera, periodo: { anio: 2026, mes, quincena } } })

test('el mes suma las dos quincenas por persona y agrupa por la empresa que la tiene en planilla', () => {
  const r = resumenMensual(11, [q(2, [ANA, BETO]), q(1, [ANA, BETO, ELSA], 1)])
  assert.deepEqual([r.quincenas, r.completo, r.conDecimo, r.fuera], [[1, 2], true, false, 1])
  assert.deepEqual(r.empleadores.map((e) => [e.empresa, e.personas.map((p) => p.nombre)]), [['F&F SOLUCIONES INTEGRALES S.A', ['ANA PRUEBA UNO']], ['MOVEMEDIA SA', ['BETO PRUEBA DOS']]])
  // ANA: 18.200 al año → (18.200 − 11.000) × 15 % = 1.080 → 41,54 por quincena.
  assert.deepEqual(r.empleadores[0].personas[0], { cedula: '0-000-001', nombre: 'ANA PRUEBA UNO', sueldo: 1400, bonificaciones: 0, decimo: 0, renta: 83.08, porRevisar: ['Decimo'] })
  assert.deepEqual(r.empleadores[1].totales, { sueldo: 880, bonificaciones: 150, decimo: 0, renta: 5.08 }) // BETO: 11.440 al año → 66 de renta → 2,54 por quincena
})

test('con una sola quincena avisa que el mes está incompleto', () => {
  const r = resumenMensual(11, [q(1, [ANA])])
  assert.deepEqual([r.quincenas, r.completo, r.empleadores[0].personas[0].sueldo], [[1], false, 700])
  assert.deepEqual(resumenMensual(11, []), { quincenas: [], completo: false, conDecimo: false, fuera: 0, empleadores: [] })
})

test('en abril, agosto y diciembre añade el décimo de referencia una sola vez, con su renta', () => {
  const r = resumenMensual(12, [q(1, [ANA], 0, 12), q(2, [ANA], 0, 12)])
  const p = r.empleadores[0].personas[0]
  // Décimo: 1.400 ÷ 3 = 466,67. Renta: 1.080 al año ÷ 18.200 × (700 + 466,67) = 69,23 en la primera quincena, más 41,54 de la segunda.
  assert.deepEqual([r.conDecimo, p.sueldo, p.decimo, p.renta], [true, 1400, 466.67, 110.77])
  assert.match(p.porRevisar.join(' '), /Décimo de referencia/, 'sin las ocho quincenas del periodo, el décimo queda marcado')
  assert.equal(resumenMensual(8, [q(1, [BETO], 0, 8)]).empleadores[0].personas[0].decimo, 293.33)
  assert.equal(resumenMensual(8, [q(2, [BETO], 0, 8)]).empleadores[0].personas[0].decimo, 0, 'el décimo va con la primera quincena')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { personas, carta, liquidacion, inicioPartida, semanasIndemnizacion, fechaLarga } from '../lib/contabilidad/personal.mjs'

// Persona inventada. Salario 1040: la semana (× 12 ÷ 52) da 240 exactos.
const ANA = { nombre: 'ANA PRUEBA UNO', cedula: '0-000-001', puesto: 'COORDINADOR', empresa: 'EMPRESA DE PRUEBA SA', fuente: 'F&F', salario: 1040, descuento: 'PRESTAMO QUINCENAL 20.00$', novedad: '', bono: 0, cuenta: '00-00-01' }

test('las personas de la quincena llevan cédula y montos del borrador, nunca la cuenta de banco', () => {
  const [p] = personas({ colaboradores: [ANA] })
  assert.deepEqual([p.nombre, p.cedula, p.empresa, p.salario, p.bruto, p.descuento], ['ANA PRUEBA UNO', '0-000-001', 'EMPRESA DE PRUEBA SA', 1040, 520, 20])
  assert.equal('cuenta' in p, false)
  assert.deepEqual(personas(null), [])
})

test('la carta de trabajo certifica puesto, ingreso, salario y descuentos del mes', () => {
  const [p] = personas({ colaboradores: [ANA] })
  const c = carta('trabajo', p, { hoy: '2026-12-20', ingreso: '2025-01-01', firma: 'Carla Firma', cargo: 'Administradora' })
  const texto = c.parrafos.join('\n')
  assert.match(texto, /Panamá, 20 de diciembre de 2026/)
  assert.match(texto, /ANA PRUEBA UNO, con cédula de identidad personal 0-000-001, labora en EMPRESA DE PRUEBA SA desde el 1 de enero de 2025 y ocupa el puesto de COORDINADOR, con un salario mensual de B\/\. 1,040\.00/)
  // 1040 × 13 = 13 520 al año → (13 520 − 11 000) × 15 % ÷ 26 = 14,54 por quincena.
  assert.match(texto, /seguro social B\/\. 101\.40, seguro educativo B\/\. 13\.00, impuesto sobre la renta B\/\. 29\.08 y descuentos directos B\/\. 40\.00\. Su salario neto mensual es de B\/\. 856\.52/)
  assert.match(texto, /Carla Firma\nAdministradora\nEMPRESA DE PRUEBA SA$/)
})

test('las cartas de preaviso y despido citan su artículo y dejan raya donde falta un dato', () => {
  const [p] = personas({ colaboradores: [ANA] })
  const preaviso = carta('preaviso', p, { hoy: '2026-12-20', salida: '2027-01-31' }).parrafos.join('\n')
  assert.match(preaviso, /terminará el 31 de enero de 2027/)
  assert.match(preaviso, /treinta días de anticipación que establece el artículo 212/)
  const despido = carta('despido', p, { hoy: '2026-12-20', salida: '2026-12-21', causa: 'Causa de prueba.' }).parrafos
  assert.ok(despido.includes('Causa de prueba.'))
  assert.match(despido.join('\n'), /artículo 214/)
  assert.match(carta('despido', p, {}).parrafos.join('\n'), /a partir del __________/)
  assert.equal(fechaLarga('no es fecha'), '__________')
})

test('el décimo proporcional arranca en la partida en curso', () => {
  assert.equal(inicioPartida('2026-12-31'), '2026-12-16')
  assert.equal(inicioPartida('2026-12-15'), '2026-08-16')
  assert.equal(inicioPartida('2026-04-16'), '2026-04-16')
  assert.equal(inicioPartida('2026-02-10'), '2025-12-16')
})

test('la indemnización es de 3,4 semanas por año los diez primeros y una por cada año posterior', () => {
  assert.equal(semanasIndemnizacion(2), 6.8)
  assert.equal(semanasIndemnizacion(10), 34)
  assert.equal(semanasIndemnizacion(12.5), 36.5)
})

test('liquidación: vacaciones, décimo y prima siempre; indemnización solo en despido sin causa', () => {
  // 1-ene-2025 a 31-dic-2026 son 730 días: dos años exactos.
  const base = { salario: 1040, ingreso: '2025-01-01', salida: '2026-12-31', vacacionesDesde: '2026-01-01', salarioPendiente: 100 }
  const r = liquidacion({ ...base, causa: 'renuncia' })
  assert.equal(r.anios, 2)
  assert.deepEqual(Object.fromEntries(r.conceptos.map(([t, m]) => [t.split(' (')[0], m])), {
    'Salario pendiente de pago': 100,
    'Vacaciones proporcionales': 1134.55, // 12 meses × 1040 ÷ 11
    'Décimo tercer mes proporcional': 45.59, // 16 días de la partida del 16-dic
    'Prima de antigüedad': 480, // 2 semanas de 240
  })
  assert.equal(r.desdeDecimo, '2026-12-16')
  assert.equal(r.seguroSocial, 123.67) // 9,75 % de 1234,55 + 7,25 % de 45,59
  assert.equal(r.seguroEducativo, 15.43) // el décimo no lleva seguro educativo
  assert.equal(r.neto, 1621.04)
  const d = liquidacion({ ...base, causa: 'injustificado' })
  assert.equal(d.conceptos.at(-1)[1], 1632) // 6,8 semanas de 240
  assert.equal(d.neto, 3253.04, 'la indemnización no lleva descuentos')
})

test('liquidación: quien entró después de la partida cuenta el décimo desde su ingreso, y sin datos válidos no calcula', () => {
  const r = liquidacion({ salario: 1040, ingreso: '2026-12-20', salida: '2026-12-31', causa: 'mutuo' })
  assert.deepEqual([r.desdeDecimo, r.desdeVac], ['2026-12-20', '2026-12-20'])
  assert.equal(liquidacion({ salario: 1040, ingreso: '2026-12-31', salida: '2026-12-01', causa: 'renuncia' }), null)
  assert.equal(liquidacion({ salario: 1040, ingreso: '2026-01-01', salida: '', causa: 'renuncia' }), null)
  assert.equal(liquidacion({ salario: 1040, ingreso: '2026-01-01', salida: '2026-12-01', causa: 'otra' }), null)
})

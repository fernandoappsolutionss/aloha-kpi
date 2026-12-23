import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ExcelJS from 'exceljs'
import { leerNovedades } from '../lib/contabilidad/novedades.mjs'
import { borrador, rentaQuincenal, montoDescuento, fuente, vistaPlanilla, leerNovedad, conHistoria } from '../lib/contabilidad/planilla.mjs'

// Mismo formato que el Excel que la administradora envía a Servatec, con personas inventadas.
const CSS = ['Observación', 'Feuente de Ingresos ', '#', 'Empresa', 'Nombre Completo', 'Cédula/Pasaporte', 'Puesto', 'Salario', 'Descuentos Directos', 'Novedad', '15 DE CADA MES (KPI)', 'Banco', 'cuenta', 'Numero ']
const SERVICIO = [null, 'Feuente de Ingresos ', '#', 'Empresa', 'Nombre Completo', 'Cédula/Pasaporte', 'Puesto', 'Departamento', '15 DE CADA MES (RUTINA)', 'Monto', 'Tipo de Contrato', 'Banco', 'cuenta', 'Numero ']
async function excel({ titulo = 'NOVEDADES · 1ª QUINCENA DE DICIEMBRE 2026', css = true } = {}) {
  const libro = new ExcelJS.Workbook()
  const a = libro.addWorksheet('COLABORADORES EN CSS')
  a.getCell('B2').value = titulo
  a.getCell('B3').value = 'Colaboradores en CSS · generado 11 dic 2026, 3:14 p. m.'
  if (css) {
    a.getRow(6).values = CSS
    a.getRow(7).values = [null, 'F&F Soluciones Integrales', 1, 'F&F Soluciones Integrales S.A', 'ANA PRUEBA UNO', '0-000-001', 'COORDINADOR', 1400, 'HIPOTECA BANCO X 000111222333 QUINCENAL 91.10$', 'Decimo', 0, 'BANCO X', 'AHORRO', '00-00-01']
    a.getRow(8).values = CSS
    a.getRow(9).values = [null, 'ALTAVIA GRUOP', 2, 'MOVEMEDIA SA', 'BETO PRUEBA DOS', '0-000-002', 'ADMINISTRADOR', 880, 'NO', 'Vacaciones 1-10 dic; Decimo', 75, 'BANCO X', 'AHORRO', '00-00-02']
    a.getRow(11).values = [null, 'V&A SOLUCIONES Integrales', 4, 'MOVEMEDIA SA', 'ELSA PRUEBA CUATRO', '0-000-005', 'AYUDANTE', null, 'NO', 'Decimo', 75, 'BANCO X', 'AHORRO', '00-00-05']
    a.getRow(10).values = [null, 'ALTAVIA GRUOP', 3, 'MOVEMEDIA SA', 'CARLA PRUEBA TRES', '0-000-003', 'AYUDANTE', 580.5, 'NO', '', 'NA', 'BANCO X', 'AHORRO', '00-00-03']
  }
  const b = libro.addWorksheet('SERVICIO PROFESIONAL')
  b.getCell('B2').value = titulo
  b.getRow(6).values = SERVICIO
  b.getRow(7).values = [null, 'F&F Soluciones Integrales', 1, 'MOVEMEDIA SA', 'Dora Prueba', '0-000-004', 'LIMPIEZA', 'DAVID', 18, 185, 'SERVICIO PROFESIONAL / RUTINAS', 'BANCO X', 'AHORRO', '00-00-04']
  b.getRow(8).values = [null, 'V&A SOLUCIONES Integrales', 2, 'MOVEMEDIA SA', 'Fabio Prueba', '0-000-006', 'LIMPIEZA', 'CONDADO DEL REY', 14, 145, 'SERVICIO PROFESIONAL / RUTINAS', 'BANCO X', 'AHORRO', '00-00-06']
  b.getRow(9).values = [null, null, 'Nivel ', 'rutinas quincenal', 'costo x rutinas', 'monto quincenal', 'Centro']
  b.getRow(10).values = [null, null, 'Nivel 0', 14, 10.3571, 145, 'Calle 50']
  return Buffer.from(await libro.xlsx.writeBuffer())
}

test('lee el Excel de novedades: quincena, colaboradores en la CSS y servicio profesional', async () => {
  const n = await leerNovedades(await excel())
  assert.deepEqual([n.anio, n.mes, n.quincena], [2026, 12, 1])
  assert.deepEqual(n.colaboradores.map((c) => [c.n, c.nombre, c.salario, c.bono]), [[1, 'ANA PRUEBA UNO', 1400, 0], [2, 'BETO PRUEBA DOS', 880, 75], [3, 'CARLA PRUEBA TRES', 580.5, 0]], 'la cabecera repetida no es una persona y «NA» es sin bono')
  assert.deepEqual([n.colaboradores[1].fuente, n.colaboradores[1].empresa, n.colaboradores[1].novedad, n.colaboradores[1].cuenta], ['ALTAVIA GRUOP', 'MOVEMEDIA SA', 'Vacaciones 1-10 dic; Decimo', '00-00-02'])
  assert.deepEqual(n.servicios.map((s) => [s.nombre, s.centro, s.rutinas, s.monto]), [['Dora Prueba', 'DAVID', 18, 185]], 'la tabla de niveles no es una persona')
  assert.equal((await leerNovedades(await excel({ titulo: 'NOVEDADES · 2ª QUINCENA DE ENERO 2027' }))).quincena, 2)
  assert.equal(n.fuera, 2, 'los dos de V&A se cuentan pero no se guardan, y que a uno le falte el salario no frena la subida')
  assert.doesNotMatch(JSON.stringify(n), /PRUEBA CUATRO|Fabio|V&A/)
})

test('rechaza con un mensaje legible lo que no es el Excel de novedades', async () => {
  const legible = (e) => e.legible === true && /Excel de novedades/.test(e.message)
  await assert.rejects(leerNovedades(Buffer.from('no es un excel')), legible)
  await assert.rejects(leerNovedades(await excel({ titulo: 'Estado de cuenta' })), legible)
  await assert.rejects(leerNovedades(await excel({ css: false })), legible)
})

test('el borrador descuenta la ley y los descuentos directos, y deja lo demás por revisar', () => {
  assert.equal(rentaQuincenal(600), 0, 'por debajo de B/.11.000 al año no paga renta')
  assert.equal(rentaQuincenal(1400), 41.54) // 18.200 al año: 15 % de 7.200 = 1.080, entre 26
  assert.equal(rentaQuincenal(5000), 369.23) // 65.000 al año: 5.850 + 25 % de 15.000 = 9.600, entre 26
  assert.deepEqual([montoDescuento('NO'), montoDescuento(''), montoDescuento('PRESTAMO BANCO X N°1234567 QUINCENAL 55.25'), montoDescuento('HIPOTECA 000111222333 QUINCENAL 91.10$'), montoDescuento('PRESTAMO SIN MONTO')], [0, 0, 55.25, 91.1, null])
  assert.deepEqual(borrador({ salario: 1400, bono: 0, descuento: 'HIPOTECA 000111222333 QUINCENAL 91.10$', novedad: 'Decimo' }),
    { trabajado: 700, vacaciones: 0, bruto: 700, decimo: 0, bono: 0, seguroSocial: 68.25, seguroEducativo: 8.75, renta: 41.54, descuento: 91.1, neto: 490.36, notas: [], porRevisar: ['Decimo'] })
  const b = borrador({ salario: 880, bono: 75, descuento: 'PRESTAMO SIN MONTO', novedad: 'Vacaciones 1-10 dic; Decimo' })
  assert.deepEqual([b.neto, b.porRevisar], [464.06, ['Vacaciones 1-10 dic', 'Decimo', 'Descuento directo sin monto legible']])
})

test('la vista agrupa por la empresa que paga y no muestra cédula ni cuenta de banco', async () => {
  assert.deepEqual(['ALTAVIA GRUOP', 'F&F Soluciones Integrales', 'V&A SOLUCIONES Integrales', ''].map(fuente), ['Altavia', 'F&F', 'V&A', 'Sin fuente'])
  const vista = vistaPlanilla(await leerNovedades(await excel()))
  assert.deepEqual(vista.map((g) => [g.fuente, g.colaboradores.length, g.servicios.length, g.porRevisar]), [['F&F', 1, 1, 1], ['Altavia', 2, 0, 1]])
  assert.deepEqual(vista[1].totales, { trabajado: 730.25, vacaciones: 0, bruto: 730.25, decimo: 0, bono: 75, seguroSocial: 71.2, seguroEducativo: 9.13, renta: 2.54, descuento: 0, neto: 722.38, servicios: 0 })
  assert.doesNotMatch(JSON.stringify(vista), /0-000-00|00-00-0|cedula|cuenta/)
  const guardada = { colaboradores: [{ fuente: 'V&A SOLUCIONES Integrales', nombre: 'X', salario: 700 }, { fuente: '', nombre: 'Y', salario: 700 }], servicios: [{ fuente: 'V & A', nombre: 'Z', monto: 145 }] }
  assert.deepEqual(vistaPlanilla(guardada).map((g) => [g.fuente, g.colaboradores.length, g.servicios.length]), [['Sin fuente', 1, 0]], 'V&A no se lleva en KPI; una fuente vacía sí se ve')
})

// DINA gana 900 al mes: 30 por día en meses de 30 días.
const DINA = { nombre: 'DINA PRUEBA CINCO', cedula: '0-000-007', salario: 900, descuento: 'NO', bono: 0 }
const DIC1 = { anio: 2026, mes: 12, quincena: 1 }, DIC2 = { anio: 2026, mes: 12, quincena: 2 }
const persona = (datos) => borrador(datos.colaboradores[0], datos.periodo)

test('lee de la novedad las fechas de vacaciones e incapacidades, y deja lo que no entiende', () => {
  const dias = (texto, p = DIC1) => leerNovedad(texto, p).rangos.map((r) => [r.tipo, r.css, r.hasta - r.desde + 1])
  assert.deepEqual(dias('Vacaciones 7-19 dic; Decimo'), [['vacaciones', false, 13]], 'en diciembre el décimo sale solo: no es una novedad por revisar')
  assert.deepEqual(leerNovedad('Vacaciones 7-19 dic; Decimo', DIC1).resto, [])
  assert.deepEqual(leerNovedad('Decimo', DIC2).resto, ['Decimo'], 'fuera de la quincena del décimo hay que mirarlo')
  assert.deepEqual(dias('vacaciones del 28 de diciembre al 10 de enero'), [['vacaciones', false, 13]], 'el 31 cuenta como 30: tres de diciembre y diez de enero')
  assert.deepEqual(dias('Vacaciones 16-28 feb', { anio: 2027, mes: 2, quincena: 2 }), [['vacaciones', false, 15]], 'el último día de febrero cierra la quincena')
  assert.deepEqual(dias('Incapacidad por la CSS: 1 al 4 de diciembre; Licencia por enfermedad 14 al 16; Incapacidad 3 dic'), [['incapacidad', true, 4], ['incapacidad', false, 3], ['incapacidad', false, 1]])
  assert.deepEqual(dias('Vacaciones 20 dic - 4 ene', { anio: 2027, mes: 1, quincena: 1 }), [['vacaciones', false, 15]], 'en enero, «dic» es el diciembre anterior')
  assert.deepEqual(leerNovedad('Vacaciones 5 días; Permiso el viernes; Vacaciones 40-50 dic', DIC1), { rangos: [], resto: ['Vacaciones 5 días', 'Permiso el viernes', 'Vacaciones 40-50 dic'] })
  assert.deepEqual(dias('Vacaciones 19-7 dic'), [['vacaciones', false, 19]], 'del 19 de noviembre al 7 de diciembre')
  assert.deepEqual(leerNovedad('Vacaciones 7-19 dic').resto, ['Vacaciones 7-19 dic'], 'sin saber la quincena no ubica las fechas')
})

test('las vacaciones se pagan completas por adelantado y los días de descanso no se pagan dos veces', () => {
  const q1 = conHistoria({ colaboradores: [{ ...DINA, novedad: 'Vacaciones 7-19 dic' }] }, DIC1)
  const a = persona(q1)
  // 6 días trabajados (180) y 13 de vacaciones (390). Décimo de referencia: 300. Renta: 105 al año ÷ 11.700 × 870.
  assert.deepEqual([a.trabajado, a.vacaciones, a.bruto, a.decimo, a.seguroSocial, a.seguroEducativo, a.renta, a.neto], [180, 390, 570, 300, 77.33, 7.13, 7.81, 777.73])
  assert.deepEqual(a.notas, ['Vacaciones: 9 días en esta quincena; se pagan 13 días por adelantado'])
  const anteriores = [{ ...DIC1, datos: q1 }]
  // En la segunda quincena el Excel puede repetir la novedad o no: en los dos casos solo se pagan los 11 días trabajados.
  for (const novedad of ['', 'Vacaciones 7-19 dic']) {
    const b = persona(conHistoria({ colaboradores: [{ ...DINA, novedad }] }, DIC2, anteriores))
    assert.deepEqual([b.trabajado, b.vacaciones, b.decimo, b.notas, b.porRevisar], [330, 0, 0, ['Vacaciones: 4 días en esta quincena; ya se pagaron por adelantado'], []], novedad)
    assert.equal(a.bruto + b.bruto, 900, 'entre las dos quincenas cobra un salario, ni más ni menos')
  }
  const tarde = persona(conHistoria({ colaboradores: [{ ...DINA, novedad: 'Vacaciones 10-20 dic' }] }, DIC2))
  assert.deepEqual([tarde.trabajado, tarde.vacaciones], [300, 150], 'avisada tarde: solo paga como vacación los días que faltan')
  assert.match(tarde.porRevisar.join(' '), /«Vacaciones 10-20 dic» empezó en una quincena anterior/)
  const otra = persona(conHistoria({ colaboradores: [{ ...DINA, cedula: '0-000-008', novedad: '' }] }, DIC2, anteriores))
  assert.equal(otra.trabajado, 450, 'las vacaciones de una persona no tocan a otra')
})

test('la incapacidad la paga la empresa mientras haya fondo; con «CSS» esos días no se pagan', () => {
  const con = (novedad, p = DIC2) => persona(conHistoria({ colaboradores: [{ ...DINA, novedad }] }, p))
  const fondo = con('Incapacidad 17-19 dic')
  assert.deepEqual([fondo.bruto, fondo.notas], [450, []])
  assert.match(fondo.porRevisar.join(' '), /Incapacidad: 3 días que paga la empresa del fondo de 18 días al año/)
  const css = con('Incapacidad CSS 17-19 dic')
  // 12 días: 360. Seguro social 35,10; seguro educativo 4,50; renta 105 ÷ 11.700 × 360 = 3,23.
  assert.deepEqual([css.trabajado, css.seguroSocial, css.seguroEducativo, css.renta, css.neto, css.notas, css.porRevisar], [360, 35.1, 4.5, 3.23, 317.17, ['Incapacidad: 3 días que paga la CSS y no van en esta planilla'], []])
  const todo = persona(conHistoria({ colaboradores: [{ ...DINA, novedad: 'Incapacidad CSS 16-31 dic', descuento: 'PRESTAMO QUINCENAL 50.00' }] }, DIC2))
  assert.deepEqual([todo.bruto, todo.renta, todo.neto], [0, 0, -50])
  assert.match(todo.porRevisar.join(' '), /El neto queda en negativo/)
})

test('el décimo sale de lo ganado en el periodo cuando KPI tiene las ocho quincenas', () => {
  const ABR1 = { anio: 2027, mes: 4, quincena: 1 }
  const ANA = { nombre: 'ANA PRUEBA UNO', cedula: '0-000-001', salario: 1200, descuento: 'NO', bono: 0, novedad: 'Decimo' }
  const NEO = { ...DINA, nombre: 'NEO PRUEBA SEIS', cedula: '0-000-009' } // entró el 1 de marzo
  const periodos = [[2027, 3, 2], [2027, 3, 1], [2027, 2, 2], [2027, 2, 1], [2027, 1, 2], [2027, 1, 1], [2026, 12, 2]]
  const anteriores = periodos.map(([anio, mes, quincena]) => ({ anio, mes, quincena, datos: { colaboradores: mes === 3 ? [ANA, NEO] : [ANA] } }))
  const [a, n] = conHistoria({ colaboradores: [ANA, NEO] }, ABR1, anteriores).colaboradores.map((c) => borrador(c, ABR1))
  // ANA: ocho quincenas de 600 = 4.800 ÷ 12 = 400. Seguro social 600 × 9,75 % + 400 × 7,25 % = 87,50.
  assert.deepEqual([a.decimo, a.seguroSocial, a.seguroEducativo, a.notas, a.porRevisar], [400, 87.5, 7.5, ['Décimo: partida sobre lo ganado del 16 de diciembre al 15 de abril'], []])
  assert.equal(n.decimo, 112.5, 'quien entró en marzo cobra el décimo de sus tres quincenas: 1.350 ÷ 12')
  const incompleto = conHistoria({ colaboradores: [ANA] }, ABR1, anteriores.slice(1)).colaboradores.map((c) => borrador(c, ABR1))[0]
  assert.equal(incompleto.decimo, 400)
  assert.match(incompleto.porRevisar.join(' '), /Décimo de referencia \(un tercio del salario\): KPI no tiene las ocho quincenas del periodo\. Ajústalo si entró o cambió de salario después del 16 de diciembre/)
  assert.equal(borrador(ANA, { anio: 2027, mes: 4, quincena: 2 }).decimo, 0)
})

test('la planilla solo la abren y la suben el Master y la administradora', () => {
  const acciones = readFileSync(new URL('../app/actions/contabilidad.js', import.meta.url), 'utf8')
  for (const nombre of ['getPlanilla', 'getPlanillaMensual', 'subirNovedades']) {
    const cuerpo = acciones.slice(acciones.indexOf(`export async function ${nombre}(`)).split('\nexport ')[0]
    assert.match(cuerpo, /if \(!puedeDirigirCaja\(u\)\) return \{ error: 'No autorizado' \}/, nombre)
  }
})

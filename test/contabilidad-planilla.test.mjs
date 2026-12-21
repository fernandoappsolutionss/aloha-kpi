import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ExcelJS from 'exceljs'
import { leerNovedades } from '../lib/contabilidad/novedades.mjs'
import { borrador, rentaQuincenal, montoDescuento, fuente, vistaPlanilla } from '../lib/contabilidad/planilla.mjs'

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
    { bruto: 700, bono: 0, seguroSocial: 68.25, seguroEducativo: 8.75, renta: 41.54, descuento: 91.1, neto: 490.36, porRevisar: ['Decimo'] })
  const b = borrador({ salario: 880, bono: 75, descuento: 'PRESTAMO SIN MONTO', novedad: 'Vacaciones 1-10 dic; Decimo' })
  assert.deepEqual([b.neto, b.porRevisar], [464.06, ['Vacaciones 1-10 dic', 'Decimo', 'Descuento directo sin monto legible']])
})

test('la vista agrupa por la empresa que paga y no muestra cédula ni cuenta de banco', async () => {
  assert.deepEqual(['ALTAVIA GRUOP', 'F&F Soluciones Integrales', 'V&A SOLUCIONES Integrales', ''].map(fuente), ['Altavia', 'F&F', 'V&A', 'Sin fuente'])
  const vista = vistaPlanilla(await leerNovedades(await excel()))
  assert.deepEqual(vista.map((g) => [g.fuente, g.colaboradores.length, g.servicios.length, g.porRevisar]), [['F&F', 1, 1, 1], ['Altavia', 2, 0, 1]])
  assert.deepEqual(vista[1].totales, { bruto: 730.25, bono: 75, seguroSocial: 71.2, seguroEducativo: 9.13, renta: 2.54, descuento: 0, neto: 722.38, servicios: 0 })
  assert.doesNotMatch(JSON.stringify(vista), /0-000-00|00-00-0|cedula|cuenta/)
  const guardada = { colaboradores: [{ fuente: 'V&A SOLUCIONES Integrales', nombre: 'X', salario: 700 }, { fuente: '', nombre: 'Y', salario: 700 }], servicios: [{ fuente: 'V & A', nombre: 'Z', monto: 145 }] }
  assert.deepEqual(vistaPlanilla(guardada).map((g) => [g.fuente, g.colaboradores.length, g.servicios.length]), [['Sin fuente', 1, 0]], 'V&A no se lleva en KPI; una fuente vacía sí se ve')
})

test('la planilla solo la abren y la suben el Master y la administradora', () => {
  const acciones = readFileSync(new URL('../app/actions/contabilidad.js', import.meta.url), 'utf8')
  for (const nombre of ['getPlanilla', 'getPlanillaMensual', 'subirNovedades']) {
    const cuerpo = acciones.slice(acciones.indexOf(`export async function ${nombre}(`)).split('\nexport ')[0]
    assert.match(cuerpo, /if \(!puedeDirigirCaja\(u\)\) return \{ error: 'No autorizado' \}/, nombre)
  }
})

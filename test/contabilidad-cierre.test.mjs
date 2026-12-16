import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MES, rangoMes, mesAnterior, filas, saldoCuenta, saldoBancoAl, conciliacion, depreciacion } from '../lib/contabilidad/cierre.mjs'
import { informeZoho, asientosZoho } from '../lib/contabilidad/zoho.mjs'

test('el mes se valida y da su rango, incluido febrero bisiesto y el salto de año', () => {
  assert.deepEqual(rangoMes('2026-11'), { desde: '2026-11-01', hasta: '2026-11-30' })
  assert.deepEqual(rangoMes('2028-02'), { desde: '2028-02-01', hasta: '2028-02-29' })
  assert.equal(mesAnterior('2027-01'), '2026-12')
  assert.equal(mesAnterior('2026-11'), '2026-10')
  for (const malo of ['2026-13', '2026-1', '2026-11-01', '', "2026-11' OR 1=1"]) assert.equal(MES.test(malo), false, malo)
})

// Forma real de Zoho (leída el 16-dic-2026): la cuenta con subcuentas viene dos veces y sus hijas al lado.
const BALANCE = [{
  name: 'Activos', total: 31471.22, account_transactions: [
    { name: 'Activos corrientes', total: 11406.43, account_transactions: [
      { name: 'Banco', total: 11406.43, account_transactions: [
        { name: 'St Georges', account_id: 'B1', total: 11406.43, depth: 0, is_child_present: false },
        { name: 'Paypal', account_id: 'B2', total: 0, depth: 0, is_child_present: false }] }] },
    { name: 'Activos fijos', total: 20064.79, account_transactions: [
      { name: 'Mobiliario', account_id: 'M', total: 69118.28, total_sub_account: 11028.66, depth: 0, is_child_present: true },
      { name: 'Depreciación Acumulada', account_id: 'D', total: -58089.62, total_sub_account: 0, depth: 1, is_child_present: false },
      { name: 'Mobiliario', account_id: 'M', total: 69118.28, total_sub_account: 11028.66, depth: 0, is_child_present: true }] }],
}]

test('el informe de Zoho se aplana sin repetir la cuenta con subcuentas y sin cuentas en cero', () => {
  assert.deepEqual(filas(BALANCE).map((f) => [f.nivel, f.nombre, f.total]), [
    [1, 'Activos corrientes', 11406.43], [2, 'Banco', 11406.43], [3, 'St Georges', 11406.43],
    [1, 'Activos fijos', 20064.79], [2, 'Mobiliario', 11028.66],
    [0, 'Activos', 31471.22],
  ])
  assert.equal(saldoCuenta(BALANCE, 'B1'), 11406.43)
  assert.equal(saldoCuenta(BALANCE, 'NO'), null)
})

test('el saldo del banco al cierre se camina desde el último saldo conocido, hacia atrás o hacia adelante', () => {
  const movs = [['2026-11-28', 100], ['2026-12-01', -40], ['2026-12-05', 15], ['2026-12-12', 7]].map(([fecha, monto]) => ({ fecha, monto }))
  assert.equal(saldoBancoAl({ base: 1000, base_fecha: '2026-12-10' }, movs, '2026-11-30'), 1025, 'se devuelven los movimientos de diciembre')
  assert.equal(saldoBancoAl({ base: 1000, base_fecha: '2026-11-20' }, movs, '2026-11-30'), 1100)
  assert.equal(saldoBancoAl({ base: 1000, base_fecha: '2026-11-30' }, movs, '2026-11-30'), 1000)
  assert.equal(saldoBancoAl({ base: null, base_fecha: null }, movs, '2026-11-30'), null)
})

test('la conciliación separa lo que explican las partidas del mes de lo que viene de antes', () => {
  const c = conciliacion({ saldoBanco: 1000, saldoLibros: 880, bancoSinZoho: [{ monto: 150 }, { monto: -20 }], zohoSinBanco: [{ monto: 30 }] })
  assert.deepEqual([c.diferencia, c.delMes, c.porExplicar], [120, 100, 20])
  const cuadra = conciliacion({ saldoBanco: 1000, saldoLibros: 1030, bancoSinZoho: [], zohoSinBanco: [{ monto: 30 }] })
  assert.equal(cuadra.porExplicar, 0)
  assert.equal(conciliacion({ saldoBanco: null, saldoLibros: 5, bancoSinZoho: [], zohoSinBanco: [] }).diferencia, null)
})

test('la depreciación lista los asientos del mes y avisa del que se hizo el mes anterior y este no', () => {
  const antes = [{ fecha: '2026-10-11', total: 109.88, nota: 'DEPRECIACIÓN A 3 AÑOS MOBILIARIO' }, { fecha: '2026-10-24', total: 190.83, nota: 'AMORTIZACIÓN A 5 AÑOS ACTIVOS NOMINALES' }, { fecha: '2026-10-30', total: 500, nota: 'Ajuste de planilla' }]
  const d = depreciacion([{ fecha: '2026-11-11', total: 109.88, nota: 'Depreciacion a 3 años mobiliario' }, { fecha: '2026-11-30', total: 80, nota: 'Ajuste de planilla' }], antes)
  assert.deepEqual(d.asientos.map((a) => a.total), [109.88])
  assert.equal(d.total, 109.88)
  assert.deepEqual(d.faltan, [{ nota: 'AMORTIZACIÓN A 5 AÑOS ACTIVOS NOMINALES', total: 190.83 }])
  assert.deepEqual(depreciacion([], []), { asientos: [], total: 0, faltan: [] })
})

test('los informes y los asientos se leen de Zoho sin escribir, y una respuesta incompleta se rechaza', async () => {
  const llamadas = []
  const consultar = async (org, path, filtros, _t, cuerpo) => {
    llamadas.push([path, filtros, cuerpo])
    if (path === 'reports/balancesheet') return { balance_sheet: BALANCE }
    if (path === 'journals') return { journals: [{ journal_date: '2026-11-11', total: 109.88, notes: ' DEPRECIACIÓN ' }], page_context: { has_more_page: filtros.date_start === '2026-01-01' } }
    return {}
  }
  assert.equal(await informeZoho('1', 'balancesheet', { to_date: '2026-11-30' }, 't', consultar), BALANCE)
  await assert.rejects(informeZoho('1', 'profitandloss', {}, 't', consultar), /falta el informe/)
  assert.deepEqual(await asientosZoho('1', '2026-11-01', '2026-11-30', 't', consultar), [{ fecha: '2026-11-11', total: 109.88, nota: 'DEPRECIACIÓN' }])
  await assert.rejects(asientosZoho('1', '2026-01-01', '2026-12-31', 't', consultar), /más de 200/)
  assert.ok(llamadas.every(([, , cuerpo]) => cuerpo === undefined), 'ninguna llamada lleva cuerpo: son lecturas')
})

test('los permisos nuevos de Zoho son de solo lectura y el cierre no escribe en Zoho', () => {
  const [, alcance] = readFileSync(new URL('../app/api/zoho/connect/route.js', import.meta.url), 'utf8').match(/'scope', '([^']+)'/)
  const permisos = alcance.split(',')
  for (const p of ['ZohoBooks.reports.READ', 'ZohoBooks.accountants.READ', 'ZohoBooks.contacts.READ']) assert.ok(permisos.includes(p), p)
  assert.deepEqual(permisos.filter((p) => !p.endsWith('.READ')), ['ZohoBooks.banking.CREATE'], 'el único permiso de escritura sigue siendo el de banca')
  const cierre = readFileSync(new URL('../lib/contabilidad/cierre.js', import.meta.url), 'utf8')
  assert.doesNotMatch(cierre, /registrar|categorize|\bmatch\b/)
})

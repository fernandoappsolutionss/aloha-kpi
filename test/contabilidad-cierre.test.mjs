import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MES, rangoMes, mesAnterior, filas, saldoCuenta, saldoBancoAl, saldoBancoHoy, conciliacion, depreciacion, copiaAsiento, pendientes, foto, cambioDesdeCierre } from '../lib/contabilidad/cierre.mjs'
import { informeZoho, asientosZoho, cuentasBancoZoho } from '../lib/contabilidad/zoho.mjs'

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
  const antes = [{ fecha: '2026-10-11', total: 109.88, nota: 'DEPRECIACIÓN A 3 AÑOS MOBILIARIO' }, { id: 'j2', fecha: '2026-10-24', total: 190.83, nota: 'AMORTIZACIÓN A 5 AÑOS ACTIVOS NOMINALES' }, { fecha: '2026-10-30', total: 500, nota: 'Ajuste de planilla' }]
  const d = depreciacion([{ fecha: '2026-11-11', total: 109.88, nota: 'Depreciacion a 3 años mobiliario' }, { fecha: '2026-11-30', total: 80, nota: 'Ajuste de planilla' }], antes)
  assert.deepEqual(d.asientos.map((a) => a.total), [109.88])
  assert.equal(d.total, 109.88)
  assert.deepEqual(d.faltan, [{ id: 'j2', nota: 'AMORTIZACIÓN A 5 AÑOS ACTIVOS NOMINALES', total: 190.83 }])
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
  assert.deepEqual(await asientosZoho('1', '2026-11-01', '2026-11-30', 't', consultar), [{ id: '', fecha: '2026-11-11', total: 109.88, nota: 'DEPRECIACIÓN' }])
  await assert.rejects(asientosZoho('1', '2026-01-01', '2026-12-31', 't', consultar), /más de 200/)
  assert.ok(llamadas.every(([, , cuerpo]) => cuerpo === undefined), 'ninguna llamada lleva cuerpo: son lecturas')
})

test('los permisos de Zoho: se lee todo y solo se escribe en banca, asientos, facturas de proveedor y proveedores; el cierre escribe un único asiento', () => {
  const [, alcance] = readFileSync(new URL('../app/api/zoho/connect/route.js', import.meta.url), 'utf8').match(/'scope', '([^']+)'/)
  const permisos = alcance.split(',')
  for (const p of ['ZohoBooks.reports.READ', 'ZohoBooks.accountants.READ', 'ZohoBooks.contacts.READ']) assert.ok(permisos.includes(p), p)
  assert.deepEqual(permisos.filter((p) => !p.endsWith('.READ')), ['ZohoBooks.banking.CREATE', 'ZohoBooks.bills.CREATE', 'ZohoBooks.accountants.CREATE', 'ZohoBooks.contacts.CREATE'], 'se escribe en banca, asientos de depreciación y la factura de un pago con su proveedor')
  const cierre = readFileSync(new URL('../lib/contabilidad/cierre.js', import.meta.url), 'utf8')
  assert.doesNotMatch(cierre, /categorize|\bmatch\b|banktransactions\/uncategorized/)
  // La única llamada con cuerpo (POST) es la que crea el asiento copiado, y antes vuelve a leer el mes para no duplicarlo.
  assert.deepEqual(cierre.match(/consultarZoho\([^\n]*\)/g).map((x) => /refresh, \w/.test(x)), [false, true])
  assert.match(cierre, /faltan\.some\(\(a\) => a\.id === asientoId\)\) return \{ error:[\s\S]*consultarZoho\(orgId, 'journals', \{\}, refresh, copiaAsiento\(journal, hasta\)\)/)
})

test('conciliación diaria: saldo del banco al último día conocido, bancos de Zoho y lo que la pantalla y el correo muestran', async () => {
  assert.deepEqual(saldoBancoHoy({ base: 1000, base_fecha: '2026-12-10', posterior: -25.5, ultimo_movimiento: '2026-12-15' }), { fecha: '2026-12-15', saldo: 974.5 })
  assert.deepEqual(saldoBancoHoy({ base: 1000, base_fecha: '2026-12-16', posterior: 0, ultimo_movimiento: '2026-12-15' }), { fecha: '2026-12-16', saldo: 1000 }, 'un saldo más nuevo que los movimientos manda')
  assert.deepEqual(saldoBancoHoy({ base: null, base_fecha: null, posterior: 0, ultimo_movimiento: '2026-12-15' }), { fecha: '2026-12-15', saldo: null })
  assert.deepEqual(saldoBancoHoy({ base: null, base_fecha: null, posterior: 0, ultimo_movimiento: null }), { fecha: null, saldo: null })

  const pedidos = []
  const consultar = async (orgId, path, filtros) => { pedidos.push([orgId, path, filtros]); return { bankaccounts: [
    { account_id: 1, account_name: ' Bac Corriente ', account_type: 'bank', balance: 5305.39 }, { account_id: 2, account_name: 'Visa', account_type: 'credit_card', balance: 5.71 },
    { account_id: 3, account_name: 'Fondo Fijo', account_type: 'cash', balance: 125 }, { account_id: 4, account_name: 'Línea vieja', account_type: 'bank', is_active: false }] } }
  assert.deepEqual(await cuentasBancoZoho('667522360', 't', consultar), [{ id: '1', nombre: 'Bac Corriente', saldo: 5305.39 }, { id: '2', nombre: 'Visa', saldo: 5.71 }])
  assert.deepEqual(pedidos, [['667522360', 'bankaccounts', { per_page: '200' }]])
  await assert.rejects(cuentasBancoZoho('667522360', 't', async () => ({})), /faltan cuentas bancarias/)

  const leer = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
  const revision = leer('lib/contabilidad/revision.js')
  assert.match(revision, /conciliacion\(\{ saldoBanco: alBanco\.saldo, saldoLibros:/)
  assert.match(revision, /\.\.\.r\.zohoSinBanco, \.\.\.r\.zohoEnTransito/, 'lo que está en tránsito también separa los saldos')
  assert.match(revision, /bancosFuera: pick\('bancosFuera'\)/)
  const pantalla = leer('app/dashboard/contabilidad/page.js')
  assert.match(pantalla, /<Conciliacion k=\{c\.conciliacion\}/)
  assert.match(pantalla, /<BancosFuera lista=\{datos\.bancosFuera\?\.\[empresa\]\} \/>/)
})

test('la depreciación se copia del asiento del mes anterior solo si cuadra', () => {
  const modelo = { notes: 'Depreciacion a 3 años mobiliario', journal_date: '2026-11-30', reference_number: 'X', location_id: 'L1', line_items: [
    { account_id: 11, debit_or_credit: 'debit', amount: 109.88, description: 'Gasto', line_id: 'a', account_name: 'Gasto de depreciación', tags: [{ tag_id: 't', tag_option_id: 'o', tag_name: 'Centro' }] },
    { account_id: 22, debit_or_credit: 'credit', amount: 109.88, description: '', bcy_amount: 109.88 }] }
  assert.deepEqual(copiaAsiento(modelo, '2026-12-31'), { journal_date: '2026-12-31', notes: 'Depreciacion a 3 años mobiliario', location_id: 'L1', line_items: [
    { account_id: '11', debit_or_credit: 'debit', amount: 109.88, description: 'Gasto', tags: [{ tag_id: 't', tag_option_id: 'o' }] },
    { account_id: '22', debit_or_credit: 'credit', amount: 109.88 }] })
  const descuadrado = { ...modelo, line_items: [modelo.line_items[0], { ...modelo.line_items[1], amount: 100 }] }
  for (const malo of [descuadrado, { ...modelo, line_items: [modelo.line_items[0]] }, { ...modelo, notes: ' ' }, {}, null]) {
    assert.throws(() => copiaAsiento(malo, '2026-12-31'), (e) => /directamente en Zoho/.test(e.detalle))
  }
})

test('al cerrar se anota lo pendiente y se guarda la foto de los informes', () => {
  const banco = (extra) => ({ nombre: 'BG', extractoHasta: '2026-11-30', saldoBanco: 100, saldoLibros: 100, diferencia: 0, delMes: 0, porExplicar: 0, partidas: [{ clave: 'b1' }], ...extra })
  const e = { resultados: [{ nivel: 0, nombre: 'Utilidad', total: 50 }], balance: [{ nivel: 0, nombre: 'Activos', total: 900 }], depreciacion: { asientos: [], total: 0, faltan: [{ id: 'j2', nota: 'AMORTIZACIÓN', total: 190.83 }] },
    bancos: [banco(), banco({ nombre: 'SG', extractoHasta: '2026-11-20', porExplicar: -12.5 }), banco({ nombre: 'Visa', saldoBanco: null, diferencia: null, porExplicar: null })] }
  assert.deepEqual(pendientes(e, '2026-11-30'), ['SG: falta cargar el extracto hasta fin de mes', 'SG: diferencia por explicar de -12.50', 'Visa: sin saldo para comparar', 'Sin registrar este mes: AMORTIZACIÓN'])
  assert.deepEqual(pendientes({ ...e, bancos: [banco()], depreciacion: { faltan: [] } }, '2026-11-30'), [])
  const f = foto(e, '2026-11-30')
  assert.deepEqual([f.resultados, f.balance, f.depreciacion, f.pendientes.length, f.bancos[0]], [e.resultados, e.balance, 0, 4, { nombre: 'BG', saldoBanco: 100, saldoLibros: 100, diferencia: 0, porExplicar: 0 }])
  assert.equal(cambioDesdeCierre(e, JSON.parse(JSON.stringify(f))), false)
  assert.equal(cambioDesdeCierre({ ...e, resultados: [{ nivel: 0, nombre: 'Utilidad', total: 60 }] }, f), true, 'Zoho cambió después del cierre')
})

test('registrar la depreciación y cerrar el mes solo lo hacen el Master y la administradora, con datos válidos', () => {
  const acciones = readFileSync(new URL('../app/actions/contabilidad.js', import.meta.url), 'utf8')
  for (const nombre of ['asentarDepreciacion', 'cerrarMes']) {
    const cuerpo = acciones.slice(acciones.indexOf(`export async function ${nombre}(`)).split('\nexport ')[0]
    assert.match(cuerpo, /if \(!puedeDirigirCaja\(u\)\) return \{ error: 'No autorizado' \}\n  if \(!Object\.hasOwn\(ORGS_EMPRESA, String\(empresa\)\) \|\| !MES\.test/, nombre)
  }
})

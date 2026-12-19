import test from 'node:test'
import assert from 'node:assert/strict'
import { cruzar, esLote, motivo, normalizarZoho } from '../lib/contabilidad/cruce.mjs'
import { CUENTAS_ZOHO, movimientosZoho, facturasPorPagar, efectivo, faltaPermiso } from '../lib/contabilidad/zoho.mjs'
import { resumenFondo } from '../lib/contabilidad/efectivo.mjs'
import { CUENTAS } from '../lib/caja/semilla-datos.mjs'
import { soloDigitos } from '../lib/caja/extracto.mjs'

let n = 0
const b = (fecha, monto, memo) => ({ id: ++n, fecha, monto, memo })
// En Zoho el monto va sin signo; la dirección la da debit_or_credit (débito = entra al banco).
const z = (date, monto, transaction_type = 'customer_payment', extra = {}) => ({
  transaction_id: `z${++n}`, date, amount: Math.abs(monto), debit_or_credit: monto > 0 ? 'debit' : 'credit',
  transaction_type, status: 'manually_added', ...extra,
})

test('normalizarZoho: débito entra, crédito sale', () => {
  assert.equal(normalizarZoho(z('2026-12-01', 95)).monto, 95)
  assert.equal(normalizarZoho(z('2026-12-01', -1.9, 'expense')).monto, -1.9)
})

test('esLote reconoce la liquidación de tarjetas y el depósito de Yappy, no una transferencia', () => {
  assert.ok(esLote('REMISIÓN V/MC 016027875 LIQ. NO. 4071488'))
  assert.ok(esLote('REMISION CLAVE 016027875'))
  assert.ok(esLote('DEPOSITO YAPPY - alohapanama (4 TRANSACCIONES)'))
  assert.ok(!esLote('BANCA MOVIL TRANSFERENCIA DE AMY ELISA POLO'))
  assert.ok(!esLote('COMISIÓN V/MC 016027875 LIQ. NO. 4071488'))
})

test('uno a uno: mismo monto y dirección dentro de la tolerancia de días', () => {
  const banco = [b('2026-12-05', 95, 'BANCA MOVIL TRANSFERENCIA DE AMY POLO'), b('2026-12-05', -1362.2, 'BANCA EN LINEA INDALUZ'), b('2026-12-08', 40, 'DEPOSITO')]
  const zoho = [z('2026-12-04', 95), z('2026-12-05', -1362.2, 'vendor_payment'), z('2026-12-01', 40), z('2026-12-05', -95, 'expense')]
  const r = cruzar(banco, zoho, { gracia: 0 })
  assert.equal(r.calzados, 2)
  assert.deepEqual(r.bancoSinZoho.map((l) => l.monto), [40], 'el pago de 40 del día 1 queda a 7 días: no calza')
  assert.deepEqual(r.zohoSinBanco.map((x) => x.monto).sort((a, c) => a - c), [-95, 40], 'una salida de 95 no calza con una entrada de 95')
})

test('entre pagos del mismo monto gana el que nombra al pagador', () => {
  const banco = [b('2026-12-05', 95, 'BANCA MOVIL TRANSFERENCIA DE AMY ELISA POLO IM')]
  const zoho = [z('2026-12-05', 95, 'customer_payment', { payee: 'Grace Ríos' }), z('2026-12-04', 95, 'customer_payment', { payee: 'Amy Polo' })]
  const r = cruzar(banco, zoho, { gracia: 0 })
  assert.deepEqual(r.zohoSinBanco.map((x) => x.nombre), ['Grace Ríos'])
})

test('lote: la liquidación del banco calza con los pagos que suman lo mismo', () => {
  const banco = [b('2026-12-05', 843.5, 'REMISIÓN V/MC 016027875 LIQ. NO. 4071488'), b('2026-12-05', 95, 'REMISIÓN V/MC 016026382 LIQ. NO. 4071214'),
    b('2026-12-07', 111, 'REMISIÓN V/MC 016027875 LIQ. NO. 4073034')]
  const zoho = [z('2026-12-04', 120), z('2026-12-04', 120), z('2026-12-04', 95), z('2026-12-04', 216), z('2026-12-04', 292.5), z('2026-12-04', 95), z('2026-12-05', 108)]
  const r = cruzar(banco, zoho, { gracia: 0 })
  assert.equal(r.calzados, 2)
  assert.deepEqual(r.bancoSinZoho.map((l) => l.monto), [111])
  assert.deepEqual(r.zohoSinBanco.map((x) => x.monto), [108], 'el pago de 108 no forma ninguna liquidación')
})

test('un pago del banco calza con dos registros de Zoho que suman lo mismo', () => {
  const banco = [b('2026-11-26', -131.25, 'BANCA EN LINEA TRANSFERENCIA A KADO SEGUROS')]
  const zoho = [z('2026-11-26', -39.38, 'vendor_payment'), z('2026-11-26', -91.87, 'vendor_payment'), z('2026-11-26', -56, 'vendor_payment')]
  const r = cruzar(banco, zoho, { gracia: 0 })
  assert.equal(r.bancoSinZoho.length, 0)
  assert.deepEqual(r.zohoSinBanco.map((x) => x.monto), [-56])
})

test('lo que Zoho aún no categorizó no cuenta como registrado', () => {
  const banco = [b('2026-11-30', 85, 'REMISIÓN V/MC 016026566 LIQ. NO. 4065232')]
  const r = cruzar(banco, [z('2026-11-30', 85, 'deposit', { status: 'uncategorized' })])
  assert.deepEqual(r.bancoSinZoho.map((l) => l.monto), [85])
  assert.equal(r.zohoSinBanco.length, 0)
})

test('lo registrado en Zoho después del extracto queda en tránsito, no como faltante', () => {
  const banco = [b('2026-12-09', 100, 'BANCA MOVIL TRANSFERENCIA DE X')]
  const zoho = [z('2026-12-09', 100), z('2026-12-06', 50), z('2026-12-08', 60), z('2026-12-12', 97.5)]
  const r = cruzar(banco, zoho)
  assert.equal(r.hasta, '2026-12-09')
  assert.deepEqual(r.zohoSinBanco.map((x) => x.monto), [50])
  assert.equal(r.enTransito, 2)
  assert.equal(r.zohoEnTransito.length, 2)
})

test('desde: lo anterior sirve para calzar pero no se reporta', () => {
  const banco = [b('2026-11-20', 30, 'DEPOSITO'), b('2026-12-01', 95, 'BANCA MOVIL TRANSFERENCIA DE X')]
  const zoho = [z('2026-11-29', 95), z('2026-11-19', 70)]
  const r = cruzar(banco, zoho, { desde: '2026-11-25', gracia: 0 })
  assert.equal(r.calzados, 1)
  assert.equal(r.bancoSinZoho.length, 0)
  assert.equal(r.zohoSinBanco.length, 0)
})

test('motivo separa cobros, pagos y registros faltantes', () => {
  assert.match(motivo(b('2026-12-01', 85, 'x')), /Entró al banco/)
  assert.match(motivo(b('2026-12-01', 818, 'DEPOSITO YAPPY - alohapanama (8 TRANSACCIONES)')), /no suma este monto/)
  assert.match(motivo(b('2026-12-01', -85, 'x')), /Salió del banco/)
  assert.match(motivo(normalizarZoho(z('2026-12-01', 95))), /Pago de cliente/)
  assert.match(motivo(normalizarZoho(z('2026-12-01', -95, 'vendor_payment'))), /sin salida del banco/)
})

test('cada cuenta operativa de caja tiene su cuenta en Zoho', () => {
  for (const c of CUENTAS.filter((x) => x.tipo === 'operativa' || x.tipo === 'recaudadora')) {
    assert.ok(CUENTAS_ZOHO[soloDigitos(c.numero).slice(-4)], c.nombre)
  }
})

test('movimientosZoho pagina con rango de fechas y sin filter_by', async () => {
  const llamadas = []
  const consultar = async (orgId, path, filtros) => {
    llamadas.push({ orgId, path, filtros })
    return { banktransactions: [{ transaction_id: filtros.page }], page_context: { has_more_page: filtros.page === '1' } }
  }
  const todos = await movimientosZoho({ orgId: '667522360', accountId: 'A1' }, '2026-11-16', '2026-12-14', 'tok', consultar)
  assert.equal(todos.length, 2)
  assert.deepEqual(llamadas[0], { orgId: '667522360', path: 'banktransactions', filtros: { account_id: 'A1', date_start: '2026-11-16', date_end: '2026-12-14', per_page: '200', page: '1' } })
  await assert.rejects(movimientosZoho({ orgId: '1', accountId: 'A' }, 'a', 'b', 't', async () => ({ banktransactions: [] })), /paginación sin confirmar/)
})

test('facturasPorPagar deja solo las que tienen saldo, de la más vieja a la más nueva', async () => {
  const pedidos = []
  const consultar = async (orgId, path, filtros) => { pedidos.push([path, filtros]); return { bills: [
    { bill_id: 2, vendor_id: 77, vendor_name: ' Naturgy ', bill_number: 'F-2', due_date: '2026-12-01', balance: 169.41, has_attachment: true },
    { bill_id: 1, vendor_name: 'Indaluz', bill_number: 'F-1', due_date: '2025-06-14', balance: '1362.20' },
    { bill_id: 3, vendor_name: 'Pagada', bill_number: 'F-3', due_date: '2026-11-01', balance: 0 },
  ] } }
  assert.deepEqual(await facturasPorPagar('667522360', 't', consultar), [
    { id: '1', proveedorId: '', proveedor: 'Indaluz', numero: 'F-1', vencimiento: '2025-06-14', saldo: 1362.2, adjunto: false },
    { id: '2', proveedorId: '77', proveedor: 'Naturgy', numero: 'F-2', vencimiento: '2026-12-01', saldo: 169.41, adjunto: true },
  ])
  assert.deepEqual(pedidos, [['bills', { filter_by: 'Status.Unpaid', per_page: '200' }]])
})

test('efectivo: lo cobrado desde el último depósito, lo que quedó de antes y las cajas en negativo', async () => {
  const mov = (date, monto) => z(date, monto, monto > 0 ? 'customer_payment' : 'transfer_fund')
  const consultar = async (orgId, path, filtros) => path === 'bankaccounts'
    ? { bankaccounts: [
      { account_id: 'F1', account_name: 'Fondos sin depositar David', account_type: 'cash', is_active: true, balance: 1308 },
      { account_id: 'F2', account_name: 'Fondo sin Depositar Anclas Mall', account_type: 'cash', is_active: true, balance: 0 },
      { account_id: 'F3', account_name: 'Fondo Fijo Anclas Mall', account_type: 'cash', is_active: true, balance: -167.36 },
      { account_id: 'B1', account_name: 'Banco General', account_type: 'bank', is_active: true, balance: -5 },
    ] }
    : { banktransactions: filtros.account_id === 'F1'
      ? [mov('2026-12-15', 95), mov('2026-12-05', 108), mov('2026-11-30', 108), mov('2026-11-30', -429.04), mov('2026-11-30', -558.5), mov('2026-11-27', 108)] : [],
    page_context: { has_more_page: false } }
  const r = await efectivo('667522360', '2026-10-17', '2026-12-16', 't', consultar)
  assert.deepEqual(r.fondos, [{ id: 'F1', nombre: 'Fondos sin depositar David', saldo: 1308,
    deposito: { fecha: '2026-11-30', monto: 987.54 }, cobros: 2, cobrado: 203, desde: '2026-12-05', anterior: 1105 }])
  assert.deepEqual(r.negativas, [{ nombre: 'Fondo Fijo Anclas Mall', saldo: -167.36 }])
  assert.deepEqual(resumenFondo(140, [mov('2026-12-01', 50), mov('2026-12-03', 90)]),
    { saldo: 140, deposito: null, cobros: 2, cobrado: 140, desde: '2026-12-01', anterior: 0 })
})

test('faltaPermiso distingue el token sin permiso de otros errores', () => {
  assert.ok(faltaPermiso(new Error('Zoho org 667522360: consulta incompleta (HTTP 401, código 57)')))
  assert.ok(!faltaPermiso(new Error('Zoho org 667522360: consulta incompleta (HTTP 500, código undefined)')))
})

test('holgura: en el cierre, un pago que Zoho registró días después del banco es el mismo pago', () => {
  const banco = [b('2026-11-07', -2400, 'BANCA EN LINEA ALQUILER'), b('2026-11-07', -298.5, 'BANCA EN LINEA PH'), b('2026-11-08', -50, 'COMISION'), b('2026-11-25', 10, 'DEPOSITO')]
  const zoho = [z('2026-11-11', -2400, 'vendor_payment'), z('2026-11-11', -298.5, 'vendor_payment'), z('2026-11-20', -50, 'expense'), z('2026-11-25', 10)]
  const diario = cruzar(banco, zoho, { gracia: 0 })
  assert.deepEqual([diario.calzados, diario.bancoSinZoho.length, diario.zohoSinBanco.length], [1, 3, 3], 'la revisión diaria sigue con 3 días')
  const cierre = cruzar(banco, zoho, { gracia: 0, holgura: 7 })
  assert.equal(cierre.calzados, 3)
  assert.deepEqual([cierre.bancoSinZoho.map((l) => l.monto), cierre.zohoSinBanco.map((x) => x.monto)], [[-50], [-50]], 'a 12 días ya no es el mismo pago')
})

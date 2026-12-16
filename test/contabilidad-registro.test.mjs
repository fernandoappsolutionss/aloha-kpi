import test from 'node:test'
import assert from 'node:assert/strict'
import { proponer, registrar, firma, pista } from '../lib/contabilidad/registro.mjs'
import { sinRegistrar, CUENTAS_ZOHO, DIAS, MARGEN, cuentaZoho, faltaPermiso } from '../lib/contabilidad/zoho.mjs'
import * as semanas from '../lib/caja/semanas.mjs'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { puedeDirigirCaja } from '../lib/caja/direccion.mjs'

let n = 0
// Zoho da el monto sin signo; débito = entra al banco.
const z = (date, monto, transaction_type, status, extra = {}) => ({
  transaction_id: `9000000000000000${String(++n).padStart(3, '0')}`, date, amount: Math.abs(monto),
  debit_or_credit: monto > 0 ? 'debit' : 'credit', transaction_type, status, ...extra,
})
const renglon = (date, monto, description, extra = {}) => z(date, monto, '', 'uncategorized', { description, ...extra })
const CUENTA = { orgId: '667522360', accountId: 'BANCO1' }

test('propone calzar el renglón con el pago ya registrado y prefiere al que nombra el banco', () => {
  const pagoOtro = z('2026-12-14', -642, 'vendor_payment', 'manually_added', { payee: 'Otro Proveedor' })
  const pago = z('2026-12-14', -642, 'vendor_payment', 'manually_added', { payee: 'SERVATEC, S.A.' })
  const yaAtado = z('2026-12-14', -50, 'vendor_payment', 'matched', { payee: 'Refrigeración' })
  const cola = proponer([pagoOtro, pago, yaAtado,
    renglon('2026-12-14', -642, 'BANCA EN LINEA TRANSFERENCIA A xxxxxxxxx1234 SERVATEC, S.A.'),
    renglon('2026-12-14', -50, 'BANCA EN LINEA TRANSFERENCIA A xxxxxxxxx9 CESAR')])
  const [a, b] = cola.sort((x, y) => x.monto - y.monto)
  assert.deepEqual(a.propuesta.con.map((c) => c.id), [pago.transaction_id])
  assert.equal(firma(a.propuesta), `calzar:${pago.transaction_id}`)
  assert.equal(b.propuesta, null, 'un pago que ya está atado a otro renglón no se vuelve a ofrecer')
})

test('propone calzar el depósito de Yappy con los pagos que suman lo mismo, o nada si no suman', () => {
  const pagos = [128, 108, 142.75].map((m) => z('2026-12-14', m, 'customer_payment', 'manually_added'))
  const cola = proponer([...pagos, z('2026-12-14', 95, 'customer_payment', 'manually_added'),
    renglon('2026-12-15', 378.75, 'DEPOSITO YAPPY - alohapanama (3 TRANSACCIONES)'),
    renglon('2026-12-13', 420, 'DEPOSITO YAPPY - alohapanama (4 TRANSACCIONES)')])
  const lote = cola.find((l) => l.monto === 378.75)
  assert.deepEqual(lote.propuesta.con.map((c) => c.id).sort(), pagos.map((p) => p.transaction_id).sort())
  assert.equal(cola.find((l) => l.monto === 420).propuesta, null)
})

test('propone el gasto solo si las veces anteriores fueron todas a la misma cuenta', () => {
  const gasto = (date, monto, description, cuenta) => z(date, monto, 'expense', 'categorized', { description, offset_account_name: cuenta })
  const ultima = gasto('2026-12-15', -4.06, 'COMISION TRANSACCIONES YAPPY alohapanama', 'Costo Cargos y Comisión')
  const cola = proponer([
    gasto('2026-12-10', -1.28, 'COMISION TRANSACCIONES YAPPY alohapanama', 'Costo Cargos y Comisión'), ultima,
    gasto('2026-12-01', -3, 'ITBMS T/C', 'Gasto de ITBMS'), gasto('2026-12-02', -3, 'ITBMS T/C', 'ITBMS por servicio Tarjeta de credito'),
    gasto('2026-12-03', -9, 'CARGO UNICO', 'Costo Cargos y Comisión'),
    renglon('2026-12-16', -5.2, 'COMISION TRANSACCIONES YAPPY alohapanama'), renglon('2026-12-16', -3.1, 'ITBMS T/C'),
    renglon('2026-12-16', -9, 'CARGO UNICO'), renglon('2026-12-16', 5.2, 'COMISION TRANSACCIONES YAPPY alohapanama'),
  ])
  const por = (m) => cola.find((l) => l.monto === m).propuesta
  assert.deepEqual(por(-5.2), { accion: 'gasto', como: ultima.transaction_id, cuenta: 'Costo Cargos y Comisión', veces: 2 })
  assert.equal(por(-3.1), null, 'dos cuentas distintas en el historial: no se adivina')
  assert.equal(por(-9), null, 'una sola vez no es costumbre')
  assert.equal(por(5.2), null, 'una entrada de dinero no es un gasto')
})

test('pista explica qué falta en Zoho y solo nombra una factura si el banco nombra al proveedor', () => {
  const facturas = [{ numero: 'F-9', proveedor: 'MOVEMEDIA, S.A.', saldo: 400 }, { numero: 'F-3', proveedor: 'Cochez', saldo: 330 }]
  const l = (monto, detalle) => ({ monto, detalle })
  assert.match(pista(l(-400, 'BANCA EN LINEA TRANSFERENCIA A x1 MOVEMEDIA, S.A'), facturas), /factura F-9 de MOVEMEDIA/)
  assert.match(pista(l(-330, 'BANCA EN LINEA TRANSFERENCIA A x1 MOVEMEDIA, S.A'), facturas), /No hay pago ni factura/)
  assert.match(pista(l(-12, 'ALGO')), /No hay pago ni factura/)
  assert.match(pista(l(97.5, 'BANCA MOVIL TRANSFERENCIA DE ESILDA')), /No hay un pago de cliente/)
  assert.match(pista(l(818, 'DEPOSITO YAPPY - alohapanama (8 TRANSACCIONES)')), /no suman este depósito/)
})

// Zoho de mentira: guarda cada llamada y responde lo que se le programe por ruta.
function zohoFalso(respuestas) {
  const llamadas = []
  const consultar = async (orgId, path, filtros, token, cuerpo) => {
    llamadas.push({ orgId, path, filtros, cuerpo })
    const r = respuestas[cuerpo === undefined ? `GET ${path}` : `POST ${path}`]
    if (!r) throw new Error(`sin respuesta para ${path}`)
    return r
  }
  return { llamadas, consultar }
}

test('registrar calza con el id que ofrece Zoho, no con el de la lista de la cuenta', async () => {
  const pago = z('2026-12-14', -2234, 'vendor_payment', 'manually_added', { payee: 'MOVEMEDIA, S.A.' })
  const [linea] = proponer([pago, renglon('2026-12-14', -2234, 'BANCA EN LINEA TRANSFERENCIA A x1 MOVEMEDIA, S.A.')])
  const base = `banktransactions/uncategorized/${linea.id}/match`
  const { llamadas, consultar } = zohoFalso({
    [`GET ${base}`]: { matching_transactions: [
      { transaction_id: 'B1', transaction_type: 'bill', amount: 2234, date: '2026-12-14', contact_name: 'MOVEMEDIA, S.A.' },
      { transaction_id: 'P-OTRO', transaction_type: 'vendor_payment', amount: 2234, date: '2026-12-14', contact_name: 'Otro' },
      { transaction_id: 'P-REAL', transaction_type: 'vendor_payment', amount: 2234, date: '2026-12-14', contact_name: 'Movemedia, S.A.' },
    ] },
    [`POST ${base}`]: { code: 0 },
  })
  await registrar(CUENTA, linea, 'tok', consultar)
  assert.deepEqual(llamadas[0].filtros, { per_page: '200', date_before: '2026-12-15' })
  assert.deepEqual(llamadas[1], { orgId: '667522360', path: base, filtros: { account_id: 'BANCO1' },
    cuerpo: { transactions_to_be_matched: [{ transaction_id: 'P-REAL', transaction_type: 'vendor_payment' }] } })
})

test('registrar no escribe nada si Zoho ya no ofrece alguno de los registros', async () => {
  const pagos = [128, 108].map((m) => z('2026-12-14', m, 'customer_payment', 'manually_added'))
  const [linea] = proponer([...pagos, renglon('2026-12-15', 236, 'DEPOSITO YAPPY - alohapanama (2 TRANSACCIONES)')])
  const base = `banktransactions/uncategorized/${linea.id}/match`
  const { llamadas, consultar } = zohoFalso({ [`GET ${base}`]: { matching_transactions: [
    { transaction_id: 'C1', transaction_type: 'customer_payment', amount: 128, date: '2026-12-14' },
    { transaction_id: 'C2', transaction_type: 'customer_payment', amount: 108, date: '2026-12-13' },
  ] } })
  await assert.rejects(registrar(CUENTA, linea, 'tok', consultar), (e) => /ya no ofrece/.test(e.detalle))
  assert.equal(llamadas.length, 1)
})

test('registrar dos pagos iguales usa dos candidatos distintos', async () => {
  const pagos = [108, 108].map((m) => z('2026-12-14', m, 'customer_payment', 'manually_added'))
  const [linea] = proponer([...pagos, renglon('2026-12-15', 216, 'DEPOSITO YAPPY - alohapanama (2 TRANSACCIONES)')])
  const base = `banktransactions/uncategorized/${linea.id}/match`
  const { llamadas, consultar } = zohoFalso({
    [`GET ${base}`]: { matching_transactions: ['C1', 'C2'].map((id) => ({ transaction_id: id, transaction_type: 'customer_payment', amount: 108, date: '2026-12-14' })) },
    [`POST ${base}`]: { code: 0 },
  })
  await registrar(CUENTA, linea, 'tok', consultar)
  assert.deepEqual(llamadas[1].cuerpo.transactions_to_be_matched.map((t) => t.transaction_id).sort(), ['C1', 'C2'])
})

test('registrar el gasto copia la cuenta contable del gasto anterior y paga desde el banco', async () => {
  const gasto = (date, monto) => z(date, monto, 'expense', 'categorized', { description: 'COMISION TRANSACCIONES YAPPY alohapanama', offset_account_name: 'Costo Cargos y Comisión' })
  const ultima = gasto('2026-12-15', -4.06)
  const [linea] = proponer([gasto('2026-12-10', -1.28), ultima, renglon('2026-12-16', -5.2, 'COMISION TRANSACCIONES YAPPY alohapanama', { reference_number: '457' })])
  const destino = `banktransactions/uncategorized/${linea.id}/categorize/expenses`
  const { llamadas, consultar } = zohoFalso({
    [`GET expenses/${ultima.transaction_id}`]: { expense: { account_id: 'CTA-COMISION', tax_id: '', vendor_id: '' } },
    [`POST ${destino}`]: { code: 0 },
  })
  await registrar(CUENTA, linea, 'tok', consultar)
  assert.deepEqual(llamadas[1].cuerpo, { account_id: 'CTA-COMISION', paid_through_account_id: 'BANCO1', date: '2026-12-16', amount: 5.2,
    description: 'COMISION TRANSACCIONES YAPPY alohapanama', reference_number: '457' })
  await assert.rejects(registrar(CUENTA, { ...linea, propuesta: null }, 'tok', consultar), /sin propuesta/)
})

test('sinRegistrar pide la cola completa de la cuenta, sin fechas', async () => {
  const llamadas = []
  const consultar = async (orgId, path, filtros) => { llamadas.push(filtros); return { banktransactions: [{ transaction_id: '1' }], page_context: { has_more_page: false } } }
  assert.equal((await sinRegistrar(CUENTA, 'tok', consultar)).length, 1)
  assert.deepEqual(llamadas, [{ account_id: 'BANCO1', filter_by: 'Status.Uncategorized', per_page: '200', page: '1' }])
})

// Corre la Server Action real sustituyendo solo sus fronteras de E/S (mismo arnés que caja-actions).
function accion(dependencias, nombre = 'aprobarRegistro') {
  const fuente = readFileSync(new URL('../app/actions/contabilidad.js', import.meta.url), 'utf8')
    .replace(/^'use server'$/m, '').replace(/^import[\s\S]*?from .*$/gm, '').replace(/export /g, '')
  return vm.runInNewContext(`${fuente}\n;({ aprobarRegistro, getContabilidadDiaria, getCierreMensual })`, {
    ...semanas, DIAS, MARGEN, cuentaZoho, faltaPermiso, proponer, firma,
    zohoRefreshToken: async () => 'tok', zohoToken: async () => 'acc',
    listarCuentas: async () => [{ id: 3, empresa: 'ff', nombre: 'F&F BG', numero: '03-01-01-009550' }],
    puedeDirigirCaja, console: { error() {} }, textoPropuesta: (p) => `texto:${p.accion}`, guardarAprobacion: async () => {},
    ...dependencias,
  })[nombre]
}

test('la revisión la leen el Master y la administradora; los socios y el resto, no', async () => {
  const como = (u) => accion({ requireCurrentCaja: async () => { if (!u) throw new Error('no'); return u }, revisionDiaria: async () => ({ hoy: '2026-12-16' }) }, 'getContabilidadDiaria')()
  const master = await como({ rol: 'admin_master', email: 'fperez@teamsolutionss.com' })
  assert.equal(master.hoy, '2026-12-16')
  const carmen = await como({ rol: 'coordinador', email: 'admin@alohapanama.com' })
  assert.equal(carmen.hoy, '2026-12-16')
  assert.equal((await como({ rol: 'coordinador', email: 'vcampos@alohapanama.com' })).error, 'No autorizado')
  assert.equal((await como({ rol: 'admin_general', email: 'froberts@alohapanama.com' })).error, 'No autorizado')
  assert.equal((await como(null)).error, 'No autorizado')

  // El cierre mensual tiene la misma puerta.
  const cierre = (u) => accion({ requireCurrentCaja: async () => { if (!u) throw new Error('no'); return u }, cierreMensual: async (mes) => ({ mes }) }, 'getCierreMensual')('2026-11')
  assert.equal((await cierre({ rol: 'coordinador', email: 'admin@alohapanama.com' })).mes, '2026-11')
  assert.equal((await cierre({ rol: 'admin_master', email: 'fperez@teamsolutionss.com' })).mes, '2026-11')
  assert.equal((await cierre({ rol: 'admin_general', email: 'froberts@alohapanama.com' })).error, 'No autorizado')
  assert.equal((await cierre(null)).error, 'No autorizado')
})

test('aprobarRegistro solo escribe lo que se propone ahora, y solo para la administradora o el Master', async () => {
  const pago = z('2026-12-14', -642, 'vendor_payment', 'manually_added', { payee: 'SERVATEC, S.A.' })
  const fila = renglon('2026-12-14', -642, 'BANCA EN LINEA TRANSFERENCIA A x1 SERVATEC, S.A.')
  const escritos = []
  const zoho = { movimientosZoho: async () => [pago], sinRegistrar: async () => [fila], registrar: async (cuenta, linea) => { escritos.push([cuenta, linea.id, linea.propuesta.accion]) } }
  const vista = `calzar:${pago.transaction_id}`

  const ajeno = accion({ ...zoho, requireCurrentCaja: async () => { throw new Error('no') } })
  assert.equal((await ajeno(3, fila.transaction_id, vista)).error, 'No autorizado')
  // Los socios están en la lista de caja, pero no aprueban registros contables.
  const socio = accion({ ...zoho, requireCurrentCaja: async () => ({ id: 9, rol: 'admin_general', email: 'froberts@alohapanama.com' }) })
  assert.equal((await socio(3, fila.transaction_id, vista)).error, 'No autorizado')

  const historial = []
  const aprobar = accion({ ...zoho, guardarAprobacion: async (a) => { historial.push(a) }, requireCurrentCaja: async () => ({ id: 2, rol: 'coordinador', email: 'admin@alohapanama.com' }) })
  assert.match((await aprobar(3, fila.transaction_id, 'calzar:999')).error, /cambió en Zoho/, 'la propuesta ya no es la que vio')
  assert.match((await aprobar(3, '404', vista)).error, /cambió en Zoho/, 'el renglón ya no está en la cola')
  assert.equal((await aprobar(8, fila.transaction_id, vista)).error, 'Cuenta sin conexión a Zoho')
  assert.equal((await aprobar('3', fila.transaction_id, vista)).error, 'Solicitud inválida')
  assert.equal(escritos.length, 0)

  assert.equal((await aprobar(3, fila.transaction_id, vista)).ok, true)
  assert.deepEqual(escritos, [[CUENTAS_ZOHO[9550], fila.transaction_id, 'calzar']])
  // Queda quién aprobó, qué renglón y qué se registró; los intentos rechazados no dejan rastro.
  assert.equal(historial.length, 1)
  assert.deepEqual([historial[0].usuarioId, historial[0].cuentaId, historial[0].linea.id, historial[0].linea.monto, historial[0].registro], [2, 3, fila.transaction_id, -642, 'texto:calzar'])
  // Zoho ya quedó escrito: un fallo del historial no se le muestra a la persona como error.
  const sinHistorial = accion({ ...zoho, guardarAprobacion: async () => { throw new Error('tabla caída') }, requireCurrentCaja: async () => ({ id: 2, rol: 'coordinador', email: 'admin@alohapanama.com' }) })
  assert.equal((await sinHistorial(3, fila.transaction_id, vista)).ok, true)

  const rechazo = accion({ ...zoho, requireCurrentCaja: async () => ({ id: 1, rol: 'admin_master', email: 'fperez@teamsolutionss.com' }),
    registrar: async () => { throw Object.assign(new Error('Zoho org 1: consulta incompleta (HTTP 400, código 1002)'), { detalle: 'Transaction does not exist.' }) } })
  assert.equal((await rechazo(3, fila.transaction_id, vista)).error, 'Zoho no lo aceptó: Transaction does not exist.')
  const sinPermiso = accion({ ...zoho, requireCurrentCaja: async () => ({ id: 1, rol: 'admin_master', email: 'fperez@teamsolutionss.com' }),
    registrar: async () => { throw new Error('Zoho org 1: consulta incompleta (HTTP 401, código 57)') } })
  assert.match((await sinPermiso(3, fila.transaction_id, vista)).error, /vuelve a conectar/)
})

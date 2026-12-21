import test from 'node:test'
import assert from 'node:assert/strict'
import { proponer, registrar, firma, pista, patron, datosFactura, facturaDePago, adjuntarComprobante } from '../lib/contabilidad/registro.mjs'
import { sinRegistrar, CUENTAS_ZOHO, DIAS, MARGEN, cuentaZoho, faltaPermiso, cuentasDeGasto, extractoZohoHasta, proveedoresZoho } from '../lib/contabilidad/zoho.mjs'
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

const FACTURAS = [
  { id: 'B1', proveedorId: 'V1', proveedor: 'MOVEMEDIA, S.A.', numero: 'F-9', vencimiento: '2026-12-01', saldo: 355 },
  { id: 'B2', proveedorId: 'V1', proveedor: 'MOVEMEDIA, S.A.', numero: 'F-10', vencimiento: '2026-12-05', saldo: 440.36 },
  { id: 'B3', proveedorId: 'V2', proveedor: 'Servicios de Higiene Panamá', numero: 'H-1', vencimiento: '2026-12-05', saldo: 87 },
  { id: 'B4', proveedorId: 'V3', proveedor: 'Movemedia Internacional', numero: 'X-1', vencimiento: '2026-12-06', saldo: 990 },
]

test('propone registrar el pago a proveedor contra sus facturas solo si el banco lo nombra y la suma es exacta', () => {
  const por = (monto, detalle, facturas = FACTURAS) => proponer([renglon('2026-12-14', monto, detalle)], facturas)[0].propuesta
  const una = por(-355, 'BANCA EN LINEA TRANSFERENCIA A x1 MOVEMEDIA, S.A.')
  assert.deepEqual([una.accion, una.proveedorId, una.facturas], ['pago_proveedor', 'V1', [{ id: 'B1', numero: 'F-9', saldo: 355 }]])
  assert.equal(firma(una), 'pago:B1')
  const dos = por(-795.36, 'BANCA EN LINEA TRANSFERENCIA A x1 MOVEMEDIA, S.A.')
  assert.equal(firma(dos), 'pago:B1,B2', 'un pago que cubre dos facturas del mismo proveedor')
  assert.equal(por(-300, 'BANCA EN LINEA TRANSFERENCIA A x1 MOVEMEDIA, S.A.'), null, 'pago parcial: no se propone')
  assert.equal(por(-355, 'BANCA EN LINEA TRANSFERENCIA A x1 COCHEZ'), null, 'mismo monto pero el banco nombra a otro')
  assert.equal(por(-87, 'BANCA EN LINEA TRANSFERENCIA A x1 SERVATEC, S.A. SERVICIOS PANAMA'), null, 'una palabra genérica no identifica al proveedor')
  assert.equal(firma(por(-87, 'BANCA EN LINEA TRANSFERENCIA A x1 SERVICIOS DE HIGIENE')), 'pago:B3')
  assert.equal(por(355, 'BANCA EN LINEA TRANSFERENCIA DE MOVEMEDIA'), null, 'una entrada de dinero no paga una factura')
  const ambiguo = [...FACTURAS, { id: 'B5', proveedorId: 'V3', proveedor: 'Movemedia Internacional', numero: 'X-2', vencimiento: '2026-12-07', saldo: 355 }]
  assert.equal(por(-355, 'BANCA EN LINEA TRANSFERENCIA A x1 MOVEMEDIA, S.A.', ambiguo), null, 'dos proveedores calzan: decide una persona')
  assert.equal(por(-355, 'BANCA EN LINEA TRANSFERENCIA A x1 MOVEMEDIA, S.A.', []), null)
})

test('una factura no se ofrece a dos renglones, y lo que ya está en libros se calza antes que pagar de nuevo', () => {
  const [nuevo, viejo] = proponer([renglon('2026-12-15', -355, 'TRANSFERENCIA A x1 MOVEMEDIA'), renglon('2026-12-10', -355, 'TRANSFERENCIA A x1 MOVEMEDIA')], FACTURAS)
  assert.deepEqual([viejo.fecha, firma(viejo.propuesta), nuevo.fecha, nuevo.propuesta], ['2026-12-10', 'pago:B1', '2026-12-15', null])
  const pago = z('2026-12-14', -355, 'vendor_payment', 'manually_added', { payee: 'MOVEMEDIA, S.A.' })
  const [l] = proponer([pago, renglon('2026-12-14', -355, 'TRANSFERENCIA A x1 MOVEMEDIA')], FACTURAS)
  assert.equal(l.propuesta.accion, 'calzar')
})

test('registrar un pago a proveedor aplica el saldo completo de cada factura y nada más', async () => {
  const [linea] = proponer([renglon('2026-12-14', -795.36, 'BANCA EN LINEA TRANSFERENCIA A x1 MOVEMEDIA, S.A.', { reference_number: '8841' })], FACTURAS)
  const llamadas = []
  await registrar(CUENTA, linea, 'tok', async (...a) => { llamadas.push(a); return { code: 0 } })
  assert.equal(llamadas.length, 1, 'una sola escritura')
  const [org, path, filtros, , cuerpo] = llamadas[0]
  assert.deepEqual([org, path, filtros], [CUENTA.orgId, `banktransactions/uncategorized/${linea.id}/categorize/vendorpayments`, {}])
  assert.deepEqual(cuerpo, {
    vendor_id: 'V1', bills: [{ bill_id: 'B1', amount_applied: 355 }, { bill_id: 'B2', amount_applied: 440.36 }],
    paid_through_account_id: 'BANCO1', date: '2026-12-14', amount: 795.36,
    description: 'BANCA EN LINEA TRANSFERENCIA A x1 MOVEMEDIA, S.A.', reference_number: '8841',
  })
})

test('pista explica qué falta en Zoho y solo nombra una factura si el banco nombra al proveedor', () => {
  const facturas = [{ numero: 'F-9', proveedor: 'MOVEMEDIA, S.A.', saldo: 400 }, { numero: 'F-3', proveedor: 'Cochez', saldo: 330 }]
  const l = (monto, detalle) => ({ monto, detalle })
  assert.match(pista(l(-330, 'BANCA EN LINEA TRANSFERENCIA A x1 MOVEMEDIA, S.A'), facturas), /MOVEMEDIA, S\.A\. tiene 1 facturas por pagar.*falta cargar la factura de este pago/)
  assert.match(pista(l(-330, 'BANCA EN LINEA TRANSFERENCIA A x1 OTRO'), facturas), /No hay pago ni factura/)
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

test('lo que la administradora indicó se propone solo la próxima vez, y gana a la costumbre', () => {
  const reglas = [{ patron: patron('BANCA EN LINEA TRANSFERENCIA A x1 NATURGY 8841'), cuentaId: 'CTA-LUZ', cuenta: 'Electricidad' }]
  const por = (monto, detalle, r = reglas) => proponer([renglon('2026-12-16', monto, detalle)], [], r)[0].propuesta
  const p = por(-169.41, 'BANCA EN LINEA TRANSFERENCIA A x1 NATURGY 9902')
  assert.deepEqual([p.accion, p.cuentaId, p.cuenta, firma(p)], ['gasto_cuenta', 'CTA-LUZ', 'Electricidad', 'cuenta:CTA-LUZ'], 'mismo texto con otros números')
  assert.equal(por(-169.41, 'BANCA EN LINEA TRANSFERENCIA A x1 COCHEZ 9902'), null)
  assert.equal(por(169.41, 'BANCA EN LINEA TRANSFERENCIA A x1 NATURGY 9902'), null, 'una entrada no es un gasto')
  assert.equal(por(-169.41, 'BANCA EN LINEA TRANSFERENCIA A x1 NATURGY 9902', []), null)
  assert.equal(firma(proponer([renglon('2026-12-16', -355, 'BANCA EN LINEA TRANSFERENCIA A x1 MOVEMEDIA, S.A.')], FACTURAS,
    [{ patron: patron('BANCA EN LINEA TRANSFERENCIA A x1 MOVEMEDIA, S.A.'), cuentaId: 'X', cuenta: 'X' }])[0].propuesta), 'pago:B1', 'con la factura cargada se paga la factura')
})

test('registrar un gasto indicado usa la cuenta contable elegida y paga desde el banco, en una sola escritura', async () => {
  const [linea] = proponer([renglon('2026-12-16', -169.41, 'TRANSFERENCIA A x1 NATURGY', { reference_number: '77' })])
  const destino = `banktransactions/uncategorized/${linea.id}/categorize/expenses`
  const { llamadas, consultar } = zohoFalso({ [`POST ${destino}`]: { code: 0 } })
  await registrar(CUENTA, { ...linea, propuesta: { accion: 'gasto_cuenta', cuentaId: 'CTA-LUZ', cuenta: 'Electricidad' } }, 'tok', consultar)
  assert.equal(llamadas.length, 1)
  assert.deepEqual(llamadas[0].cuerpo, { account_id: 'CTA-LUZ', paid_through_account_id: 'BANCO1', date: '2026-12-16', amount: 169.41, description: 'TRANSFERENCIA A x1 NATURGY', reference_number: '77' })
})

test('cuentasDeGasto trae las cuentas activas en orden y extractoZohoHasta el último día cargado', async () => {
  const pedidos = []
  const consultar = async (orgId, path, filtros) => { pedidos.push([path, filtros]); return path === 'chartofaccounts'
    ? { chartofaccounts: [{ account_id: 2, account_name: ' Útiles ' }, { account_id: 1, account_name: 'Alquiler' }, { account_id: 3, account_name: 'Vieja', is_active: false }] }
    : { statement: { to_date: '2026-12-11' } } }
  assert.deepEqual(await cuentasDeGasto('667522360', 't', consultar), [{ id: '1', nombre: 'Alquiler' }, { id: '2', nombre: 'Útiles' }])
  assert.equal(await extractoZohoHasta(CUENTA, 't', consultar), '2026-12-11')
  assert.deepEqual(pedidos, [['chartofaccounts', { filter_by: 'AccountType.Expense', per_page: '200', page: '1' }], ['bankaccounts/BANCO1/statement/lastimported', {}]])
  assert.equal(await extractoZohoHasta(CUENTA, 't', async () => { throw new Error('x') }), null, 'si Zoho no lo dice, no se oculta nada')
  await assert.rejects(cuentasDeGasto('667522360', 't', async () => ({})), /faltan cuentas contables/)
})

// Corre la Server Action real sustituyendo solo sus fronteras de E/S (mismo arnés que caja-actions).
function accion(dependencias, nombre = 'aprobarRegistro') {
  const fuente = readFileSync(new URL('../app/actions/contabilidad.js', import.meta.url), 'utf8')
    .replace(/^'use server'$/m, '').replace(/^import[\s\S]*?from .*$/gm, '').replace(/export /g, '')
  return vm.runInNewContext(`${fuente}\n;({ aprobarRegistro, getContabilidadDiaria, getCierreMensual, indicarGasto, cargarFacturaPago })`, {
    ...semanas, DIAS, MARGEN, cuentaZoho, faltaPermiso, proponer, firma, patron, datosFactura, reglasGasto: async () => [], guardarRegla: async () => {},
    zohoRefreshToken: async () => 'tok', zohoToken: async () => 'acc',
    listarCuentas: async () => [{ id: 3, empresa: 'ff', nombre: 'F&F BG', numero: '03-01-01-009550' }],
    puedeDirigirCaja, facturasPorPagar: async () => [], console: { error() {} }, textoPropuesta: (p) => `texto:${p.accion}`, guardarAprobacion: async () => {},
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

  // Pago a proveedor: las facturas se leen de nuevo al aprobar; si ya no están por pagar, no se escribe.
  const suelto = renglon('2026-12-14', -355, 'BANCA EN LINEA TRANSFERENCIA A x1 MOVEMEDIA, S.A.')
  const pagos = []
  const conFactura = (facturas) => accion({ movimientosZoho: async () => [], sinRegistrar: async () => [suelto], facturasPorPagar: async (org) => { assert.equal(org, CUENTAS_ZOHO[9550].orgId); return facturas },
    registrar: async (_c, linea) => { pagos.push(firma(linea.propuesta)) }, requireCurrentCaja: async () => ({ id: 2, rol: 'coordinador', email: 'admin@alohapanama.com' }) })
  assert.match((await conFactura([])(3, suelto.transaction_id, 'pago:B1')).error, /cambió en Zoho/, 'la factura ya se pagó')
  assert.match((await conFactura(async () => { throw new Error('x') })(3, suelto.transaction_id, 'pago:B1')).error, /cambió en Zoho|No se pudo/)
  assert.equal(pagos.length, 0)
  assert.equal((await conFactura(FACTURAS)(3, suelto.transaction_id, 'pago:B1')).ok, true)
  assert.deepEqual(pagos, ['pago:B1'])

  const rechazo = accion({ ...zoho, requireCurrentCaja: async () => ({ id: 1, rol: 'admin_master', email: 'fperez@teamsolutionss.com' }),
    registrar: async () => { throw Object.assign(new Error('Zoho org 1: consulta incompleta (HTTP 400, código 1002)'), { detalle: 'Transaction does not exist.' }) } })
  assert.equal((await rechazo(3, fila.transaction_id, vista)).error, 'Zoho no lo aceptó: Transaction does not exist.')
  const sinPermiso = accion({ ...zoho, requireCurrentCaja: async () => ({ id: 1, rol: 'admin_master', email: 'fperez@teamsolutionss.com' }),
    registrar: async () => { throw new Error('Zoho org 1: consulta incompleta (HTTP 401, código 57)') } })
  assert.match((await sinPermiso(3, fila.transaction_id, vista)).error, /vuelve a conectar/)
})

test('indicarGasto registra el renglón en la cuenta elegida, lo recuerda si se pide y solo para la administradora o el Master', async () => {
  const salida = renglon('2026-12-16', -169.41, 'BANCA EN LINEA TRANSFERENCIA A x1 NATURGY 8841')
  const entrada = renglon('2026-12-16', 97.5, 'BANCA MOVIL TRANSFERENCIA DE ESILDA')
  const hechos = { registros: [], reglas: [], historial: [] }
  const como = (u, extra = {}) => accion({
    requireCurrentCaja: async () => { if (!u) throw new Error('no'); return u },
    sinRegistrar: async () => [salida, entrada], cuentasDeGasto: async (org) => { assert.equal(org, CUENTAS_ZOHO[9550].orgId); return [{ id: '901', nombre: 'Electricidad' }] },
    registrar: async (cuenta, linea) => { hechos.registros.push([cuenta.accountId, linea.id, linea.propuesta]) },
    guardarRegla: async (r) => { hechos.reglas.push(r) }, guardarAprobacion: async (a) => { hechos.historial.push(a.registro) }, ...extra,
  }, 'indicarGasto')
  const carmen = { id: 2, rol: 'coordinador', email: 'admin@alohapanama.com' }
  for (const u of [null, { id: 5, rol: 'coordinador', email: 'vcampos@alohapanama.com' }, { id: 6, rol: 'admin_master', email: 'otro@alohapanama.com' }]) {
    assert.equal((await como(u)(3, salida.transaction_id, '901', true)).error, 'No autorizado')
  }
  for (const mala of [['3', salida.transaction_id, '901', true], [3, 'abc', '901', true], [3, salida.transaction_id, "1' OR 1", true], [3, salida.transaction_id, '901', 'si']]) {
    assert.equal((await como(carmen)(...mala)).error, 'Solicitud inválida')
  }
  assert.match((await como(carmen)(3, salida.transaction_id, '999', true)).error, /ya no están así en Zoho/, 'una cuenta contable que Zoho no tiene')
  assert.match((await como(carmen)(3, '424242', '901', true)).error, /ya no están así en Zoho/, 'un renglón que ya no está en la cola')
  assert.match((await como(carmen)(3, entrada.transaction_id, '901', true)).error, /Solo una salida/)
  assert.deepEqual(hechos, { registros: [], reglas: [], historial: [] }, 'nada de lo anterior escribió')

  assert.equal((await como(carmen)(3, salida.transaction_id, '901', true)).ok, true)
  // Los objetos vienen de otro contexto de ejecución: se comparan por su contenido.
  const plano = (x) => JSON.parse(JSON.stringify(x))
  assert.deepEqual(plano(hechos.registros), [[CUENTAS_ZOHO[9550].accountId, String(salida.transaction_id), { accion: 'gasto_cuenta', cuentaId: '901', cuenta: 'Electricidad' }]])
  assert.deepEqual(plano(hechos.reglas), [{ empresa: 'ff', patron: patron(salida.description), cuentaId: '901', cuenta: 'Electricidad', usuarioId: 2 }])
  assert.match(hechos.historial[0], /Electricidad.*por indicación/)

  assert.equal((await como({ id: 1, rol: 'admin_master', email: 'fperez@teamsolutionss.com' })(3, salida.transaction_id, '901', false)).ok, true)
  assert.equal(hechos.reglas.length, 1, 'sin «recordar» no se guarda la regla')
  // Zoho ya quedó escrito: un fallo al guardar la regla no se reporta como fallo del registro.
  assert.equal((await como(carmen, { guardarRegla: async () => { throw new Error('bd') } })(3, salida.transaction_id, '901', true)).ok, true)
  const rechazo = Object.assign(new Error('x'), { detalle: 'La cuenta está inactiva' })
  assert.match((await como(carmen, { registrar: async () => { throw rechazo } })(3, salida.transaction_id, '901', true)).error, /Zoho no lo aceptó: La cuenta está inactiva/)
})

test('aprobarRegistro aprueba lo aprendido solo si la regla sigue siendo la misma', async () => {
  const salida = renglon('2026-12-16', -169.41, 'BANCA EN LINEA TRANSFERENCIA A x1 NATURGY 8841')
  const regla = (empresa, cuentaId) => [{ empresa, patron: patron(salida.description), cuentaId, cuenta: 'Electricidad' }]
  const escritos = []
  const con = (reglas) => accion({ movimientosZoho: async () => [], sinRegistrar: async () => [salida], reglasGasto: async () => reglas,
    registrar: async (_c, linea) => { escritos.push(firma(linea.propuesta)) }, requireCurrentCaja: async () => ({ id: 2, rol: 'coordinador', email: 'admin@alohapanama.com' }) })
  assert.match((await con(regla('altavia', '901'))(3, salida.transaction_id, 'cuenta:901')).error, /cambió en Zoho/, 'la regla de otra empresa no aplica')
  assert.match((await con(regla('ff', '777'))(3, salida.transaction_id, 'cuenta:901')).error, /cambió en Zoho/, 'la regla cambió desde que se vio la pantalla')
  assert.equal((await con(regla('ff', '901'))(3, salida.transaction_id, 'cuenta:901')).ok, true)
  assert.deepEqual(escritos, ['cuenta:901'])
})

test('una sugerencia de la IA se muestra como tal y, al aprobarla, pasa a ser regla de la persona', async () => {
  const salida = renglon('2026-12-16', -169.41, 'BANCA EN LINEA TRANSFERENCIA A x1 NATURGY 8841')
  const deIA = [{ empresa: 'ff', patron: patron(salida.description), cuentaId: '901', cuenta: 'Electricidad', origen: 'ia' }]
  const [l] = proponer([salida], [], deIA)
  assert.deepEqual({ ...l.propuesta }, { accion: 'gasto_cuenta', cuentaId: '901', cuenta: 'Electricidad', origen: 'ia' })
  assert.equal(firma(l.propuesta), 'cuenta:901')
  assert.equal(proponer([salida], [], [{ ...deIA[0], origen: 'persona' }])[0].propuesta.origen, undefined)

  const guardadas = []
  const aprobar = (reglas, extra = {}) => accion({ movimientosZoho: async () => [], sinRegistrar: async () => [salida], reglasGasto: async () => reglas, registrar: async () => {},
    guardarRegla: async (r) => { guardadas.push(r) }, requireCurrentCaja: async () => ({ id: 2, rol: 'coordinador', email: 'admin@alohapanama.com' }), ...extra })
  assert.equal((await aprobar(deIA)(3, salida.transaction_id, 'cuenta:901')).ok, true)
  assert.deepEqual(JSON.parse(JSON.stringify(guardadas)), [{ empresa: 'ff', patron: patron(salida.description), cuentaId: '901', cuenta: 'Electricidad', usuarioId: 2 }])
  assert.equal((await aprobar([{ ...deIA[0], origen: 'persona' }])(3, salida.transaction_id, 'cuenta:901')).ok, true)
  assert.equal(guardadas.length, 1, 'lo que ya es regla de la persona no se vuelve a guardar')
  assert.equal((await aprobar(deIA, { guardarRegla: async () => { throw new Error('bd') } })(3, salida.transaction_id, 'cuenta:901')).ok, true, 'Zoho ya quedó escrito')
})

// Formulario «Tengo la factura de este pago», con un proveedor y una cuenta inventados.
const formulario = (campos) => { const fd = new FormData(); for (const [k, v] of Object.entries(campos)) fd.set(k, v); return fd }
const BASE = { cuentaId: '3', lineaId: '777', cuentaGastoId: '901', proveedorId: '55', numero: 'F-001/26' }

test('la factura de un pago se valida antes de tocar Zoho', () => {
  assert.deepEqual(datosFactura(formulario(BASE)), { cuentaId: 3, lineaId: '777', cuentaGastoId: '901', proveedorId: '55', proveedorNuevo: '', numero: 'F-001/26', archivo: null })
  assert.equal(datosFactura(formulario({ ...BASE, proveedorId: '', proveedorNuevo: '  Papelería   Ñandú  ' })).proveedorNuevo, 'Papelería Ñandú')
  for (const mala of [{ lineaId: 'abc' }, { cuentaGastoId: "1' OR 1" }, { cuentaId: '3.5' }, { proveedorId: '' }, { proveedorNuevo: 'Los dos a la vez' }, { proveedorId: 'x1' }]) {
    assert.equal(datosFactura(formulario({ ...BASE, ...mala })).error, 'Solicitud inválida', JSON.stringify(mala))
  }
  assert.match(datosFactura(formulario({ ...BASE, proveedorId: '', proveedorNuevo: 'A' })).error, /entre 2 y 120/)
  for (const numero of ['', '<script>', 'x'.repeat(51)]) assert.match(datosFactura(formulario({ ...BASE, numero })).error, /número de la factura/)
  const pdf = new File(['%PDF'], 'factura.pdf', { type: 'application/pdf' })
  assert.equal(datosFactura(formulario({ ...BASE, archivo: pdf })).archivo.name, 'factura.pdf')
  assert.equal(datosFactura(formulario({ ...BASE, archivo: new File([], 'vacio.pdf', { type: 'application/pdf' }) })).archivo, null, 'sin archivo elegido el navegador manda uno vacío')
  assert.match(datosFactura(formulario({ ...BASE, archivo: new File(['MZ'], 'virus.exe', { type: 'application/x-msdownload' }) })).error, /PDF, JPG o PNG/)
  assert.match(datosFactura(formulario({ ...BASE, archivo: new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'g.pdf', { type: 'application/pdf' }) })).error, /hasta 4 MB/)
})

test('cargar la factura crea lo que falta en Zoho y, al reintentar, no duplica ni el proveedor ni la factura', async () => {
  const linea = { id: '777', fecha: '2026-12-16', monto: -169.41, detalle: 'TRANSFERENCIA A PAPELERIA' }
  const zoho = () => { const escritos = []; return { escritos, consultar: async (org, path, filtros, _t, cuerpo) => { escritos.push([org, path, cuerpo]); return path === 'contacts' ? { contact: { contact_id: 88 } } : { bill: { bill_id: 4001 } } } } }
  const proveedores = [{ id: '55', nombre: 'Papelería Ñandú' }]
  const pedir = (d, estado, z) => facturaDePago(CUENTA, linea, { ...datosFactura(formulario({ ...BASE, ...d })) }, { proveedores, facturas: [], ...estado }, 't', z.consultar)

  const a = zoho()
  assert.deepEqual(await pedir({}, {}, a), { accion: 'pago_proveedor', proveedorId: '55', proveedor: 'Papelería Ñandú', facturas: [{ id: '4001', numero: 'F-001/26', saldo: 169.41 }] })
  assert.deepEqual(a.escritos, [['667522360', 'bills', { vendor_id: '55', bill_number: 'F-001/26', date: '2026-12-16', due_date: '2026-12-16', line_items: [{ account_id: '901', rate: 169.41, quantity: 1 }] }]])

  // Proveedor nuevo: se crea como proveedor y la factura va a su nombre.
  const b = zoho()
  const nueva = await pedir({ proveedorId: '', proveedorNuevo: 'Ferretería Inventada' }, {}, b)
  assert.deepEqual(b.escritos[0], ['667522360', 'contacts', { contact_name: 'Ferretería Inventada', contact_type: 'vendor' }])
  assert.deepEqual([nueva.proveedorId, nueva.proveedor, b.escritos[1][2].vendor_id], ['88', 'Ferretería Inventada', '88'])

  // Reintento: el «nuevo» ya existe (con otras mayúsculas y tildes) y su factura sigue por pagar por ese monto.
  const c = zoho()
  const otraVez = await pedir({ proveedorId: '', proveedorNuevo: 'papeleria ñandu' }, { facturas: [{ id: 'B9', proveedorId: '55', numero: 'f-001/26', saldo: 169.41 }] }, c)
  assert.deepEqual([otraVez.proveedorId, otraVez.facturas[0].id, c.escritos.length], ['55', 'B9', 0])
  // Mismo número pero otro saldo u otro proveedor no es la misma factura: se crea.
  const d = zoho()
  await pedir({}, { facturas: [{ id: 'B9', proveedorId: '55', numero: 'F-001/26', saldo: 100 }, { id: 'B8', proveedorId: '66', numero: 'F-001/26', saldo: 169.41 }] }, d)
  assert.equal(d.escritos.length, 1)

  const e = zoho()
  await assert.rejects(pedir({ proveedorId: '404' }, {}, e), (x) => /ya no está en Zoho/.test(x.detalle))
  await assert.rejects(facturaDePago(CUENTA, linea, datosFactura(formulario(BASE)), { proveedores, facturas: [] }, 't', async () => ({})), /no devolvió la factura/)
  assert.equal(e.escritos.length, 0)

  // El comprobante viaja como archivo en el campo que pide Zoho.
  const adjuntos = []
  await adjuntarComprobante('667522360', 'B 9', new File(['%PDF'], 'factura.pdf', { type: 'application/pdf' }), 't', async (...x) => { adjuntos.push(x) })
  assert.deepEqual([adjuntos[0][0], adjuntos[0][1]], ['667522360', 'bills/B%209/attachment'])
  assert.equal(adjuntos[0][4].get('attachment').name, 'factura.pdf')
})

test('los proveedores se leen de Zoho sin clientes ni inactivos', async () => {
  const pedidos = []
  const consultar = async (org, path, filtros) => { pedidos.push([path, filtros]); return { contacts: [
    { contact_id: 2, contact_name: ' Zeta Suministros ', contact_type: 'vendor', status: 'active' }, { contact_id: 1, contact_name: 'Ábaco Papelería', contact_type: 'vendor' },
    { contact_id: 3, contact_name: 'Familia Inventada', contact_type: 'customer' }, { contact_id: 4, contact_name: 'Proveedor Viejo', contact_type: 'vendor', status: 'inactive' }] } }
  assert.deepEqual(await proveedoresZoho('667522360', 't', consultar), [{ id: '1', nombre: 'Ábaco Papelería' }, { id: '2', nombre: 'Zeta Suministros' }])
  assert.deepEqual(pedidos, [['contacts', { contact_type: 'vendor', per_page: '200', page: '1' }]])
  await assert.rejects(proveedoresZoho('667522360', 't', async () => ({})), /faltan proveedores/)
})

test('cargarFacturaPago carga la factura, registra el pago y avisa bien cuando algo queda a medias', async () => {
  const salida = renglon('2026-12-16', -169.41, 'BANCA EN LINEA TRANSFERENCIA A x1 PAPELERIA')
  const entrada = renglon('2026-12-16', 97.5, 'BANCA MOVIL TRANSFERENCIA DE ESILDA')
  const pdf = new File(['%PDF'], 'factura.pdf', { type: 'application/pdf' })
  const hechos = { facturas: [], pagos: [], historial: [], adjuntos: [] }
  const como = (u, extra = {}) => accion({
    requireCurrentCaja: async () => { if (!u) throw new Error('no'); return u },
    sinRegistrar: async () => [salida, entrada], cuentasDeGasto: async () => [{ id: '901', nombre: 'Papelería y útiles' }],
    proveedoresZoho: async (org) => { assert.equal(org, CUENTAS_ZOHO[9550].orgId); return [{ id: '55', nombre: 'Papelería Ñandú' }] },
    facturaDePago: async (cuenta, linea, d, estado) => { hechos.facturas.push([cuenta.orgId, linea.id, d.numero, estado.proveedores.length]); return { accion: 'pago_proveedor', proveedorId: '55', proveedor: 'Papelería Ñandú', facturas: [{ id: 'B1', numero: d.numero, saldo: 169.41 }] } },
    registrar: async (cuenta, linea) => { hechos.pagos.push([cuenta.accountId, linea.id, firma(linea.propuesta)]) },
    adjuntarComprobante: async (org, id, archivo) => { hechos.adjuntos.push([org, id, archivo.name]) },
    guardarAprobacion: async (a) => { hechos.historial.push(a.registro) }, ...extra,
  }, 'cargarFacturaPago')
  const carmen = { id: 2, rol: 'coordinador', email: 'admin@alohapanama.com' }
  const con = (d = {}) => formulario({ ...BASE, lineaId: salida.transaction_id, ...d })

  for (const u of [null, { id: 5, rol: 'coordinador', email: 'vcampos@alohapanama.com' }, { id: 9, rol: 'admin_general', email: 'froberts@alohapanama.com' }]) assert.equal((await como(u)(con())).error, 'No autorizado')
  assert.equal((await como(carmen)(con({ numero: '' }))).error.includes('número de la factura'), true)
  assert.match((await como(carmen)(con({ cuentaGastoId: '999' }))).error, /ya no están así en Zoho/)
  assert.match((await como(carmen)(con({ lineaId: '424242' }))).error, /ya no están así en Zoho/)
  assert.match((await como(carmen)(con({ lineaId: entrada.transaction_id }))).error, /Solo una salida/)
  assert.equal((await como(carmen)(con({ cuentaId: '8' }))).error, 'Cuenta sin conexión a Zoho')
  assert.deepEqual(hechos, { facturas: [], pagos: [], historial: [], adjuntos: [] }, 'nada de lo anterior escribió')

  assert.deepEqual(JSON.parse(JSON.stringify(await como(carmen)(con({ archivo: pdf })))), { ok: true })
  assert.deepEqual(hechos.facturas, [[CUENTAS_ZOHO[9550].orgId, String(salida.transaction_id), 'F-001/26', 1]])
  assert.deepEqual(hechos.pagos, [[CUENTAS_ZOHO[9550].accountId, String(salida.transaction_id), 'pago:B1']])
  assert.deepEqual(hechos.adjuntos, [[CUENTAS_ZOHO[9550].orgId, 'B1', 'factura.pdf']])
  assert.match(hechos.historial[0], /Factura F-001\/26 de Papelería Ñandú cargada en «Papelería y útiles» y pagada/)

  // El comprobante falla: lo registrado se queda y se dice qué falta.
  const sinAdjunto = await como(carmen, { adjuntarComprobante: async () => { throw new Error('x') } })(con({ archivo: pdf }))
  assert.equal(sinAdjunto.ok, true)
  assert.match(sinAdjunto.aviso, /comprobante no se pudo adjuntar/)
  assert.equal((await como(carmen)(con())).aviso, undefined, 'sin archivo no se adjunta nada')
  assert.equal(hechos.adjuntos.length, 1)

  // La factura se cargó y el pago no: se dice exactamente eso, y que reintentar no duplica.
  const medias = await como(carmen, { registrar: async () => { throw Object.assign(new Error('x'), { detalle: 'Transaction does not exist.' }) } })(con())
  assert.match(medias.error, /quedó cargada en Zoho, pero el pago no se registró \(Zoho no lo aceptó: Transaction does not exist\.\).*no se duplicará/)
  const rechazo = await como(carmen, { facturaDePago: async () => { throw Object.assign(new Error('x'), { detalle: 'Bill number already exists.' }) } })(con())
  assert.equal(rechazo.error, 'Zoho no lo aceptó: Bill number already exists.')
  const sinPermiso = await como(carmen, { facturaDePago: async () => { throw new Error('Zoho org 1: consulta incompleta (HTTP 401, código 57)') } })(con())
  assert.match(sinPermiso.error, /permiso para cargar facturas.*volver a conectar/)
})

test('la pantalla aprueba varios renglones de una vez sin incluir las sugerencias de la IA', () => {
  const pantalla = readFileSync(new URL('../app/dashboard/contabilidad/page.js', import.meta.url), 'utf8')
  assert.match(pantalla, /const listos = lista\.filter\(\(l\) => l\.firma && !l\.ia && estados\[l\.id\] !== 'hecho'\)/)
  assert.match(pantalla, /for \(const l of listos\) \{[\s\S]*await aprobarRegistro\(cuenta\.id, l\.id, l\.firma\)/, 'cada renglón pasa por la misma acción que «Aprobar», que vuelve a leer Zoho')
  assert.match(pantalla, /onClick=\{\(\) => setLote\('confirmar'\)\}/, 'antes de registrar varios se pide confirmar')
  assert.match(readFileSync(new URL('../lib/contabilidad/revision.js', import.meta.url), 'utf8'), /ia: l\.propuesta\?\.origen === 'ia'/)
})

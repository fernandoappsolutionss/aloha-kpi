import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cuerpoExtracto, enviarPendientes } from '../lib/contabilidad/extracto-zoho.mjs'

const CUENTA = { id: 7, numero: '00-00-00-9550' } // termina en 9550: F&F · Banco General
const MOVS = [
  { fecha: '2026-12-16', monto: 120.5, memo: 'DEPOSITO YAPPY', fitid: 'A1' },
  { fecha: '2026-12-15', monto: -40, memo: 'PAGO LUZ', fitid: 'A2' },
]

// Repo y Zoho de mentira: guardan lo que se les pide para poder mirarlo.
function escenario({ enviadoHasta = null, zohoHasta = '2026-12-14', fallaZoho = false } = {}) {
  const visto = { pedidos: [], marcas: [], filtros: null }
  const repo = {
    marca: async () => ({ tope: 90, enviadoHasta }),
    pendientes: async (_id, filtros) => { visto.filtros = filtros; return MOVS },
    guardarMarca: async (_id, tope) => { visto.marcas.push(tope) },
  }
  const consultar = async (orgId, path, _filtros, _token, cuerpo) => {
    visto.pedidos.push({ orgId, path, cuerpo })
    if (path.endsWith('lastimported')) return { statement: { to_date: zohoHasta } }
    if (fallaZoho) throw new Error('Zoho org: consulta incompleta (HTTP 400, código 2)')
    return { code: 0 }
  }
  return { visto, repo, consultar }
}

test('el extracto va a Zoho con el signo del libro del banco: lo que entra es débito y lo que sale es crédito', () => {
  assert.deepEqual(cuerpoExtracto('C1', MOVS), {
    account_id: 'C1', start_date: '2026-12-15', end_date: '2026-12-16',
    transactions: [
      { transaction_id: 'A1', date: '2026-12-16', debit_or_credit: 'debit', amount: 120.5, description: 'DEPOSITO YAPPY' },
      { transaction_id: 'A2', date: '2026-12-15', debit_or_credit: 'credit', amount: 40, description: 'PAGO LUZ' },
    ],
  })
})

test('una cuenta que Zoho no lleva no envía nada', async () => {
  const { visto, repo, consultar } = escenario()
  assert.equal(await enviarPendientes({ id: 1, numero: '0000' }, 't', repo, consultar), null)
  assert.equal(visto.pedidos.length, 0)
})

test('la primera vez envía lo posterior al último extracto de Zoho y deja la marca', async () => {
  const { visto, repo, consultar } = escenario()
  assert.deepEqual(await enviarPendientes(CUENTA, 't', repo, consultar), { enviados: 2 })
  assert.deepEqual(visto.filtros, { tope: 90, desdeId: null, desdeFecha: '2026-12-14' })
  const envio = visto.pedidos.find((p) => p.path === 'bankstatements')
  assert.equal(envio.orgId, '667522360')
  assert.equal(envio.cuerpo.account_id, '1355552000000070003')
  assert.deepEqual(visto.marcas, [90])
})

test('con marca envía lo cargado después, sin preguntar la fecha a Zoho', async () => {
  const { visto, repo, consultar } = escenario({ enviadoHasta: 80 })
  await enviarPendientes(CUENTA, 't', repo, consultar)
  assert.deepEqual(visto.filtros, { tope: 90, desdeId: 80, desdeFecha: null })
  assert.deepEqual(visto.pedidos.map((p) => p.path), ['bankstatements'])
})

test('si Zoho rechaza el extracto la marca no avanza: se reintenta en la próxima subida', async () => {
  const { visto, repo, consultar } = escenario({ enviadoHasta: 80, fallaZoho: true })
  await assert.rejects(enviarPendientes(CUENTA, 't', repo, consultar), /HTTP 400/)
  assert.deepEqual(visto.marcas, [])
})

test('sin marca y sin saber hasta dónde llega Zoho no se envía nada: podría duplicar', async () => {
  const { visto, repo, consultar } = escenario({ zohoHasta: '' })
  await assert.rejects(enviarPendientes(CUENTA, 't', repo, consultar), /hasta qué fecha/)
  assert.equal(visto.pedidos.some((p) => p.path === 'bankstatements'), false)
  assert.deepEqual(visto.marcas, [])
})

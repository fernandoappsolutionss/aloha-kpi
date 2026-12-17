import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { avisoDiario } from '../lib/contabilidad/aviso.mjs'
import { avisoCorte, faltanAlCorte, habilAnterior } from '../lib/contabilidad/aviso.mjs'
import { calendario } from '../lib/contabilidad/obligaciones.mjs'
import { cronAutorizado } from '../lib/cron-auth.mjs'
import { CORREO_ADMINISTRADORA } from '../lib/caja/direccion.mjs'
import { ADMIN_MASTER_EMAIL } from '../lib/current-user.mjs'

const base = (extra = {}) => ({ hoy: '2026-12-16', cuentas: [], facturas: { altavia: { lista: [] }, ff: { lista: [] } },
  efectivo: { altavia: { fondos: [], negativas: [] }, ff: { fondos: [], negativas: [] } }, obligaciones: { proximos: [], sinFecha: [] }, ...extra })

test('avisoDiario: sin nada pendiente no hay correo', () => {
  assert.equal(avisoDiario(base(), 'https://kpi.test'), null)
})

test('avisoDiario es un resumen corto por empresa y lo que vence esta semana, con los nombres escapados', () => {
  const a = avisoDiario(base({
    cuentas: [
      { id: 1, empresa: 'ff', nombre: 'F&F <BG>', atraso: 6, hasta: '2026-12-10', conciliacion: { fecha: '2026-12-10', saldoBanco: 900, saldoLibros: 1020.5, diferencia: -120.5 },
        cola: [{ firma: 'calzar:1', fecha: '2026-12-14', monto: -642, detalle: 'TRANSFERENCIA A <SERVATEC>', propuesta: 'Calzar con: Pago a proveedor' }, { firma: '', fecha: '2026-12-15', monto: 97.5, detalle: 'YAPPY', propuesta: 'No hay un pago de cliente' }, { firma: '', fecha: '2026-12-15', monto: -12, detalle: 'COMISION' }],
        pendientes: [{ fecha: '2026-12-12', monto: 108, detalle: 'Pago de cliente · Ana', motivo: 'Está en Zoho y no en el banco' }] },
      { id: 2, empresa: 'altavia', nombre: 'Altavia BG', error: 'Zoho <caído>' },
    ],
    facturas: { altavia: { lista: [] }, ff: { lista: [{ vencida: true, adjunto: false, vencimiento: '2025-06-14', proveedor: 'Indaluz & Cía', numero: 'F-1', saldo: 1362.2 }, { vencida: false, adjunto: true }], vencido: 1362.2 } },
    efectivo: { altavia: { fondos: [], negativas: [{ nombre: 'Fondo Fijo Anclas', saldo: -167.36 }] }, ff: { fondos: [{ nombre: 'FSD David', saldo: 1308, anterior: 697 }, { nombre: 'FSD Calle 50', saldo: 548.87, anterior: 453.87 }], negativas: [] } },
    obligaciones: calendario('2026-12-16'),
    bancosFuera: { altavia: [], ff: [{ id: '9', nombre: 'Bac <Corriente>', saldo: 5305.39 }] },
    aprobados: [{ dia: '2026-12-15', quien: 'Carmen <Peraza>', monto: -642 }, { dia: '2026-12-15', quien: 'Carmen <Peraza>', monto: 97.5 }, { dia: '2026-12-14', quien: 'Fernando Pérez', monto: 10 }],
  }), 'https://kpi.test')
  // Lo aprobado ayer, por persona; lo de días anteriores ya salió en su correo.
  assert.match(a.html, /Registrado ayer<\/h3>.*Carmen &lt;Peraza&gt; aprobó 2 registros en Zoho, por .*739[.,]50 en movimientos/)
  assert.doesNotMatch(a.html, /Fernando Pérez aprobó/)
  assert.match(a.subject, /pendientes al cierre del 15 dic: 3 pagos por registrar, 3 vencimientos legales en 30 días/)
  // Resumen corto: sin renglones del banco, proveedores ni facturas; eso se ve en KPI.
  assert.doesNotMatch(a.html, /SERVATEC|COMISION|Indaluz|FSD Calle 50|Pago de cliente/)
  assert.match(a.html, /<strong>3<\/strong> renglones del banco por registrar en Zoho, 1 con propuesta/)
  assert.match(a.html, /1 movimientos que no calzan/)
  // Conciliación del día: la cuenta que no cuadra y los bancos que nadie concilia.
  assert.match(a.html, /F&amp;F &lt;BG&gt;: el banco y Zoho difieren en .*120[.,]50 al 10 dic/)
  assert.match(a.html, /Sin conciliar por falta de extracto: Bac &lt;Corriente&gt;/)
  assert.match(a.html, /F&amp;F &lt;BG&gt;: el extracto cargado llega hasta el 10 dic/)
  assert.match(a.html, /Altavia BG: no se pudo revisar \(Zoho &lt;caído&gt;\)/)
  assert.match(a.html, /1[.,]856[.,]87 en efectivo sin depositar; .*1[.,]150[.,]87 son de antes/)
  assert.match(a.html, /Fondo Fijo Anclas está en negativo/)
  assert.match(a.html, /<strong>1<\/strong> facturas de proveedor vencidas por .*1[.,]362[.,]20/)
  assert.match(a.html, /1 facturas por pagar sin comprobante/)
  // Recordatorios legales de Panamá a 30 días, con el municipio; Venezuela se queda en la pantalla.
  assert.match(a.html, /31 dic · Impuesto municipal del mes[^<]* · Servatec/)
  assert.match(a.html, /31 dic · Planilla de la CSS[^<]* · Servatec/)
  assert.match(a.html, /<li>Beneficiario final[^<]* · <strong[^>]*>sin responsable/)
  assert.doesNotMatch(a.html, /Tasa única|Agente residente/)
  assert.doesNotMatch(a.html, /Valencia|ISLR|Venezuela|31 ene/)
  assert.match(a.html, /href="https:\/\/kpi\.test\/dashboard\/contabilidad"/)
})

test('avisoDiario avisa cuando la revisión no pudo correr', () => {
  const a = avisoDiario({ error: 'Zoho todavía no dio permiso <x>' }, 'https://kpi.test')
  assert.match(a.subject, /no corrió/)
  assert.match(a.html, /no dio permiso &lt;x&gt;/)
})

test('la tarea de cada mañana exige el secreto, no escribe en Zoho y le escribe a la administradora con copia al Master y a los socios', async () => {
  const ruta = readFileSync(new URL('../app/api/cron/contabilidad/route.js', import.meta.url), 'utf8')
  assert.ok(ruta.indexOf('rechazoCron(request, process.env.CRON_SECRET)') < ruta.indexOf('revisionDiaria()'))
  assert.match(ruta, /sendEmail\(\{ to: CORREO_ADMINISTRADORA, cc: COPIAS, \.\.\.aviso \}\)/)
  assert.match(ruta, /const COPIAS = \[ADMIN_MASTER_EMAIL, 'vcampos@alohapanama\.com', 'froberts@alohapanama\.com'\]/)
  assert.equal(ADMIN_MASTER_EMAIL, 'fperez@teamsolutionss.com')
  assert.equal(CORREO_ADMINISTRADORA, 'admin@alohapanama.com')
  const revision = readFileSync(new URL('../lib/contabilidad/revision.js', import.meta.url), 'utf8')
  assert.doesNotMatch(revision, /registrar\b/)
  assert.equal(cronAutorizado(new Request('https://kpi.test/api/cron/contabilidad'), 'secreto'), false)
  const { crons } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
  assert.ok(crons.some((c) => c.path === '/api/cron/contabilidad' && c.schedule === '0 12 * * *')) // 7:00 a. m. Panamá

  // El correo sale una sola vez, con las copias en el campo cc de Resend; sin copias no manda el campo.
  const { sendEmail } = await import('../lib/email.js')
  const enviados = []
  const fetchReal = globalThis.fetch, llave = process.env.RESEND_API_KEY
  globalThis.fetch = async (url, o) => { enviados.push(JSON.parse(o.body)); return { ok: true } }
  process.env.RESEND_API_KEY = 'prueba'
  try {
    await sendEmail({ to: 'a@kpi.test', cc: ['b@kpi.test'], subject: 's', html: 'h' })
    await sendEmail({ to: 'a@kpi.test', subject: 's', html: 'h' })
  } finally { globalThis.fetch = fetchReal; if (llave === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = llave }
  assert.deepEqual(enviados.map((b) => [b.to, b.cc]), [[['a@kpi.test'], ['b@kpi.test']], [['a@kpi.test'], undefined]])
})

test('corte de las 6:00 p. m.: pide solo los bancos que no tienen el dato de hoy y no escribe si están al día', () => {
  const cuentas = [
    { nombre: 'F&F <BG>', base: 900, base_fecha: '2026-12-15', posterior: 0, ultimo_movimiento: '2026-12-15' },
    { nombre: 'Altavia SG', base: 50, base_fecha: '2026-12-10', posterior: 5, ultimo_movimiento: '2026-12-17' },
    { nombre: 'Altavia BG', base: null, base_fecha: null, posterior: 0, ultimo_movimiento: null },
  ]
  assert.deepEqual(faltanAlCorte(cuentas, '2026-12-17'), [{ nombre: 'F&F <BG>', hasta: '2026-12-15' }, { nombre: 'Altavia BG', hasta: null }])
  const a = avisoCorte(cuentas, '2026-12-17', 'https://kpi.test')
  assert.equal(a.subject, 'Corte de bancos del 17 dic: faltan 2 cuentas por subir')
  assert.match(a.html, /<li>F&amp;F &lt;BG&gt; · KPI lo tiene hasta el 15 dic<\/li><li>Altavia BG · sin extracto en KPI<\/li>/)
  assert.doesNotMatch(a.html, /Altavia SG/)
  assert.match(avisoCorte(cuentas.slice(0, 1), '2026-12-17', 'https://kpi.test').subject, /falta 1 cuenta por subir/)
  assert.equal(avisoCorte(cuentas.slice(1, 2), '2026-12-17', 'https://kpi.test'), null)
  // Lunes: el corte que se espera es el del viernes.
  assert.equal(habilAnterior('2026-12-21'), '2026-12-18')
  assert.equal(habilAnterior('2026-12-17'), '2026-12-16')

  const ruta = readFileSync(new URL('../app/api/cron/contabilidad-corte/route.js', import.meta.url), 'utf8')
  assert.ok(ruta.indexOf('rechazoCron(request, process.env.CRON_SECRET)') < ruta.indexOf('listarCuentas()'))
  assert.match(ruta, /sendEmail\(\{ to: CORREO_ADMINISTRADORA, \.\.\.aviso \}\)/)
  assert.doesNotMatch(ruta, /zoho-cobranza|consultarZoho/)
  const { crons } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
  assert.ok(crons.some((c) => c.path === '/api/cron/contabilidad-corte' && c.schedule === '0 23 * * 1-5')) // 6:00 p. m. Panamá, lunes a viernes
})

// Correo de cada mañana: resumen corto de lo pendiente de contabilidad al cierre del día anterior.
// Solo conteos y totales; el desglose se ve en KPI, en Contabilidad diaria. Puro.
import { escapeHtml as e } from '../peticion-notificaciones.mjs'

const EMPRESAS = { altavia: 'Altavia', ff: 'F&F' }
const DIAS_OBLIGACIONES = 30 // un mes de recordatorios legales; la pantalla trae 60 días y Venezuela
const PAIS = 'Panamá'
const usd = (n) => (Number(n) || 0).toLocaleString('es-PA', { style: 'currency', currency: 'USD' })
const fecha = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('es-PA', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const suma = (lista, f) => Math.round(lista.reduce((s, x) => s + f(x), 0) * 100) / 100
const lista = (items) => `<ul style="margin:6px 0 16px;padding-left:20px;line-height:1.5">${items.map((i) => `<li>${i}</li>`).join('')}</ul>`
const marco = (titulo, cuerpo, baseUrl) => `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#00556D;padding:8px">
  <h2 style="color:#1A3C6A;margin:0 0 12px">${titulo}</h2>${cuerpo}
  <p style="margin:24px 0"><a href="${e(baseUrl)}/dashboard/contabilidad" style="background:#BBE529;color:#00556D;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:700;display:inline-block">Ver el detalle en ALOHA KPI</a></p>
  <p style="font-size:12px;color:#888">Aviso automático de ALOHA KPI. Nada se registra en Zoho sin aprobación en KPI.</p>
</div>`

// Lo pendiente de una empresa, en renglones ya escapados. Vacío = nada que avisar.
function pendientesDe(d, empresa) {
  const cuentas = d.cuentas.filter((c) => c.empresa === empresa)
  const cola = cuentas.flatMap((c) => c.cola || [])
  const sinCalzar = cuentas.reduce((n, c) => n + (c.pendientes?.length || 0), 0)
  const f = d.facturas[empresa] || {}, ef = d.efectivo[empresa] || {}
  const vencidas = (f.lista || []).filter((b) => b.vencida)
  const sinAdjunto = (f.lista || []).filter((b) => !b.adjunto).length
  const viejo = suma(ef.fondos || [], (x) => x.anterior)
  return [
    ...cuentas.filter((c) => c.error).map((c) => `${e(c.nombre)}: no se pudo revisar (${e(c.error)})`),
    cola.length && `<strong>${cola.length}</strong> renglones del banco por registrar en Zoho, ${cola.filter((l) => l.firma).length} con propuesta lista para aprobar`,
    sinCalzar && `${sinCalzar} movimientos que no calzan entre el banco y Zoho`,
    ...cuentas.filter((c) => c.atraso > 3).map((c) => `${e(c.nombre)}: el extracto cargado llega hasta el ${fecha(c.hasta)}`),
    ef.error && `Efectivo: ${e(ef.error)}`,
    ef.fondos?.length && `${usd(suma(ef.fondos, (x) => x.saldo))} en efectivo sin depositar${viejo > 0 ? `; ${usd(viejo)} son de antes del último depósito` : ''}`,
    ...(ef.negativas || []).map((c) => `${e(c.nombre)} está en negativo: ${usd(c.saldo)}`),
    f.error && `Facturas: ${e(f.error)}`,
    vencidas.length && `<strong>${vencidas.length}</strong> facturas de proveedor vencidas por ${usd(f.vencido)}`,
    sinAdjunto && `${sinAdjunto} facturas por pagar sin comprobante adjunto`,
  ].filter(Boolean)
}

// { subject, html } del día, o null si no hay nada que avisar.
export function avisoDiario(d, baseUrl) {
  if (d?.error) return { subject: 'Contabilidad ALOHA: la revisión de hoy no corrió', html: marco('La revisión de hoy no corrió', `<p style="line-height:1.5">${e(d.error)}</p>`, baseUrl) }
  const ayerIso = new Date(Date.parse(`${d.hoy}T12:00:00Z`) - 864e5).toISOString().slice(0, 10), ayer = fecha(ayerIso)
  // Lo aprobado ayer, por persona: es lo que supervisa quien recibe la copia.
  const porPersona = {}
  for (const a of (d.aprobados || []).filter((x) => x.dia === ayerIso)) (porPersona[a.quien] ||= []).push(a)
  const aprobado = Object.entries(porPersona).map(([quien, l]) => `${e(quien)} aprobó ${l.length} registros en Zoho, por ${usd(suma(l, (x) => Math.abs(x.monto)))} en movimientos`)
  // Recordatorios legales: solo Panamá, que es lo que les toca a quienes reciben este correo.
  const limite = new Date(Date.parse(`${d.hoy}T12:00:00Z`) + DIAS_OBLIGACIONES * 864e5).toISOString().slice(0, 10)
  const vencen = d.obligaciones.proximos.filter((o) => o.pais === PAIS && o.fecha <= limite)
  const sinDueno = d.obligaciones.sinFecha.filter((o) => o.pais === PAIS && !o.quien)
  const bloques = Object.entries(EMPRESAS).map(([id, nombre]) => [nombre, pendientesDe(d, id)]).filter(([, r]) => r.length)
  if (!bloques.length && !vencen.length && !sinDueno.length && !aprobado.length) return null
  const porRegistrar = d.cuentas.reduce((n, c) => n + (c.cola?.length || 0), 0)
  const resumen = [porRegistrar && `${porRegistrar} pagos por registrar`, vencen.length && `${vencen.length} vencimientos legales en ${DIAS_OBLIGACIONES} días`].filter(Boolean).join(', ') || 'pendientes del día'
  const sinResponsable = '<strong style="color:#B3261E">sin responsable</strong>'
  const legales = [
    ...vencen.map((o) => `${fecha(o.fecha)} · ${e(o.nombre)} · ${o.quien ? e(o.quien) : sinResponsable}`),
    ...sinDueno.map((o) => `${e(o.nombre)} · ${sinResponsable}`),
  ]
  const cuerpo = bloques.map(([nombre, r]) => `<h3 style="margin:16px 0 0;font-size:15px">${e(nombre)}</h3>${lista(r)}`).join('')
    + (aprobado.length ? `<h3 style="margin:16px 0 0;font-size:15px">Registrado ayer</h3>${lista(aprobado)}` : '')
    + (legales.length ? `<h3 style="margin:16px 0 0;font-size:15px">Pendientes legales y fiscales de Panamá (próximos ${DIAS_OBLIGACIONES} días)</h3>${lista(legales)}` : '')
  return { subject: `Contabilidad ALOHA · pendientes al cierre del ${ayer}: ${resumen}`, html: marco(`Pendientes de contabilidad al cierre del ${ayer}`, cuerpo, baseUrl) }
}

import { rechazoCron } from '../../../../lib/cron-auth.mjs'
import { listarCuentas } from '../../../../lib/caja/repo'
import { hoyPanama } from '../../../../lib/caja/semanas.mjs'
import { cuentaZoho } from '../../../../lib/contabilidad/zoho.mjs'
import { avisoCorte } from '../../../../lib/contabilidad/aviso.mjs'
import { sendEmail } from '../../../../lib/email'
import { CORREO_ADMINISTRADORA } from '../../../../lib/caja/direccion.mjs'

export const dynamic = 'force-dynamic'

// Corte del día, 6:00 p. m. de Panamá de lunes a viernes (decisión de Fernando, 17-dic-2026): a la
// administradora se le piden los bancos que todavía no tienen en KPI el movimiento de hoy. No lee ni escribe en Zoho.
export async function GET(request) {
  const rechazo = rechazoCron(request, process.env.CRON_SECRET)
  if (rechazo) return rechazo
  const aviso = avisoCorte((await listarCuentas()).filter(cuentaZoho), hoyPanama(), process.env.APP_BASE_URL || 'https://aloha-kpi.vercel.app')
  if (!aviso) return Response.json({ ok: true, enviado: false })
  const r = await sendEmail({ to: CORREO_ADMINISTRADORA, ...aviso })
  if (!r.sent) console.error('[contabilidad] corte', r.reason)
  return Response.json({ ok: r.sent, enviado: r.sent }, { status: r.sent ? 200 : 502 })
}

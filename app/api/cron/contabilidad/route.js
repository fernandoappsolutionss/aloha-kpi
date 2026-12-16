import { rechazoCron } from '../../../../lib/cron-auth.mjs'
import { revisionDiaria } from '../../../../lib/contabilidad/revision'
import { avisoDiario } from '../../../../lib/contabilidad/aviso.mjs'
import { sendEmail } from '../../../../lib/email'
import { ADMIN_MASTER_EMAIL } from '../../../../lib/current-user.mjs'
import { CORREO_ADMINISTRADORA } from '../../../../lib/caja/direccion.mjs'

export const maxDuration = 300
export const dynamic = 'force-dynamic'

// Copia del aviso: el Master, que es quien aprueba en la pantalla, y los socios (decisión de Fernando, 16-dic-2026).
const COPIAS = [ADMIN_MASTER_EMAIL, 'vcampos@alohapanama.com', 'froberts@alohapanama.com']

// Cada mañana: corre la revisión de contabilidad (solo lectura) y manda lo pendiente a la administradora.
export async function GET(request) {
  const rechazo = rechazoCron(request, process.env.CRON_SECRET)
  if (rechazo) return rechazo
  const aviso = avisoDiario(await revisionDiaria(), process.env.APP_BASE_URL || 'https://aloha-kpi.vercel.app')
  if (!aviso) return Response.json({ ok: true, enviado: false })
  const r = await sendEmail({ to: CORREO_ADMINISTRADORA, cc: COPIAS, ...aviso })
  if (!r.sent) console.error('[contabilidad]', r.reason)
  return Response.json({ ok: r.sent, enviado: r.sent }, { status: r.sent ? 200 : 502 })
}

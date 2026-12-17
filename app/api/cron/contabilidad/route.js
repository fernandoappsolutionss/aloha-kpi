import { rechazoCron } from '../../../../lib/cron-auth.mjs'
import { revisionDiaria } from '../../../../lib/contabilidad/revision'
import { avisoDiario } from '../../../../lib/contabilidad/aviso.mjs'
import { sugerirConIA } from '../../../../lib/contabilidad/reglas'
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
  const revision = await revisionDiaria()
  const aviso = avisoDiario(revision, process.env.APP_BASE_URL || 'https://aloha-kpi.vercel.app')
  const r = aviso ? await sendEmail({ to: CORREO_ADMINISTRADORA, cc: COPIAS, ...aviso }) : { sent: true }
  if (!r.sent) console.error('[contabilidad]', r.reason)
  // Después del aviso, para que una IA lenta o caída nunca lo frene: lo que KPI no supo proponer se le
  // pregunta a la IA y queda como sugerencia en la pantalla. Solo en Vercel hay credencial; sin ella no pregunta.
  const sugeridas = await sugerirConIA(revision, process.env.AI_GATEWAY_API_KEY || request.headers.get('x-vercel-oidc-token'))
    .catch((e) => { console.error('[contabilidad] IA', e?.message); return 0 })
  console.log('[contabilidad] sugerencias de IA', sugeridas)
  return Response.json({ ok: r.sent, enviado: Boolean(aviso) && r.sent, sugeridas }, { status: r.sent ? 200 : 502 })
}

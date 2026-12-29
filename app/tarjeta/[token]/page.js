import QRCode from 'qrcode'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { referidos, baseUrl } from '../../../lib/referidos'
import { centavos, zonaCuenta } from '../../../lib/referidos/reglas.mjs'
import { bonosVigentes, invitacion } from '../../../lib/referidos/invitacion.mjs'
import { googleDisponible, plataforma } from '../../../lib/referidos/distribucion.mjs'
import { appleConfig } from '../../../lib/referidos/wallet-apple.mjs'
import { googleConfig } from '../../../lib/referidos/wallet-google.mjs'
import EstadoApple from '../../../components/referidos/EstadoApple'
import CompartirCodigo from '../../../components/referidos/CompartirCodigo'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Tu tarjeta ALOHA', robots: { index: false, follow: false }, referrer: 'no-referrer' }

const TIPOS = {
  bono_clase_prueba: 'Clase de prueba', bono_referido_asiste: 'Tu invitado fue a su clase',
  bono_referido_inscrito: 'Tu invitado se inscribió', reverso: 'Corrección', vencimiento: 'Venció sin usar', canje: 'Canje en mensualidad', ajuste: 'Ajuste',
}

export default async function TarjetaPage({ params, searchParams }) {
  const { token } = await params
  const m = await referidos.tarjetaPorToken(token).catch(() => null)
  if (!m) notFound()
  await referidos.marcarVista(m.id).catch(() => {})
  const zona = zonaCuenta(m.crm_account_id)
  const fecha = (v) => new Date(v).toLocaleDateString('es-PA', { day: 'numeric', month: 'short', timeZone: zona })
  const bonos = bonosVigentes(m.config, zona)
  const dispositivo = plataforma((await headers()).get('user-agent') || '')
  const apple = dispositivo !== 'google' && Boolean(appleConfig())
  const iphone = dispositivo === 'apple' && apple
  const abrirApple = iphone && (await searchParams)?.wallet === 'apple'
  const google = dispositivo !== 'apple' && Boolean(googleDisponible() && googleConfig())
  const { enlace } = invitacion(baseUrl(), m.codigo)
  const qr = await QRCode.toString(enlace, { type: 'svg', margin: 0, color: { dark: '#00556D', light: '#FFFFFF' } })
  return (
    <main className="tarjeta" id="main-content">
      <img className="tarjeta__logo" src="/aloha/lockup.png" alt="ALOHA Mental Arithmetic" width="200" height="91" />
      {iphone && <EstadoApple key={m.token} token={m.token} abrir={abrirApple} registrada={m.apple_registrada} />}
      <section className="tarjeta__caja" aria-label="Tu tarjeta">
        <img className="tarjeta__mono" src="/aloha/mono.png" alt="" width="280" height="228" />
        <p className="tarjeta__etiqueta">Tu saldo</p>
        <p className={`tarjeta__saldo${m.saldo_cent < 0 ? ' tarjeta__saldo--deuda' : ''}`}>{centavos(m.saldo_cent)}</p>
        <p className="tarjeta__nombre">{m.nombre || 'Familia ALOHA'}</p>
        <div className="tarjeta__qr" role="img" aria-label="Código QR para invitar" dangerouslySetInnerHTML={{ __html: qr }} />
        <p className="tarjeta__codigo">Código {m.codigo.toUpperCase()}</p>
        <CompartirCodigo enlace={enlace} />
        {!iphone && (apple || google ? (
          <div className="tarjeta__wallets">
            {apple && <a className="tarjeta__wallet" href={`/api/wallet/apple/${m.token}`}>Agregar a Apple Wallet</a>}
            {google && <a className="tarjeta__wallet" href={`/api/wallet/google/${m.token}`}>Agregar a Google Wallet</a>}
          </div>
        ) : (
          <div className="tarjeta__wallets">
            <p className="tarjeta__texto">Para tener tu tarjeta a mano, abre el menú del navegador y {dispositivo === 'web' ? 'guárdala en favoritos' : 'añádela a la pantalla de inicio'}.</p>
          </div>
        ))}
      </section>
      <section className="tarjeta__caja">
        <h2 className="tarjeta__subtitulo">{bonos.length ? 'Así ganas saldo' : 'Tus invitaciones'}</h2>
        {bonos.map(({ monto, texto }) => (
          <p key={texto} className="tarjeta__texto"><strong>US{centavos(monto)}</strong> {texto}</p>
        ))}
        {(bonos.length > 0 || m.saldo_cent > 0) && (
          <p className="tarjeta__texto">Pide en tu centro ALOHA que descuenten tu saldo de la mensualidad.</p>
        )}
        <p className="tarjeta__texto">Tu tarjeta es personal. Para invitar, muestra el QR o pulsa «Invitar a una familia».</p>
        <p className="tarjeta__texto"><strong>{m.referidos}</strong> {m.referidos === 1 ? 'familia invitada' : 'familias invitadas'} hasta hoy.</p>
      </section>
      {m.movimientos.length > 0 && (
        <section className="tarjeta__caja">
          <h2 className="tarjeta__subtitulo">Movimientos</h2>
          <ul className="tarjeta__movimientos">
            {m.movimientos.map((mv, i) => (
              <li key={i}><span>{TIPOS[mv.tipo] || mv.tipo} · {fecha(mv.created_at)}</span><strong>{mv.monto_cent > 0 ? '+' : '−'}{centavos(Math.abs(mv.monto_cent))}</strong></li>
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}

'use client'
import { useEffect, useRef, useState } from 'react'
import { observarRegistroApple } from '../../lib/referidos/registro-apple.mjs'

const textos = {
  lista: ['Tu tarjeta ALOHA', 'Guárdala en Wallet para tener el saldo y el QR a mano.'],
  espera: ['Toca «Agregar» en Wallet', 'Cuando la guardes, verás la confirmación aquí. Si Wallet no se abre, usa el botón.'],
  confirmada: ['¡Tarjeta guardada!', 'Ya está en Apple Wallet. Puedes cerrar esta página.'],
  anterior: ['Tu tarjeta ya está en Apple Wallet', 'Si no la ves en este iPhone, también puedes agregarla aquí.'],
  pendiente: ['¿Ves tu tarjeta en Wallet?', 'Si ya aparece, puedes usarla. Aún no recibimos la confirmación.'],
  error: ['No pudimos comprobarlo', 'Revisa tu conexión. Puedes seguir usando la tarjeta de abajo.'],
  caducada: ['Este enlace ya no está activo', 'Pide un enlace nuevo en tu centro ALOHA.'],
}

export default function EstadoApple({ token, abrir, registrada }) {
  const pase = `/api/wallet/apple/${encodeURIComponent(token)}`
  const [estado, setEstado] = useState(registrada ? 'anterior' : abrir ? 'espera' : 'lista')
  const [intento, setIntento] = useState(abrir && !registrada ? 1 : 0)
  const automatico = useRef(abrir && !registrada)

  useEffect(() => {
    if (!abrir) return
    // Una recarga, una vuelta desde Wallet o el respaldo por fallo de firma
    // nunca deben descargar el pase otra vez ni volver al alta de un solo uso.
    const url = new URL(window.location.href)
    url.searchParams.delete('wallet')
    window.history.replaceState(window.history.state, '', url)
    function abrirUnaVez() {
      if (document.hidden || !automatico.current) return
      automatico.current = false
      window.location.assign(pase)
    }
    const timer = setTimeout(abrirUnaVez, 350)
    document.addEventListener('visibilitychange', abrirUnaVez)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', abrirUnaVez)
    }
  }, [abrir, pase])

  useEffect(() => {
    if (!intento) return
    return observarRegistroApple(`${pase}/estado`, setEstado)
  }, [intento, pase])

  function comprobar() {
    automatico.current = false
    setEstado('espera')
    setIntento(n => n + 1)
  }

  const [titulo, ayuda] = textos[estado]
  const guardada = estado === 'confirmada' || estado === 'anterior'
  const reintentar = estado === 'pendiente' || estado === 'error'
  return (
    <section className="tarjeta__caja pase-apple" aria-label="Apple Wallet">
      <div role="status" aria-live="polite" aria-atomic="true">
        {guardada && <svg className="pase-apple__ok" width="42" height="42" viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="20" fill="currentColor" />
          <path d="m11 20 6 6 12-13" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>}
        <h1 className="tarjeta__titulo">{titulo}</h1>
        <p>{ayuda}</p>
      </div>
      {estado !== 'caducada' && estado !== 'confirmada' && (
        <a className={guardada ? 'pase-apple__accion' : 'tarjeta__wallet'} href={pase} onClick={guardada ? undefined : comprobar}>Agregar a Apple Wallet</a>
      )}
      {reintentar && <button className="pase-apple__accion" type="button" onClick={comprobar}>Volver a comprobar</button>}
    </section>
  )
}

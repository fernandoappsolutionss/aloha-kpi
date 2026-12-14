'use client'
import { useEffect, useState } from 'react'
import { TEXTO_INVITACION } from '../../lib/referidos/invitacion.mjs'

export default function CompartirCodigo({ enlace }) {
  const [estado, setEstado] = useState('')
  useEffect(() => {
    if (estado !== 'copiado') return
    const timer = setTimeout(() => setEstado(''), 2500)
    return () => clearTimeout(timer)
  }, [estado])

  async function compartir() {
    if (navigator.share) {
      try {
        await navigator.share({ text: TEXTO_INVITACION, url: enlace })
        return
      } catch (error) {
        if (error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(`${TEXTO_INVITACION} ${enlace}`)
      setEstado('copiado')
    } catch {
      setEstado('manual')
    }
  }
  return (
    <>
      <button type="button" className="tarjeta__cta" aria-live="polite" onClick={compartir}>
        {estado === 'copiado' ? 'Invitación copiada' : 'Invitar a una familia'}
      </button>
      {estado === 'manual' && (
        <label className="field tarjeta__texto" aria-live="polite">
          Copia y comparte este enlace de invitación
          <input className="input" value={enlace} readOnly onFocus={(e) => e.target.select()} />
        </label>
      )}
    </>
  )
}

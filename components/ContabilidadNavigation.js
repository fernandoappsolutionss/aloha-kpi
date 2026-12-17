'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { getNavigationContext } from '../app/actions/navigation'
import { seccionesContabilidad } from './contabilidad-navigation.mjs'

// Las pantallas de Contabilidad que esta persona puede abrir. Con una sola no hay nada que elegir.
export default function ContabilidadNavigation() {
  const path = usePathname()
  const [context, setContext] = useState(null)

  useEffect(() => {
    let active = true
    getNavigationContext().then((data) => { if (active) setContext(data) }).catch(() => {})
    return () => { active = false }
  }, [])

  const secciones = seccionesContabilidad(context)
  if (secciones.length < 2) return null
  // Gana la más específica: en Cierre mensual no se marca también Día a día.
  const activa = secciones.filter(({ href }) => path === href || path.startsWith(`${href}/`)).sort((a, b) => b.href.length - a.href.length)[0]
  return (
    <nav className="section-navigation" aria-label="Secciones de Contabilidad">
      {secciones.map(({ label, href }) => (
        <Link key={href} href={href} aria-current={href === activa?.href ? 'page' : undefined}
          className={`btn${href === activa?.href ? ' btn--primary' : ''}`}>
          {label}
        </Link>
      ))}
    </nav>
  )
}

'use client'
import Link from 'next/link'
import { useRouter, usePathname } from 'next/navigation'
import { useState, useEffect, useCallback, useRef } from 'react'
import { getNavigationContext } from '../app/actions/navigation'
import { logout as logoutAction } from '../app/actions/auth'
import { contadorFirmas } from '../app/actions/entrenamiento-oficio'
import useResumenEntrenamiento from './entrenamiento/useResumenEntrenamiento'
import ResumenEntrenamiento from './entrenamiento/ResumenEntrenamiento'
import { rolesQueFirma, tienePlanPropio } from '../lib/entrenamiento/oficio/progreso'
import { hrefActivo } from './nav-activo.mjs'
import { resolveAccess } from './access-control.mjs'
import Logo from './Logo'
import ThemeToggle from './ThemeToggle'

/* Inline stroke icons (no emojis) */
const P = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false' }
function Icon({ name }) {
  switch (name) {
    case 'menu': return <svg viewBox="0 0 24 24" {...P}><path d="M4 7h16M4 12h16M4 17h16" /></svg>
    case 'grid': return <svg viewBox="0 0 24 24" {...P}><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /></svg>
    case 'trophy': return <svg viewBox="0 0 24 24" {...P}><path d="M6 4h12v4a6 6 0 0 1-12 0V4Z" /><path d="M6 6H4a2 2 0 0 0 0 4h2M18 6h2a2 2 0 0 1 0 4h-2" /><path d="M10 14.5V18M14 14.5V18M8 20h8" /></svg>
    case 'bell': return <svg viewBox="0 0 24 24" {...P}><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
    case 'calendar': return <svg viewBox="0 0 24 24" {...P}><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
    case 'doc': return <svg viewBox="0 0 24 24" {...P}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M9 13h6M9 17h6" /></svg>
    case 'target': return <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></svg>
    case 'building': return <svg viewBox="0 0 24 24" {...P}><rect x="4" y="3" width="16" height="18" rx="1" /><path d="M9 8h.01M15 8h.01M9 12h.01M15 12h.01M10 21v-3h4v3" /></svg>
    case 'users': return <svg viewBox="0 0 24 24" {...P}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13A4 4 0 0 1 16 11" /></svg>
    case 'edit': return <svg viewBox="0 0 24 24" {...P}><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4Z" /></svg>
    case 'check': return <svg viewBox="0 0 24 24" {...P}><path d="M22 11.1V12a10 10 0 1 1-5.9-9.1" /><polyline points="22 4 12 14.01 9 11.01" /></svg>
    case 'search': return <svg viewBox="0 0 24 24" {...P}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
    case 'user': return <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
    case 'groups': return <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="7" r="3" /><path d="M7 21v-1a5 5 0 0 1 10 0v1" /><circle cx="4.5" cy="9.5" r="2" /><path d="M1 19v-.5A3.5 3.5 0 0 1 4.5 15" /><circle cx="19.5" cy="9.5" r="2" /><path d="M23 19v-.5a3.5 3.5 0 0 0-3.5-3.5" /></svg>
    case 'sheet': return <svg viewBox="0 0 24 24" {...P}><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M4 9h16M4 15h16M12 9v12" /></svg>
    case 'logout': return <svg viewBox="0 0 24 24" {...P}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
    case 'shield': return <svg viewBox="0 0 24 24" {...P}><path d="M12 2 4 5v6c0 5 3.5 8 8 11 4.5-3 8-6 8-11V5Z" /></svg>
    case 'book': return <svg viewBox="0 0 24 24" {...P}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z" /></svg>
    case 'back': return <svg viewBox="0 0 24 24" {...P}><path d="M19 12H5m7-7-7 7 7 7" /></svg>
    case 'chevron': return <svg viewBox="0 0 24 24" {...P}><polyline points="6 9 12 15 18 9" /></svg>
    default: return null
  }
}

export default function Sidebar({ rol, centroNombre, centroId }) {
  const router = useRouter()
  const path = usePathname()
  const [centrosOpen, setCentrosOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [context, setContext] = useState(null)
  const [isMobile, setIsMobile] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const triggerRef = useRef(null)
  const drawerRef = useRef(null)
  const previousPathRef = useRef(path)
  const restoreEnvironmentRef = useRef(null)
  const breakpointFocusRef = useRef(null)

  const closeDrawer = useCallback(({ restoreFocus = true } = {}) => {
    restoreEnvironmentRef.current?.()
    if (restoreFocus) triggerRef.current?.focus()
    setDrawerOpen(false)
  }, [])

  useEffect(() => {
    const media = window.matchMedia('(max-width: 1024px)')
    let lastFocus = document.activeElement
    const rememberFocus = event => { lastFocus = event.target }
    document.addEventListener('focusin', rememberFocus)
    const sync = () => {
      const active = document.activeElement === document.body ? lastFocus : document.activeElement
      const focusInSidebar = drawerRef.current?.contains(active)
      const focusInMobileBar = triggerRef.current?.closest('.mobile-bar')?.contains(active)
      setIsMobile(media.matches)
      if (!media.matches) closeDrawer({ restoreFocus: false })
      if (media.matches && focusInSidebar) {
        breakpointFocusRef.current = 'trigger'
      } else if (!media.matches && (focusInMobileBar || focusInSidebar)) {
        breakpointFocusRef.current = 'sidebar'
      }
    }
    sync()
    media.addEventListener('change', sync)
    return () => { media.removeEventListener('change', sync); document.removeEventListener('focusin', rememberFocus) }
  }, [closeDrawer])

  useEffect(() => {
    const destination = breakpointFocusRef.current
    breakpointFocusRef.current = null
    if (destination === 'trigger') triggerRef.current?.focus()
    if (destination === 'sidebar') {
      const drawer = drawerRef.current
      const target = drawer?.querySelector('a[aria-current="page"]') || drawer?.querySelector('a[href]') || drawer
      target?.focus()
    }
  }, [isMobile])

  useEffect(() => {
    if (previousPathRef.current !== path) {
      previousPathRef.current = path
      closeDrawer({ restoreFocus: false })
    }
  }, [path, closeDrawer])

  useEffect(() => {
    if (!drawerOpen || !isMobile) return undefined
    const drawer = drawerRef.current
    const shell = drawer?.closest('.shell')
    if (!drawer || !shell) return undefined

    const previousOverflow = document.body.style.overflow
    const background = [...shell.children]
      .filter((element) => element !== drawer && !element.classList.contains('sb-backdrop'))
      .map((element) => ({
        element,
        hadInert: element.hasAttribute('inert'),
        inertValue: element.getAttribute('inert'),
      }))
    document.body.style.overflow = 'hidden'
    for (const { element } of background) element.setAttribute('inert', '')

    let restored = false
    const restore = () => {
      if (restored) return
      restored = true
      document.body.style.overflow = previousOverflow
      for (const { element, hadInert, inertValue } of background) {
        if (hadInert) element.setAttribute('inert', inertValue ?? '')
        else element.removeAttribute('inert')
      }
      if (restoreEnvironmentRef.current === restore) restoreEnvironmentRef.current = null
    }
    restoreEnvironmentRef.current = restore

    const focusables = () => [...drawer.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
    const frame = requestAnimationFrame(() => (focusables()[0] || drawer).focus())
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeDrawer()
        return
      }
      if (event.key !== 'Tab') return
      const nodes = focusables()
      if (nodes.length === 0) {
        event.preventDefault()
        drawer.focus()
        return
      }
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('keydown', onKeyDown)
      restore()
    }
  }, [drawerOpen, isMobile, closeDrawer])

  useEffect(() => {
    let mounted = true
    getNavigationContext()
      .then((data) => { if (mounted) setContext(data) })
      .catch(() => { if (mounted) setContext(null) })
      .finally(() => { if (mounted) setLoading(false) })
    return () => {
      mounted = false
    }
  }, [])

  const access = resolveAccess(context || {})
  const actorRole = access.role
  const isPanel = access.hasPanel
  const isCenterActor = actorRole === 'administradora' || actorRole === 'asistente'
  // EL COACH NO OPERA EL CENTRO. Su única puerta en el KPI es su entrenamiento
  // (el middleware lo encierra ahí), así que darle el menú del centro sería
  // ofrecerle nueve pantallas que lo van a rebotar. Sin esta rama el menú le
  // salía VACÍO: isCenterActor era false y `items` quedaba en [].
  const esCoach = actorRole === 'coach'
  const centros = access.centers
  const esCoordinador = access.isCoordinator
  const centroDelPlan = centroId || centros[0]?.id || null
  const tienePlan = !access.isReadonlyGlobal && tienePlanPropio(actorRole)
  const planSinCentro = tienePlan && !centroDelPlan
  // El contexto visual procede de la ruta y del alcance fresco del servidor;
  // no concede permisos ni sustituye las guardas de cada página/acción.
  const isCenterContext = isPanel && centros.some(c => String(c.id) === String(centroId))
    && (path === `/centro/${centroId}` || path.startsWith(`/centro/${centroId}/`))
  const mostrarRegreso = isCenterContext
  const etiquetaRegreso = esCoordinador ? 'Volver al panel' : 'Volver a Administración'

  const ent = useResumenEntrenamiento(loading ? null : actorRole, centroDelPlan)

  // El pendiente se anuncia en Entrenamiento; la cola vive dentro de esa sección.
  const [firmas, setFirmas] = useState(0)
  const firmaDrills = !access.isReadonlyGlobal && rolesQueFirma(actorRole).length > 0
  const canViewCentersPage = access.canViewCentersPage || (access.isReadonlyGlobal && Boolean(context?.capabilities?.viewCenters))
  const canViewUsersPage = access.canViewUsersPage || (access.isReadonlyGlobal && Boolean(context?.capabilities?.viewUsers))
  useEffect(() => {
    let active = true
    if (!centroDelPlan || !firmaDrills) { setFirmas(0); return }
    const cargar = () => contadorFirmas(Number(centroDelPlan))
      .then((r) => { if (active && r && !r.error) setFirmas(r.n) })
      .catch(() => {})
    cargar()
    // Se vuelve a pedir al navegar (`path`) y al volver a la pestaña: la firma
    // pudo hacerse en la cola o en otra pestaña y el badge se quedaba viejo.
    window.addEventListener('focus', cargar)
    return () => { active = false; window.removeEventListener('focus', cargar) }
  }, [centroDelPlan, firmaDrills, path])

  const adminItems = [
    { label: 'Panel general', icon: 'grid', href: '/dashboard' },
    { label: 'Reunión semanal', icon: 'calendar', href: '/dashboard/reunion-semanal' },
    { label: 'Crecimiento', icon: 'target', href: '/dashboard/crecimiento' },
    { label: 'Ranking', icon: 'trophy', href: '/dashboard/ranking' },
    { label: 'Historial', icon: 'calendar', href: '/dashboard/historial' },
    ...(access.canViewAdminTraining
      ? [{ label: esCoordinador ? 'Entrenamiento de mis centros' : 'Entrenamiento', icon: 'book', href: '/dashboard/entrenamiento' }]
      : []),
    ...(tienePlan && centroDelPlan
      ? [{ label: 'Mi entrenamiento', icon: 'book', href: `/centro/${centroDelPlan}/entrenamiento`, entrenamiento: true, badge: firmas > 0 ? `${firmas} firmas` : null }]
      : []),
    ...(access.canViewOficio ? [{ label: esCoordinador ? 'Puestos de mis centros' : 'Puestos de la gente', icon: 'shield', href: '/dashboard/entrenamiento/oficio' }] : []),
  ]
  const configItems = [
    ...(access.canViewZoho ? [{ label: 'Conexión Zoho', icon: 'doc', href: '/dashboard/zoho' }] : []),
    ...(access.canViewCaja ? [{ label: 'Curva 13 · Caja', icon: 'sheet', href: '/dashboard/caja' }] : []),
    ...(access.canViewContabilidad ? [{ label: 'Contabilidad diaria', icon: 'sheet', href: '/dashboard/contabilidad' }, { label: 'Cierre mensual', icon: 'sheet', href: '/dashboard/contabilidad/cierre' }] : []),
    ...(access.isMaster || access.isReadonlyGlobal ? [{ label: 'Referidos', icon: 'users', href: '/dashboard/referidos' }] : []),
    ...(canViewCentersPage ? [{ label: 'Gestión centros', icon: 'building', href: '/dashboard/centros' }] : []),
    ...(canViewUsersPage ? [{ label: 'Usuarios', icon: 'users', href: '/dashboard/usuarios' }] : []),
  ]
  const centroItems = [
    { label: 'Resumen', icon: 'grid', href: `/centro/${centroId}`, tour: 'nav.resumen' },
    { label: 'Ruta de Nivel', icon: 'target', href: `/centro/${centroId}/ruta-nivel`, tour: 'nav.ruta' },
    { label: 'KPI Mensual', icon: 'edit', href: `/centro/${centroId}/kpi`, tour: 'nav.kpi' },
    { label: 'Grupos y Fusiones', icon: 'groups', href: `/centro/${centroId}/grupos`, tour: 'nav.grupos' },
    { label: 'Cuadro de Negocio', icon: 'sheet', href: `/centro/${centroId}/cuadro`, tour: 'nav.cuadro' },
    { label: 'Clases de Prueba', icon: 'calendar', href: `/centro/${centroId}/eventos`, tour: 'nav.eventos' },
    { label: 'Referidos', icon: 'users', href: `/centro/${centroId}/referidos` },
    { label: 'Entrenamiento', icon: 'book', href: `/centro/${centroId}/entrenamiento`, tour: 'nav.entrenamiento', entrenamiento: true, badge: firmas > 0 ? `${firmas} firmas` : null },
  ]
  // El Coach solo alcanza sus grupos y el árbol de entrenamiento (lo encierra
  // el middleware). Su contador muestra únicamente el plan de oficio.
  const coachItems = [
    { label: 'Mis grupos', icon: 'groups', href: `/centro/${centroId}/mis-grupos` },
    { label: 'Entrenamiento', icon: 'book', href: `/centro/${centroId}/entrenamiento`, entrenamiento: true },
  ]

  const items = isPanel
    ? (isCenterContext ? centroItems : adminItems)
    : centroId ? (esCoach ? coachItems : isCenterActor ? centroItems : []) : []
  const roleLabel = isPanel
    ? access.isMaster ? 'Master' : access.isReadonlyGlobal ? (actorRole === 'supervisor' ? 'Supervisor lectura' : 'General lectura') : access.roleLabel
    : (centroNombre || 'Centro')

  async function logout() {
    try { await logoutAction() } catch {}
    localStorage.clear()
    router.push('/login')
  }
  // UN SOLO enlace marcado como "página actual", y es el más específico del
  // menú que cubre la ruta abierta. La regla anterior (exacta, más un caso
  // especial de prefijo para el árbol de entrenamiento) marcaba DOS a la vez en
  // /dashboard/entrenamiento/oficio y en /centro/<id>/entrenamiento/firmas. La
  // decide components/nav-activo.mjs, que es la misma función que usa el
  // barrido R10 para saber qué enlace exigir activo en cada ruta.
  const activo = hrefActivo(path, [...items, ...configItems, { href: '/perfil' }].map((i) => i.href))
  const isActive = (href) => href === activo
  const isCenterActive = (centerId) => {
    const prefix = `/centro/${centerId}`
    return path === prefix || path.startsWith(`${prefix}/`)
  }

  const navigationLink = (item, extraClass = '') => (
    <Link key={item.href} href={item.href} title={item.label} data-tour={item.tour}
      onClick={() => closeDrawer({ restoreFocus: false })}
      aria-current={isActive(item.href) ? 'page' : undefined}
      className={`sb__item${extraClass}${isActive(item.href) ? ' sb__item--active' : ''}`}>
      <Icon name={item.icon} />
      {item.entrenamiento ? (
        <span className="sb__training">
          <span>{item.label}</span>
          <ResumenEntrenamiento datos={ent} compacto />
          {item.badge && <span className="sb__badge sb__training-firmas">{item.badge}</span>}
        </span>
      ) : <span>{item.label}</span>}
      {!item.entrenamiento && item.badge && <span className="sb__badge" style={{ color: 'var(--text)' }}>{item.badge}</span>}
    </Link>
  )

  return (
    <>
      <header className="mobile-bar">
        <button ref={triggerRef} type="button" className="mobile-bar__menu"
          aria-label="Abrir menú" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}>
          <Icon name="menu" />
        </button>
        <Logo size={34} />
        <span className="mobile-bar__context">{centroNombre || roleLabel}</span>
      </header>
      {drawerOpen && (
        <button type="button" className="sb-backdrop" aria-label="Cerrar menú al tocar fuera"
          onPointerDown={(event) => event.preventDefault()} onClick={() => closeDrawer()} />
      )}
      <aside ref={drawerRef} className={`sb${drawerOpen ? ' sb--open' : ''}`}
        aria-label="Navegación principal" role={isMobile ? 'dialog' : undefined}
        aria-modal={isMobile ? 'true' : undefined}
        aria-hidden={isMobile ? !drawerOpen : undefined}
        inert={isMobile && !drawerOpen ? true : undefined} tabIndex={-1} data-navigation-state={loading ? 'loading' : 'ready'}>
      <button type="button" className="sb__close" aria-label="Cerrar menú" onClick={() => closeDrawer()}>×</button>
      {/* Brand */}
      <div className="sb__brand">
        <Logo size={40} />
        <div className="sb__role">
          <span style={{ width: 14, height: 14, color: 'var(--ts-green)' }}><Icon name={isPanel ? 'shield' : 'building'} /></span>
          <span className="label">{roleLabel}</span>
        </div>
      </div>

      <nav className="sb__nav">
        <div className="sb__section label">{isCenterContext ? 'Centro' : isPanel ? 'Panel' : 'Mi centro'}</div>
        {items.map(item => navigationLink(item))}

        {isPanel && planSinCentro && (
          <>
            <span className="sb__item" aria-disabled="true">
              <Icon name="book" /><span>Entrenamiento</span>
            </span>
            <div className="sb__section label" style={{ paddingTop: 0 }}>
              Pídele a gerencia que te asigne un centro para abrirlo.
            </div>
          </>
        )}

        {/* Centros expandible (admin) */}
        {isPanel && centros.length > 0 && (
          <>
            <button onClick={() => setCentrosOpen(!centrosOpen)} className="sb__item">
              <Icon name="building" /><span>Ir a centro</span>
              <span className="sb__chev" style={{ transform: centrosOpen ? 'rotate(180deg)' : 'none' }}><Icon name="chevron" /></span>
            </button>
            {centrosOpen && centros.map(c => {
              const active = isCenterActive(c.id)
              return (
                <Link key={c.id} href={`/centro/${c.id}`} title={c.nombre}
                  onClick={() => closeDrawer({ restoreFocus: false })}
                  aria-current={active && !isCenterContext ? 'page' : undefined}
                  className={`sb__item sb__sub${active ? ' sb__item--active' : ''}`}>
                  <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: 3, background: active ? 'var(--ts-green)' : 'var(--text-faint)', flexShrink: 0 }} />
                  <span>{c.nombre.length > 18 ? c.nombre.split(' ').slice(0, 2).join(' ') : c.nombre}</span>
                </Link>
              )
            })}
          </>
        )}

        {isPanel && configItems.length > 0 && (
          <>
            <div className="sb__section label" style={{ marginTop: 6 }}>Configuración</div>
            {configItems.map(item => navigationLink(item))}
          </>
        )}
      </nav>

      {/* Footer */}
      <div className="sb__foot">
        {mostrarRegreso && (
          <Link href="/dashboard" onClick={() => closeDrawer({ restoreFocus: false })} className="sb__item sb__return"
            title={etiquetaRegreso} aria-label={etiquetaRegreso}>
            <Icon name="back" /><span>{etiquetaRegreso}</span>
          </Link>
        )}
        <ThemeToggle />
        <Link href="/perfil" onClick={() => closeDrawer({ restoreFocus: false })}
          aria-current={isActive('/perfil') ? 'page' : undefined}
          className={`sb__item${isActive('/perfil') ? ' sb__item--active' : ''}`}>
          <Icon name="user" /><span>Mi perfil</span>
        </Link>
        <button type="button" onClick={logout} className="sb__item">
          <Icon name="logout" /><span>Cerrar sesión</span>
        </button>
      </div>
      </aside>
    </>
  )
}

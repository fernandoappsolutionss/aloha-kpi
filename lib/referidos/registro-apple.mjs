// La descarga, el cambio de pestaña o volver de Wallet no prueban que se
// guardó el pase. Solo confirma el registro de la emisión vigente en PassKit.
export function observarRegistroApple(url, mostrar) {
  let timer, solicitud, consultas = 0, fin = false
  const demoras = [1000, 1500, 2500, 3500, 5000, 7000, 10000]

  function cancelar() {
    clearTimeout(timer)
    solicitud?.abort()
    solicitud = null
  }

  async function comprobar() {
    if (document.hidden || solicitud || fin) return
    const actual = solicitud = new AbortController()
    const limite = setTimeout(() => actual.abort(), 5000)
    let resultado = 'error'
    try {
      const res = await fetch(url, { signal: actual.signal, cache: 'no-store', referrerPolicy: 'no-referrer' })
      if (res.status === 404) resultado = 'caducada'
      if (res.ok) {
        const { registrada } = await res.json()
        if (registrada === true) resultado = 'confirmada'
        if (registrada === false) resultado = 'pendiente'
      }
    } catch { /* Sin red: dejar disponible la tarjeta y volver a comprobar. */ }
    finally { clearTimeout(limite) }
    if (actual !== solicitud) return
    solicitud = null
    if (resultado === 'confirmada' || resultado === 'caducada') {
      fin = true
      mostrar(resultado)
    } else if (++consultas >= demoras.length) {
      mostrar(resultado)
    } else {
      timer = setTimeout(comprobar, demoras[consultas])
    }
  }

  function alVolver() {
    if (fin) return
    cancelar()
    if (!document.hidden) {
      consultas = 0
      timer = setTimeout(comprobar, 100)
    }
  }

  timer = setTimeout(comprobar, demoras[0])
  document.addEventListener('visibilitychange', alVolver)
  window.addEventListener('pageshow', alVolver)
  window.addEventListener('focus', alVolver)
  window.addEventListener('online', alVolver)
  return () => {
    fin = true
    cancelar()
    document.removeEventListener('visibilitychange', alVolver)
    window.removeEventListener('pageshow', alVolver)
    window.removeEventListener('focus', alVolver)
    window.removeEventListener('online', alVolver)
  }
}

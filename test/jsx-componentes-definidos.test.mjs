import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

// Día a día se cayó en producción con «Application error» porque la pantalla usaba <Efectivo> y <Facturas>
// después de que un cambio borró sus funciones: la compilación no lo detecta y solo falla al dibujar.
const archivos = (dir) => readdirSync(new URL(dir, import.meta.url), { withFileTypes: true, recursive: true })
  .filter((f) => f.isFile() && /\.jsx?$/.test(f.name)).map((f) => `${f.parentPath || f.path}/${f.name}`)

test('toda pantalla define o importa los componentes que dibuja', () => {
  const faltan = []
  for (const ruta of [...archivos('../app/'), ...archivos('../components/')]) {
    const codigo = readFileSync(ruta, 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '') // sin comentarios: nombran componentes que no usan
    for (const nombre of new Set([...codigo.matchAll(/<([A-Z]\w*)[\s/>]/g)].map((m) => m[1]))) {
      const definido = new RegExp(`(?:function|class|const|let|var)\\s+${nombre}\\b|import[^;'"]*\\b${nombre}\\b[^;'"]*from|[({,]\\s*(?:\\w+\\s*:\\s*)?${nombre}\\s*[,})=]`).test(codigo)
      if (!definido) faltan.push(`${ruta.split('/aloha-').pop()}: <${nombre}>`)
    }
  }
  assert.deepEqual(faltan, [])
})

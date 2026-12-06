import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

// Leyenda de los estados del jugador en un partido. Donde salga, los cuatro van en este orden, y la marca de
// «En el banquillo» es la misma .banq que se dibuja en la columna del gráfico.
const ORDEN = ['Titular', 'Suplente', 'En el banquillo', 'No convocado']

function tsx(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return /^(\.|node_modules)/.test(e.name) ? [] : tsx(p)
    return /\.tsx$/.test(e.name) ? [p] : []
  })
}

// Rótulos de la leyenda: texto final de un elemento (`</span>Titular</span>`).
const rotulos = (src: string) => Array.from(src.matchAll(/<\/span>([^<>{}\n]+?)<\/span>/g), (m) => m[1].trim())

describe('leyenda de estados del jugador', () => {
  const raiz = join(process.cwd(), 'src')
  const sitios = tsx(raiz)
    .map((f) => ({ f: relative(raiz, f).replace(/\\/g, '/'), src: readFileSync(f, 'utf8') }))
    .filter(({ src }) => rotulos(src).some((r) => r === 'En el banquillo' || r === 'No convocado'))

  it('está en la ficha de jugador', () => {
    expect(sitios.map((s) => s.f)).toContain('components/ficha/v2/Jornadas.tsx')
  })

  it.each(sitios.map((s) => [s.f, s.src] as const))(
    '%s: Titular · Suplente · En el banquillo · No convocado',
    (_f, src) => {
      expect(rotulos(src).filter((r) => ORDEN.includes(r))).toEqual(ORDEN)
      expect(src).toMatch(/<span className="banq" \/><\/span>En el banquillo<\/span>/)
    },
  )
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// web_sitemap_grupo (14/12/2026): los datos por grupo del sitemap salen de una tabla que rellena el pipeline, no del
// RPC web_sitemap_grupos (10-12 s, fallaba siempre por el límite de 3 s). Supabase de mentira: sin red.
type Fila = { codgrupo: string; codtemporada: number; jugados: number; n_ranking: number; last_iso: string | null }
let filas: Fila[] = []
let falla = false
const pedidas: Array<[number, number]> = []

vi.mock('@/lib/supabase', () => {
  const builder = () => {
    const b: any = {
      select: () => b,
      order: () => b,
      range: (a: number, z: number) => {
        pedidas.push([a, z])
        return Promise.resolve(falla ? { data: null, error: { message: '57014' } } : { data: filas.slice(a, z + 1), error: null })
      },
    }
    return b
  }
  return { supabase: { from: (t: string) => { expect(t).toBe('web_sitemap_grupo'); return builder() }, rpc: () => { throw new Error('ya no se usa el RPC') } } }
})

async function cargar() {
  vi.resetModules()
  const m = await import('./sitemapLastmod')
  return { m, d: await m.getSitemapDatos() }
}

beforeEach(() => { filas = []; falla = false; pedidas.length = 0 })

describe('datos del sitemap desde web_sitemap_grupo', () => {
  it('lastmod por grupo, por temporada y del sitio; gate con jugados y ranking', async () => {
    filas = [
      { codgrupo: 'A', codtemporada: 21, jugados: 240, n_ranking: 10, last_iso: '2026-05-20' },
      { codgrupo: 'B', codtemporada: 22, jugados: 90, n_ranking: 10, last_iso: '2026-12-13' },
      { codgrupo: 'C', codtemporada: 22, jugados: 0, n_ranking: 3, last_iso: null },
    ]
    const { m, d } = await cargar()
    expect(d.grupo.get('B')).toEqual({ iso: '2026-12-13', jugados: 90, ranking: 10 })
    expect(d.porTemporada.get(21)).toBe('2026-05-20')
    expect(d.maxIso).toBe('2026-12-13')
    expect(m.tabTieneDatos('top10-goleadores-temporada', d.grupo.get('B'))).toBe(true)   // 10 (el tope) llega al mínimo
    expect(m.tabTieneDatos('top10-goleadores-temporada', d.grupo.get('C'))).toBe(false)
    expect(m.tabTieneDatos('clasificacion', d.grupo.get('C'))).toBe(false)
  })
  it('pagina de 1000 en 1000', async () => {
    filas = Array.from({ length: 1500 }, (_, i) => ({ codgrupo: `G${i}`, codtemporada: 22, jugados: 1, n_ranking: 10, last_iso: '2026-12-01' }))
    const { d } = await cargar()
    expect(d.grupo.size).toBe(1500)
    expect(pedidas).toEqual([[0, 999], [1000, 1999]])
  })
  it('si la lectura falla, sin datos (gate desactivado), sin romper el sitemap', async () => {
    falla = true
    const { d } = await cargar()
    expect(d.grupo.size).toBe(0)
    expect(d.maxIso).toBeUndefined()
  })
  it('el umbral del ranking no pasa del tope de la tabla (10)', async () => {
    const { m } = await cargar()
    expect(m.RANKING_MIN).toBeLessThanOrEqual(10)
    const src = readFileSync(join(__dirname, 'sitemapLastmod.ts'), 'utf8')
    expect(src).not.toContain("rpc('web_sitemap_grupos')")
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

// fichasInfo / fichasExistentes por lotes (20/12/2026): la tarjetas global de 2ª Aficionados pedía 2.643 códigos de una
// vez (400 por la URL) o recibía 1.071 filas (corte de 1.000) y salía sin pastillas ni enlaces. Supabase de mentira:
// sin red; códigos inventados. Tiene ficha quien tenga un código par.
type Llamada = { tabla: string; cols: string; col: string; ids: string[] }
let llamadas: Llamada[] = []
let falla: (ids: string[]) => 'error' | 'excepcion' | null = () => null
let enVuelo = 0
let maxEnVuelo = 0

vi.mock('@/lib/supabase', () => {
  const builder = (tabla: string) => {
    const ll: Llamada = { tabla, cols: '', col: '', ids: [] }
    const b: any = {
      select: (cols: string) => { ll.cols = cols; return b },
      in: (col: string, ids: string[]) => {
        ll.col = col; ll.ids = ids; llamadas.push(ll)
        enVuelo++; maxEnVuelo = Math.max(maxEnVuelo, enVuelo)
        return new Promise((res, rej) => setTimeout(() => {
          enVuelo--
          const f = falla(ids)
          if (f === 'excepcion') return rej(new Error('red caída (inventado)'))
          if (f === 'error') return res({ data: null, error: { code: '400', message: 'URL demasiado larga (inventado)' } })
          res({ data: ids.filter((c) => Number(c) % 2 === 0).map((c) => ({ codjugador: Number(c), posicion_pastilla: 'MED', posicion_es_estimada: Number(c) % 4 === 0 })), error: null })
        }, 1))
      },
    }
    return b
  }
  return { supabase: { from: (t: string) => builder(t) } }
})

const codigos = (n: number) => Array.from({ length: n }, (_, i) => String(900000 + i))

beforeEach(() => { llamadas = []; falla = () => null; enVuelo = 0; maxEnVuelo = 0; vi.restoreAllMocks() })

describe('fichas por lotes', () => {
  it('2.800 códigos: 10 peticiones de 300 como mucho, 5 a la vez como mucho, y el Map completo', async () => {
    const { fichasInfo } = await import('./jugador')
    const ids = codigos(2800)
    const m = await fichasInfo([...ids, ids[0], null, undefined, ''])   // repetidos y vacíos no cuentan
    expect(llamadas).toHaveLength(10)
    expect(llamadas.every((l) => l.tabla === 'web_jugador' && l.col === 'codjugador' && l.ids.length <= 300)).toBe(true)
    expect(llamadas.flatMap((l) => l.ids).sort()).toEqual(ids.slice().sort())
    expect(maxEnVuelo).toBeLessThanOrEqual(5)
    expect(m.size).toBe(1400)
    expect(m.get('900000')).toEqual({ pos: 'MED', estimada: true })
    expect(m.get('902798')).toEqual({ pos: 'MED', estimada: false })
    expect(m.has('900001')).toBe(false)   // sin ficha: sin enlace
  })

  it('un lote que falla: el resto llega, el error queda en el log y a los de ese lote no se les enlaza', async () => {
    const { fichasInfo } = await import('./jugador')
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const ids = codigos(2800)
    const lote4 = new Set(ids.slice(900, 1200))
    falla = (l) => (l.some((c) => lote4.has(c)) ? 'error' : null)
    const m = await fichasInfo(ids)
    expect(m.size).toBe(1400 - 150)
    expect(Array.from(lote4).some((c) => m.has(c))).toBe(false)
    expect(m.has('900000') && m.has('902798')).toBe(true)
    expect(err).toHaveBeenCalledTimes(1)
    const [msg, e] = err.mock.calls[0]
    expect(String(msg)).toContain('web_jugador')
    expect(String(msg)).toContain('lote 4/10')
    expect(String(msg)).toContain('900900')
    expect(e).toEqual({ code: '400', message: 'URL demasiado larga (inventado)' })
  })

  it('fichasExistentes: mismos lotes; una excepción en un lote no tumba la página', async () => {
    const { fichasExistentes } = await import('./jugador')
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const ids = codigos(650)
    falla = (l) => (l.includes('900000') ? 'excepcion' : null)
    const s = await fichasExistentes(ids)
    expect(llamadas.map((l) => l.ids.length)).toEqual([300, 300, 50])
    expect(llamadas.every((l) => l.cols === 'codjugador')).toBe(true)
    expect(s.size).toBe(175)          // los pares de los lotes 2 y 3
    expect(s.has('900000')).toBe(false)
    expect(err).toHaveBeenCalledTimes(1)
  })

  it('pocos códigos: una sola petición; ninguno: ninguna', async () => {
    const { fichasInfo } = await import('./jugador')
    expect((await fichasInfo(['900002', '900003'])).size).toBe(1)
    expect(llamadas).toHaveLength(1)
    llamadas = []
    expect((await fichasInfo([])).size).toBe(0)
    expect(llamadas).toHaveLength(0)
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

// Buscador de jugadores (17/12/2026): solo palabras de 3 letras o más, y sin recuento exacto (se pide una fila de más
// para saber si hay página siguiente). Supabase de mentira: sin red. Nombres inventados.
type Llamada = { tabla: string; cols: string; selectOpts: unknown; ilikes: string[]; colsIlike: string[]; orden: Array<[string, unknown]>; rango: [number, number] | null }
let llamadas: Llamada[] = []
let filas: Array<Record<string, unknown>> = []

vi.mock('@/lib/supabase', () => {
  const builder = (tabla: string) => {
    const ll: Llamada = { tabla, cols: '', selectOpts: undefined, ilikes: [], colsIlike: [], orden: [], rango: null }
    llamadas.push(ll)
    const b: any = {
      select: (cols: string, opts?: unknown) => { ll.cols = cols; ll.selectOpts = opts; return b },
      ilike: (col: string, pat: string) => { ll.colsIlike.push(col); ll.ilikes.push(pat); return b },
      order: (col: string, opts?: unknown) => { ll.orden.push([col, opts]); return b },
      range: (a: number, z: number) => { ll.rango = [a, z]; return Promise.resolve({ data: filas.slice(a, z + 1), error: null }) },
    }
    return b
  }
  return { supabase: { from: (t: string) => builder(t) } }
})

const jugador = (i: number) => ({ codjugador: String(1000 + i), nombre: `PEREZ INVENTADO, JUAN ${i}`, pj_total: 100 - i })

beforeEach(() => { llamadas = []; filas = [] })

describe('buscador de jugadores', () => {
  it('«ez» (2 letras) no lanza consulta y avisa de que hacen falta 3', async () => {
    const { buscarJugadores } = await import('./buscador')
    const r = await buscarJugadores('ez', 20)
    expect(llamadas).toHaveLength(0)
    expect(r).toEqual({ rows: [], hayMas: false, consultada: false })
  })

  it('«J Garcia»: se ignora la palabra de 1 letra y se busca solo la de 3 o más', async () => {
    const { tokensJugador, buscarJugadores } = await import('./buscador')
    expect(tokensJugador('J Garcia')).toEqual(['GARCIA'])
    expect(tokensJugador('de la Fuente')).toEqual(['FUENTE'])
    expect(tokensJugador('Ñu Ox')).toEqual([])
    filas = Array.from({ length: 5 }, (_, i) => jugador(i))
    await buscarJugadores('J Garcia', 20)
    expect(llamadas[0].ilikes).toEqual(['%GARCIA%'])
  })

  it('sin count=exact: pide 21 filas para una página de 20 y dice si hay siguiente', async () => {
    const { buscarJugadores } = await import('./buscador')
    filas = Array.from({ length: 45 }, (_, i) => jugador(i))
    const p1 = await buscarJugadores('Garcia', 20)
    expect(llamadas[0].selectOpts).toBeUndefined()
    expect(llamadas[0].rango).toEqual([0, 20])
    expect(p1.rows).toHaveLength(20)
    expect(p1.hayMas).toBe(true)
    const p2 = await buscarJugadores('Garcia', 20, 20)
    expect(llamadas[1].rango).toEqual([20, 40])
    expect(p2.rows.map((r) => r.codjugador)).toEqual(filas.slice(20, 40).map((r) => r.codjugador))
    expect(p2.hayMas).toBe(true)
    const p3 = await buscarJugadores('Garcia', 20, 40)
    expect(p3.rows).toHaveLength(5)
    expect(p3.hayMas).toBe(false)
  })

  it('con exactamente 20 resultados no hay página siguiente', async () => {
    const { buscarJugadores } = await import('./buscador')
    filas = Array.from({ length: 20 }, (_, i) => jugador(i))
    const r = await buscarJugadores('Garcia', 20)
    expect(r.rows).toHaveLength(20)
    expect(r.hayMas).toBe(false)
  })

  it('lee de web_jugador_busqueda (18/12): mismas columnas, mismo filtro y mismo orden que leía de web_jugador', async () => {
    const { buscarJugadores, TABLA_JUGADORES } = await import('./buscador')
    expect(TABLA_JUGADORES).toBe('web_jugador_busqueda')
    filas = Array.from({ length: 3 }, (_, i) => jugador(i))
    await buscarJugadores('ale san', 8)
    const ll = llamadas[0]
    expect(ll.tabla).toBe('web_jugador_busqueda')
    expect(ll.cols).toBe('codjugador, nombre, escudo_actual, posicion_pastilla, posicion_es_estimada, pj_total, equipo_actual_nombre, codtemporada_ultima')
    expect(ll.colsIlike).toEqual(['nombre_busqueda', 'nombre_busqueda'])
    expect(ll.ilikes).toEqual(['%ALE%', '%SAN%'])
    expect(ll.orden).toEqual([['pj_total', { ascending: false, nullsFirst: false }], ['codjugador', undefined]])
    expect(ll.selectOpts).toBeUndefined()
    expect(ll.rango).toEqual([0, 8])
  })
})

import { describe, it, expect } from 'vitest'
import { valorBarra, mediaJornadas } from './barraJornada'

describe('mediaJornadas', () => {
  it('732695 en 2026-27: (3+3+1+1+2 jugados - 1 banquillo con amarilla) / 5 = 1,8', () => {
    const e = [{ tipo: 'valor', v: 3 }, { tipo: 'valor', v: 3 }, { tipo: 'banquillo', v: null }, { tipo: 'banquillo', v: -1 },
      { tipo: 'valor', v: 1 }, { tipo: 'valor', v: 1 }, ...Array.from({ length: 6 }, () => ({ tipo: 'banquillo', v: null })),
      { tipo: 'no_jugo' }, { tipo: 'valor', v: 2 }]
    expect(mediaJornadas(e)).toBeCloseTo(1.8, 9)
  })
  it('sin partidos jugados: 0', () => {
    expect(mediaJornadas([{ tipo: 'banquillo', v: -1 }, { tipo: 'no_jugo' }])).toBe(0)
  })
})

describe('valorBarra', () => {
  it('banquillo con tarjeta (-1): pinta su barra de -1', () => {
    expect(valorBarra({ tipo: 'banquillo', v: -1 })).toBe(-1)
  })
  it('banquillo sin puntos: sin barra', () => {
    expect(valorBarra({ tipo: 'banquillo', v: null })).toBeNull()
    expect(valorBarra({ tipo: 'banquillo' })).toBeNull()
  })
  it('jugó: sus puntos (también 0)', () => {
    expect(valorBarra({ tipo: 'valor', v: 3 })).toBe(3)
    expect(valorBarra({ tipo: 'valor', v: 0 })).toBe(0)
  })
  it('no convocado, otro equipo, sin dato: sin barra', () => {
    for (const tipo of ['no_jugo', 'otro_equipo', 'sin_dato']) expect(valorBarra({ tipo })).toBeNull()
  })
})

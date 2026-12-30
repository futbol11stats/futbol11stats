import { describe, it, expect } from 'vitest'
import { valorBarra } from './barraJornada'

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

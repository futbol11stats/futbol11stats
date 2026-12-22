import { describe, it, expect } from 'vitest'
import { terceraCifraTemporada, guantePartido } from './cifraTemporada'

describe('terceraCifraTemporada', () => {
  it('portero: goles encajados de la temporada, no los goles a favor', () => {
    expect(terceraCifraTemporada({ goles: 0, goles_encajados: 37 }, true)).toEqual({ valor: 37, etiqueta: 'GOLES ENC.', enContra: true })
  })

  it('portero que jugó de campo en esa etapa (encajados nulo): null (se pinta «—», no 0)', () => {
    expect(terceraCifraTemporada({ goles: 0, goles_encajados: null }, true)).toEqual({ valor: null, etiqueta: 'GOLES ENC.', enContra: true })
  })

  it('jugador de campo: sus goles, sin cambios', () => {
    expect(terceraCifraTemporada({ goles: 12, goles_encajados: 40 }, false)).toEqual({ valor: 12, etiqueta: 'GOLES', enContra: false })
  })
})

describe('guantePartido', () => {
  it('portero con 0 encajados en el partido: guante', () => {
    expect(guantePartido(0)).toBe(true)
  })

  it('partido que jugó de campo (encajados nulo): sin guante (no es un 0)', () => {
    expect(guantePartido(null)).toBe(false)
    expect(guantePartido(undefined)).toBe(false)
  })

  it('portero que encaja: sin guante', () => {
    expect(guantePartido(2)).toBe(false)
  })
})

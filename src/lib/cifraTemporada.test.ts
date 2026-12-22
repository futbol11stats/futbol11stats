import { describe, it, expect } from 'vitest'
import { terceraCifraTemporada } from './cifraTemporada'

describe('terceraCifraTemporada', () => {
  it('portero: goles encajados de la temporada, no los goles a favor', () => {
    expect(terceraCifraTemporada({ goles: 0, goles_encajados: 37 }, true)).toEqual({ valor: 37, etiqueta: 'GOLES ENC.', enContra: true })
  })

  it('portero sin dato de encajados: 0, como la columna GC de la trayectoria', () => {
    expect(terceraCifraTemporada({ goles: 0, goles_encajados: null }, true)).toEqual({ valor: 0, etiqueta: 'GOLES ENC.', enContra: true })
  })

  it('jugador de campo: sus goles, sin cambios', () => {
    expect(terceraCifraTemporada({ goles: 12, goles_encajados: 40 }, false)).toEqual({ valor: 12, etiqueta: 'GOLES', enContra: false })
  })
})

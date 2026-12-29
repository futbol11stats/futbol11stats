import { describe, it, expect } from 'vitest'
import { eventosJornada } from './eventosJornada'

describe('eventosJornada', () => {
  it('jugó: gol, portería a cero y tarjetas', () => {
    expect(eventosJornada({ estado: { tipo: 'valor' }, goles: 2, minutos: 90, gc: 0, amarillas: 1, dobles: 0, rojas: 0 }))
      .toEqual({ eventos: ['gol', 'p0', 'ta'], goles: 2 })
  })

  it('banquillo (jugado=false): muestra sus tarjetas', () => {
    expect(eventosJornada({ estado: { tipo: 'banquillo' }, goles: 0, minutos: 0, gc: null, amarillas: 1, dobles: 0, rojas: 1 }))
      .toEqual({ eventos: ['ta', 'tr'], goles: 0 })
    expect(eventosJornada({ estado: { tipo: 'banquillo' }, amarillas: 0, dobles: 1, rojas: 0 }))
      .toEqual({ eventos: ['td'], goles: 0 })
  })

  it('banquillo: nunca gol ni portería a cero, aunque la fila traiga cifras', () => {
    expect(eventosJornada({ estado: { tipo: 'banquillo' }, goles: 1, minutos: 90, gc: 0 }))
      .toEqual({ eventos: [], goles: 0 })
  })

  it('no convocado, otro equipo o sin dato: nada', () => {
    for (const tipo of ['no_jugo', 'otro_equipo', 'sin_dato']) expect(eventosJornada({ estado: { tipo }, amarillas: 1 })).toBeNull()
  })
})

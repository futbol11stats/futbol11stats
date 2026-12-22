import { describe, it, expect } from 'vitest'
import { porteria, notaPartidosPortero, type PartidoPorteria } from './porteria'

// n partidos jugados de una etapa; `ge` = goles encajados de cada uno (null = jugó de campo).
const P = (t: string, g: string, e: string, ge: (number | null)[], jugado = true): PartidoPorteria[] =>
  ge.map((x) => ({ codtemporada: t, codgrupo: g, codequipo: e, jugado, goles_encajados: x }))
const veces = <T,>(n: number, x: T): T[] => Array.from({ length: n }, () => x)

describe('porteria', () => {
  it('11206079 (control): portero de carrera (44 de 73) pero T20 de campo (3 de 31): nota en esa temporada', () => {
    // Recuentos reales a 22/12: T20 31 PJ (3 de portero, 6 encajados), T21 29 (28, 44), T22 13 (13, 26).
    const ps = [
      ...P('20', 'g20', 'e1', [2, 2, 2, ...veces(28, null)]),
      ...P('21', 'g21', 'e1', [...veces(22, 2), 0, 0, 0, 0, 0, 0, null]),
      ...P('22', 'g22', 'e1', [...veces(13, 2)]),
      ...P('22', 'g22', 'e1', [null, null], false),   // convocado sin jugar: no cuenta
    ]
    const r = porteria(ps, false)
    expect(r).toMatchObject({ portero: true, pj: 73, pjPortero: 44, encajados: 6 + 44 + 26 })
    expect(r.gcPorPartido).toBeCloseTo(76 / 44)
    expect(r.porteroTemporada('20')).toBe(false)
    expect(r.pjPorteroEtapa('20', 'g20', 'e1')).toBe(3)
    expect(r.porteroTemporada('21')).toBe(true)
    expect(r.porteroTemporada('22')).toBe(true)
  })

  it('102492 (control): la final de T17 jugada de campo no le quita el portero; GC solo de sus partidos de portero', () => {
    const ps = [
      ...P('17', 'liga17', 'e1', [...veces(26, 1), 0, 0]), ...P('17', 'fam-copa-t17', 'e1', [null]),
      ...P('18', 'liga18', 'e1', [...veces(18, 1), ...veces(10, 0)]),
    ]
    const r = porteria(ps, true)
    expect(r).toMatchObject({ portero: true, pj: 57, pjPortero: 56, encajados: 44 })
    expect(r.gcPorPartido).toBeCloseTo(44 / 56)
    expect(r.porteroTemporada('17')).toBe(true)
    expect(r.pjPorteroEtapa('17', 'fam-copa-t17', 'e1')).toBe(0)
  })

  it('152677 (control): todos sus partidos de portero', () => {
    const r = porteria(P('22', 'g', 'e', veces(11, 1)), true)
    expect(r).toMatchObject({ portero: true, pj: 11, pjPortero: 11 })
  })

  it('jugador de campo con algún partido de portero: no es portero; cuenta sus partidos de portero', () => {
    const r = porteria(P('22', 'g', 'e', [3, ...veces(20, null)]), false)
    expect(r).toMatchObject({ portero: false, pjPortero: 1, encajados: 3 })
    expect(r.porteroTemporada('22')).toBe(false)
    expect(notaPartidosPortero(r.pjPortero)).toBe('1 partido de portero')
    expect(notaPartidosPortero(3)).toBe('3 partidos de portero')
  })

  it('la mitad justa no es mayoría', () => {
    expect(porteria(P('22', 'g', 'e', [1, 1, null, null]), true).portero).toBe(false)
  })

  it('sin filas de partidos: respaldo web_jugador.es_portero', () => {
    expect(porteria([], true).portero).toBe(true)
    expect(porteria([], true).porteroTemporada('22')).toBe(true)
    expect(porteria([], false).portero).toBe(false)
  })
})

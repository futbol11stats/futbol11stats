import { describe, it, expect } from 'vitest'
import { totalesCarrera, tituloSinDatoEnc, descripcionJugador } from './totalesCarrera'
import { fmtNum } from './formato'

const E = (codtemporada: string, pj: number, minutos: number, titular: number, suplente: number, goles: number,
  porterias_cero: number | null, goles_encajados: number | null) =>
  ({ codtemporada, pj, minutos, titular, suplente, goles, porterias_cero, goles_encajados })

// Caso de control 152677 (portero; etapas reales de web_jugador_carrera a 22/12). web_jugador da 140 PJ, 12.162 min,
// 137 titular, 46 P0 y 171 encajados porque deja fuera su copa de T18 (4 PJ, 390 min, 1 P0, 4 encajados).
const C152677 = [
  E('22', 11, 914, 11, 0, 0, 3, 15), E('21', 26, 2229, 26, 0, 0, 9, 30), E('20', 30, 2576, 28, 2, 0, 6, 49),
  E('19', 8, 674, 7, 1, 0, 1, 16), E('19', 9, 810, 9, 0, 0, 3, 11), E('18', 4, 360, 4, 0, 0, 1, 3),
  E('18', 4, 390, 4, 0, 0, 1, 4) /* copa */, E('18', 21, 1809, 21, 0, 0, 5, 31), E('17', 31, 2790, 31, 0, 0, 18, 16),
]

describe('totalesCarrera', () => {
  it('152677: suma liga + copa, cuadra con las tarjetas de Temporadas', () => {
    const t = totalesCarrera(C152677)
    expect(t).toMatchObject({ pj: 144, minutos: 12552, titular: 141, suplente: 3, goles: 0, porteriasCero: 47, golesEncajados: 175, pjSinDatoEnc: 0, temporadas: 6 })
    expect(t.gcPorPartido).toBeCloseTo(175 / 144)
  })

  it('102492: una etapa sin dato de encajados -> se suma solo lo que tiene dato y se cuentan sus PJ para el «*»', () => {
    // Totales del control a 22/12: 125 PJ, 110 encajados en las etapas con dato, 1 PJ (final de copa) sin dato.
    const t = totalesCarrera([
      E('22', 10, 838, 10, 0, 0, 4, 6), E('21', 10, 900, 10, 0, 0, 2, 13), E('20', 2, 180, 2, 0, 0, 0, 4) /* copa */,
      E('20', 27, 2430, 27, 0, 0, 12, 25), E('19', 19, 1704, 19, 0, 0, 7, 18), E('18', 1, 90, 1, 0, 0, 0, 1) /* copa */,
      E('18', 27, 2430, 27, 0, 0, 14, 17), E('17', 1, 11, 0, 1, 0, null, null) /* copa */, E('17', 28, 2520, 28, 0, 0, 11, 26),
    ])
    expect(t).toMatchObject({ pj: 125, minutos: 11103, titular: 124, suplente: 1, porteriasCero: 50, golesEncajados: 110, pjSinDatoEnc: 1, temporadas: 6 })
    expect(t.gcPorPartido).toBeCloseTo(110 / 125)
    expect(tituloSinDatoEnc(t.pjSinDatoEnc)).toBe('sin dato de encajados en 1 partido')
    expect(tituloSinDatoEnc(3)).toBe('sin dato de encajados en 3 partidos')
  })

  it('jugador de campo: goles de todas las competiciones; sin ningún dato de encajados -> null', () => {
    const t = totalesCarrera([E('22', 10, 800, 8, 2, 5, null, null), E('22', 2, 120, 1, 1, 1, null, null)])
    expect(t).toMatchObject({ pj: 12, goles: 6, golesEncajados: null, gcPorPartido: null, temporadas: 1 })
  })

  it('solo copa: los totales salen de sus etapas de copa (no a 0)', () => {
    expect(totalesCarrera([E('22', 3, 270, 3, 0, 1, null, null)])).toMatchObject({ pj: 3, minutos: 270, goles: 1, temporadas: 1 })
  })

  it('etapa de 0 PJ (solo convocado): no cuenta como temporada', () => {
    expect(totalesCarrera([E('22', 0, 0, 0, 0, 0, null, null), E('21', 5, 400, 5, 0, 0, null, null)]).temporadas).toBe(1)
  })

  it('descripción para buscadores con los totales de todas las competiciones', () => {
    expect(descripcionJugador('X', ' del Y', '', { pj: 1144, goles: 3 }, fmtNum))
      .toBe('Estadísticas de X del Y: 1.144 partidos, 3 goles, ELO, ranking F11S y trayectoria completa en el fútbol aficionado de Madrid.')
  })
})

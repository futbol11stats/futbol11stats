import { describe, it, expect } from 'vitest'
import { ventanasForma, ultimosDePartidos, aPartidoCrono } from './forma'

// EL CASO REAL que destapó el bug (T22 de un jugador de 3ª RFEF): 3 partidos de Copa RFEF con jornadas
// 1-2-3 jugados en AGOSTO, y 4 de liga con jornadas 1-2-3-4 en SEPTIEMBRE. Ordenar por jornada los
// INTERCALA, así que la ventana de "últimas 5" promediaba cinco partidos que no eran los cinco últimos.
// Los puntos están elegidos para que las dos ordenaciones den medias DISTINTAS: por fecha sale 2, por
// jornada salía 4. Si alguien vuelve a ordenar por jornada, este test cae.
const COPA_AGOSTO = [
  { jornada: 1, fecha: '12/08/2026', puntos: 10, resultado: 'G', jugado: true },
  { jornada: 2, fecha: '15/08/2026', puntos: 10, resultado: 'G', jugado: true },
  { jornada: 3, fecha: '19/08/2026', puntos: 10, resultado: 'G', jugado: true },
]
const LIGA_SEPTIEMBRE = [
  { jornada: 1, fecha: '05/09/2026', puntos: 0, resultado: 'P', jugado: true },
  { jornada: 2, fecha: '12/09/2026', puntos: 0, resultado: 'P', jugado: true },
  { jornada: 3, fecha: '19/09/2026', puntos: 0, resultado: 'P', jugado: true },
  { jornada: 4, fecha: '27/09/2026', puntos: 0, resultado: 'P', jugado: true },
]
// Mezclados a propósito: el orden de llegada de la BD no debe influir.
// Pasan por el adaptador, igual que en producción (getPartidosTemporada las devuelve ya adaptadas).
const MEZCLA = [LIGA_SEPTIEMBRE[1], COPA_AGOSTO[2], LIGA_SEPTIEMBRE[3], COPA_AGOSTO[0],
                LIGA_SEPTIEMBRE[0], COPA_AGOSTO[1], LIGA_SEPTIEMBRE[2]].map(aPartidoCrono)

describe('bloque FORMA con competiciones mezcladas', () => {
  it('"últimas 5" toma los cinco últimos POR FECHA (media 2), no por jornada (que daría 4)', () => {
    const v = ventanasForma(MEZCLA)
    const u5 = v.find((x) => x.label === 'Últimas 5')
    expect(u5?.pj).toBe(5)
    expect(u5?.media).toBe(2)
  })

  it('la media de temporada no depende del orden', () => {
    const v = ventanasForma(MEZCLA)
    expect(v.find((x) => x.label === 'Temporada')?.media).toBeCloseTo(30 / 7, 6)
  })

  // La racha de 5 chips usa EL MISMO comparador (cronoAsc), pero vive en jugadorV2 porque necesita
  // marcadorLocalVisitante, que arrastra el cliente de BD. El mecanismo queda cubierto por estos tests.

  it('"últimos partidos" empieza por el más reciente de verdad', () => {
    expect(ultimosDePartidos(MEZCLA, 3).map((p) => p.fecha))
      .toEqual(['27/09/2026', '19/09/2026', '12/09/2026'])
  })
})

// Banquillo con tarjeta (jugado=false): su punto (negativo) RESTA en la ventana en cuyo periodo cae, pero no
// cuenta como partido ni sale en «últimos partidos». Caso real: 732695 en 2026-27 (datos de puntos y fechas
// ilustrativos con la misma forma: 5 jugados 3+3+1+1+2 = 10, amarilla en el banquillo de J4 = -1).
describe('bloque FORMA: banquillo con tarjeta', () => {
  const C732695 = [
    { jornada: 1, fecha: '13/09/2026', puntos: 3, jugado: true },
    { jornada: 2, fecha: '20/09/2026', puntos: 3, jugado: true },
    { jornada: 3, fecha: '27/09/2026', puntos: null, jugado: false },
    { jornada: 4, fecha: '04/10/2026', puntos: -1, jugado: false },
    { jornada: 5, fecha: '11/10/2026', puntos: 1, jugado: true },
    { jornada: 6, fecha: '18/10/2026', puntos: 1, jugado: true },
    { jornada: 7, fecha: '25/10/2026', puntos: null, jugado: false },
    { jornada: 14, fecha: '20/12/2026', puntos: 2, jugado: true },
  ].map(aPartidoCrono)

  it('732695: 5 PJ, 9 puntos, 1,8 en las tres ventanas', () => {
    for (const v of ventanasForma(C732695)) {
      expect(v.pj).toBe(5)
      expect(v.media).toBeCloseTo(1.8, 9)
    }
  })

  it('el banquillo fuera del periodo de la ventana no resta en ella; en «Temporada» sí', () => {
    // Jugados J1 4, J2 3, J5 1, J6 1, J14 2 (= 11). Banquillo J0 -3 (ANTES del primer jugado) y J4 -1 (dentro).
    const ps = [...[{ jornada: 0, fecha: '06/09/2026', puntos: -3, jugado: false },
                    { jornada: 1, fecha: '13/09/2026', puntos: 4, jugado: true }].map(aPartidoCrono), ...C732695.slice(1)]
    const [u5, u10, temp] = ventanasForma(ps)
    expect(u5.media).toBeCloseTo((11 - 1) / 5, 9)        // J0 fuera del periodo J1..J14
    expect(u10.media).toBeCloseTo((11 - 1) / 5, 9)
    expect(temp.media).toBeCloseTo((11 - 1 - 3) / 5, 9)  // = media de los totales
    expect(u5.delta).toBeCloseTo(2 - 1.4, 9)
  })

  it('«últimos partidos» no incluye filas de banquillo', () => {
    expect(ultimosDePartidos(C732695, 3).map((p) => p.jornadaEtiqueta)).toEqual([14, 6, 5])
  })

  it('fila sin flag jugado: ni partido ni banquillo', () => {
    const v = ventanasForma([...C732695, aPartidoCrono({ jornada: 15, fecha: '27/12/2026', puntos: 9 })])
    expect(v[2]).toEqual(ventanasForma(C732695)[2])
  })
})

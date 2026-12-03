import { describe, it, expect } from 'vitest'
import { ordenMvpGlobal } from './mvpGlobal'

describe('MVP global de jornada', () => {
  it('los empates salen igual lleguen como lleguen: puntos, rank de su grupo, codjugador', () => {
    const A = { codjugador: '30', rank: 3, pts_fantasy: 15 }
    const B = { codjugador: '20', rank: 1, pts_fantasy: 12 }
    const C = { codjugador: '40', rank: 1, pts_fantasy: 12 }
    const D = { codjugador: '10', rank: 2, pts_fantasy: 12 }
    const permutar = <T,>(xs: T[]): T[][] => (xs.length < 2 ? [xs]
      : xs.flatMap((x, i) => permutar([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])))
    const llegadas = permutar([A, B, C, D])
    expect(llegadas).toHaveLength(24)
    for (const filas of llegadas) expect(filas.sort(ordenMvpGlobal).map((j) => j.codjugador)).toEqual(['30', '20', '40', '10'])
  })
})

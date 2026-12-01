import { describe, expect, it } from 'vitest'
import { formacionXi, topeXi, subXi, xiPorFantasy } from './xiFormacion'

const xi = (lineas: string, tope: number | null = null, extra: Record<string, unknown> = {}) => {
  const [d, m, f] = lineas.split('-').map(Number)
  const pos = ['POR', ...Array(d).fill('DEF'), ...Array(m).fill('MED'), ...Array(f).fill('DEL')]
  return pos.map((posicion) => ({ posicion, tope_club: tope, ...extra }))
}

describe('subtítulo del XI', () => {
  it('formación y tope cuando el XI lo cumple', () => {
    expect(subXi('jornada 14', xi('3-4-3', 3))).toBe('jornada 14 · 3-4-3 · máximo 3 por club')
  })
  it('tope NULL: solo la formación (final de copa)', () => {
    expect(subXi('final', xi('4-3-3'))).toBe('final · 4-3-3')
  })
  it('el número del tope sale de la columna', () => {
    expect(topeXi(xi('4-4-2', 2))).toBe(2)
  })
  it('tope distinto o nulo en alguna fila -> sin tope', () => {
    const x = xi('4-4-2', 3); x[5] = { ...x[5], tope_club: null }
    expect(topeXi(x)).toBeNull()
  })
  it('sin formación si no son 11 con portero y líneas', () => {
    expect(formacionXi(xi('4-4-2').slice(0, 10))).toBeNull()
    const x = xi('4-4-2'); x[0] = { ...x[0], posicion: 'DEF' }
    expect(formacionXi(x)).toBeNull()
    const y = xi('4-4-2'); y[3] = { ...y[3], posicion: '—' }
    expect(formacionXi(y)).toBeNull()
    expect(subXi('jornada 3', y)).toBe('jornada 3')
  })
  it('copa sin power ni pts_por_jornada cuenta como por fantasy; con power, no', () => {
    expect(xiPorFantasy(xi('4-3-3', null, { power_ranking: null }))).toBe(true)
    expect(xiPorFantasy(xi('4-3-3', null, { power_ranking: 7 }))).toBe(false)
  })
})

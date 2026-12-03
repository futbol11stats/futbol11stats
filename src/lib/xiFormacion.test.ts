import { describe, expect, it } from 'vitest'
import { formacionXi, topeXi, subXi, colocarXi, xiPorFantasy } from './xiFormacion'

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

describe('colocarXi', () => {
  const xi = (s: string) => s.split(' ').map((posicion) => ({ posicion }))
  it('con formación, cada uno en su línea', () => {
    const c = colocarXi(xi('POR DEF DEF DEF MED MED MED MED DEL DEL DEL'))
    expect(c.map((d) => d.y)).toEqual([88, 70, 70, 70, 48, 48, 48, 48, 24, 24, 24])
    expect(c[0].x).toBe(50)
  })
  it('sin formación (portero + 10 «—»): dos filas de cinco y subtítulo sin formación', () => {
    const s = xi('POR — — — — — — — — — DEL')
    const c = colocarXi(s)
    expect(c).toHaveLength(11)
    expect(c.filter((d) => d.y === 62)).toHaveLength(5)
    expect(c.filter((d) => d.y === 32)).toHaveLength(5)
    expect(c.find((d) => d.p.posicion === 'DEL')!.y).toBe(32)
    expect(subXi('jornada 4', s.map((j) => ({ ...j, tope_club: 3 })))).toBe('jornada 4 · máximo 3 por club')
  })
})

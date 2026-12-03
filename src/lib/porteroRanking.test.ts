import { describe, it, expect } from 'vitest'
import { fmtGpj, barPctGpj, secPortero, porteriaACero } from './porteroRanking'

describe('ranking de porteros por goles encajados por partido', () => {
  it('formatea con 2 decimales y coma', () => {
    expect(fmtGpj(0.25)).toBe('0,25'); expect(fmtGpj(1)).toBe('1,00'); expect(fmtGpj(null)).toBe('—')
  })
  it('la barra premia al que menos encaja', () => {
    const t = [0.25, 0.5, 1.3]
    expect(barPctGpj(0.25, t)).toBe(100)
    expect(barPctGpj(0.5, t)).toBeLessThan(100)
    expect(barPctGpj(1.3, t)).toBeLessThan(barPctGpj(0.5, t))
    expect(barPctGpj(1.3, t)).toBeGreaterThan(0)
  })
  it('un 0,00 no rompe la barra', () => {
    expect(barPctGpj(0, [0, 0.5])).toBe(100)
    expect(barPctGpj(0.5, [0, 0.5])).toBeGreaterThan(0)
    expect(barPctGpj(null, [0, 0.5])).toBe(0)
  })
  it('dato secundario', () => {
    expect(secPortero(6, 8)).toBe('6 porterías a cero · 8 PJ')
    expect(secPortero(1, 3)).toBe('1 portería a cero · 3 PJ')
  })
})

describe('guante de portería a cero en un partido', () => {
  it('entra en el 90 sin encajar (1 minuto): sin guante', () => {
    expect(porteriaACero(1, 0)).toBe(false); expect(porteriaACero(19, 0)).toBe(false)
  })
  it('20 minutos o más sin encajar: con guante', () => {
    expect(porteriaACero(20, 0)).toBe(true); expect(porteriaACero(90, 0)).toBe(true)
  })
  it('si encaja, o no actuó de portero: sin guante', () => {
    expect(porteriaACero(90, 1)).toBe(false); expect(porteriaACero(90, null)).toBe(false)
  })
})

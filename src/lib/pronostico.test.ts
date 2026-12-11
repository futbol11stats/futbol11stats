import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { favoritoPronostico, pronosticoDeFila, UMBRAL_CLARO, UMBRAL_IGUALADOS, UMBRAL_POR_DELANTE, type FilaPronostico } from './pronostico'

// La fila del caso de control del pipeline (prototipos/modelo_goles/test_modelo_goles.py: J13 de Preferente G4, 1.º contra 12.º):
// 69,3 / 17,6 / 13,1 -> 69 / 18 / 13. La previa de redes y el informe sacan de la MISMA fila lo mismo (modelo_goles.pct_de_fila).
const CONTROL: FilaPronostico = { p_local: 0.692791, p_empate: 0.176433, p_visitante: 0.130776, pct_local: 69, pct_empate: 18, pct_visitante: 13, modelo: 'DC-AD', version: '2026-12-11' }

describe('pronóstico publicado (web_pronostico)', () => {
  it('la web pinta los % publicados tal cual, los mismos que redes y el informe', () => {
    const p = pronosticoDeFila(CONTROL)!
    expect(p.pct).toEqual([69, 18, 13])
    expect(p.l).toBeCloseTo(0.692791, 6)
  })
  it('sin fila, sin barra', () => {
    expect(pronosticoDeFila(null)).toBeNull()
    expect(pronosticoDeFila(undefined)).toBeNull()
  })
})

describe('frase del favorito: sale de la barra y nunca la contradice', () => {
  const fila = (l: number, e: number) => pronosticoDeFila({ ...CONTROL, pct_local: l, pct_empate: e, pct_visitante: 100 - l - e })
  it('umbrales 5 / 10 / 20 puntos de diferencia entre los % de victoria', () => {
    expect(favoritoPronostico(fila(69, 18))).toEqual({ texto: 'partía como claro favorito', lado: 'local' })
    expect(favoritoPronostico(fila(40, 30))!.texto).toBe('partía por delante')          // 40 - 30 = 10
    expect(favoritoPronostico(fila(38, 30))!.texto).toBe('partía ligeramente por delante') // 38 - 32 = 6
    expect(favoritoPronostico(fila(36, 30))).toEqual({ texto: 'Llegaban igualados', lado: 'igual' })   // 36 - 34 = 2
    expect(favoritoPronostico(fila(20, 30))).toEqual({ texto: 'partía como claro favorito', lado: 'visitante' })   // 20 - 50
    expect([UMBRAL_IGUALADOS, UMBRAL_POR_DELANTE, UMBRAL_CLARO]).toEqual([5, 10, 20])
  })
  it('en todas las barras posibles: el favorito es el lado con más % de victoria, e «igualados» solo si apenas se separan', () => {
    for (let l = 0; l <= 100; l++) for (let e = 0; l + e <= 100; e++) {
      const v = 100 - l - e, f = favoritoPronostico(fila(l, e))!
      if (f.lado === 'igual') expect(Math.abs(l - v)).toBeLessThan(UMBRAL_IGUALADOS)
      else expect(f.lado === 'local' ? l > v : v > l).toBe(true)
    }
  })
  it('sin pronóstico, sin frase', () => expect(favoritoPronostico(null)).toBeNull())
})

describe('la web no calcula probabilidades', () => {
  const ficha = readFileSync(join(__dirname, '..', 'components', 'ficha', 'FichaPartidoV2.tsx'), 'utf8')
  const partido = readFileSync(join(__dirname, 'partido.ts'), 'utf8')
  it('ni fórmula ni constantes de la de antes en la ficha de partido', () => {
    for (const x of ['probsElo', 'pct3', 'HOME_ADV', 'DRAW_PEAK', 'Math.pow(10', 'favoritoFrase']) expect(ficha).not.toContain(x)
    expect(ficha).toContain('p.pronostico')
  })
  it('getPartido lee web_pronostico y la clave de caché lleva su versión', () => {
    expect(partido).toContain("from('web_pronostico')")
    expect(partido).toContain("'v19-pronostico'")
  })
})

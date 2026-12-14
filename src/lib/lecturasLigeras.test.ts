import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Timeouts de Supabase del 14/12/2026: dos lecturas por visita recorrían tablas enteras y, con la base fuera de
// memoria, se cortaban por el límite de 3 s de las consultas anónimas. Se leen ahora de una fuente pequeña.
const jugador = readFileSync(join(__dirname, 'jugador.ts'), 'utf8')
const ultima = readFileSync(join(__dirname, 'ultimaJornada.ts'), 'utf8')

describe('lecturas que no recorren tablas enteras', () => {
  it('«Ha jugado con» saca la temporada en curso de getTemporadaEnCurso, no del máximo de web_jugador', () => {
    expect(jugador).toContain('getTemporadaEnCurso()')
    expect(jugador).not.toMatch(/order\('codtemporada_ultima'/)
  })
  it('la última jornada jugada se lee de la tabla web_ultima_jornada (no de la vista) con clave de caché nueva', () => {
    expect(ultima).toContain("from('web_ultima_jornada')")
    expect(ultima).not.toContain("from('web_ultima_jornada_jugada')")
    expect(ultima).toContain("'v2-tabla'")
  })
})

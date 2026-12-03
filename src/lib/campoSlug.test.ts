import { describe, it, expect } from 'vitest'
import { campoSlug, parseCampo } from './campoSlug'

const HA = 'hierba artificial'

describe('parseCampo', () => {
  it.each([
    ['ALCORCON - LA CANALEJA (HA)', 'ALCORCON - LA CANALEJA', HA],
    ['MAJADAHONDA - ATLETICO DE MADRID C.D. (HA) CAMPO 2', 'MAJADAHONDA - ATLETICO DE MADRID C.D. CAMPO 2', HA],
    ['VALDEMORO (ANEXO ESTADIO - BOLITAS-1 H.A.)', 'VALDEMORO (ANEXO ESTADIO - BOLITAS-1)', HA],
    ['PARLA - ESTADIO DE LOS PRADOS (HA))', 'PARLA - ESTADIO DE LOS PRADOS', HA],
    ['FUENLABRADA-LA ALDEHUELA 3( HA)', 'FUENLABRADA-LA ALDEHUELA 3', HA],
    ['GETAFE (CIUDAD DEPORTIVA HA 5)', 'GETAFE (CIUDAD DEPORTIVA 5)', HA],
    ['IDB DAVID DIEZ DE LA CRUZ (ANTES CC LOS ROSALES - HA)', 'IDB DAVID DIEZ DE LA CRUZ (ANTES CC LOS ROSALES)', HA],
    ['CAMPO UNO (HB)', 'CAMPO UNO', 'hierba natural'],
    ['CAMPO UNO (T) ANEXO', 'CAMPO UNO ANEXO', 'tierra'],
    ['CAMPO T 2', 'CAMPO T 2', null],
    ['LA HABANA HAÑ', 'LA HABANA HAÑ', null],
  ])('%s', (crudo, nombre, superficie) => {
    expect(parseCampo(crudo)).toEqual({ nombre, superficie })
  })
})

// URLs publicadas: no cambian aunque el nombre mostrado ya no lleve el código.
it('campoSlug conserva las URLs', () => {
  expect(campoSlug(1, 'ALCORCON - LA CANALEJA (HA)')).toBe('1-alcorcon-la-canaleja')
  expect(campoSlug(1415, 'PARLA - ESTADIO DE LOS PRADOS (HA))')).toBe('1415-parla-estadio-de-los-prados-ha')
})

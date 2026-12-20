import { describe, it, expect } from 'vitest'
import { lineaClub, textoEquipos, textoLineaClub } from './lineaClub'

describe('lineaClub', () => {
  it('sin club (o club sin ficha): la línea no sale', () => {
    expect(lineaClub(null, 22)).toBeNull()
  })

  it('nombre completo, enlace a la ficha de club y N = equipos activos de la temporada en curso', () => {
    const l = lineaClub({
      codclub: '1234', nombre: 'AGRUPACIÓN DEPORTIVA PARQUE EUROPA',
      equipos: [
        { activo: true, codtemporada: 22 }, { activo: null, codtemporada: '22' },
        { activo: false, codtemporada: 22 },   // inactivo
        { activo: true, codtemporada: 21 },    // de la temporada pasada, aunque conste activo
      ],
    }, 22)
    expect(l).toEqual({ href: '/clubes/1234-agrupacion-deportiva-parque-europa', nombre: 'AGRUPACIÓN DEPORTIVA PARQUE EUROPA', nEquipos: 2 })
  })

  it('club sin equipos activos esta temporada (N = 0): solo «Club: X», con su enlace', () => {
    const l = lineaClub({ codclub: '77', nombre: 'C.D. RETIRADO', equipos: [{ activo: false, codtemporada: 22 }, { activo: true, codtemporada: 21 }] }, 22)
    expect(l).toEqual({ href: '/clubes/77-c-d-retirado', nombre: 'C.D. RETIRADO', nEquipos: 0 })
    expect(textoLineaClub(l!)).toBe('Club: C.D. RETIRADO')
  })

  it('texto con N > 0', () => {
    expect(textoLineaClub({ href: '/clubes/1-x', nombre: 'A.D. X', nEquipos: 1 })).toBe('Club: A.D. X · 1 equipo')
    expect(textoLineaClub({ href: '/clubes/1-x', nombre: 'A.D. X', nEquipos: 5 })).toBe('Club: A.D. X · 5 equipos')
  })

  it('singular y plural', () => {
    expect(textoEquipos(1)).toBe('1 equipo')
    expect(textoEquipos(3)).toBe('3 equipos')
  })
})

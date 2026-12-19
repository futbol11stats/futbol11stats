import { describe, it, expect } from 'vitest'
import { lineaClub, textoEquipos } from './lineaClub'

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

  it('singular y plural', () => {
    expect(textoEquipos(1)).toBe('1 equipo')
    expect(textoEquipos(3)).toBe('3 equipos')
  })
})

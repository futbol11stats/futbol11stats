import { describe, it, expect, vi } from 'vitest'

vi.mock('@/app/jugadores/sitemap', () => ({ JUGADORES_SITEMAP_CHUNK: 1, FALLBACK_PARTICIONES: 1, contarKeyset: async () => 1 }))
vi.mock('@/app/equipos/sitemap', () => ({ EQUIPOS_SITEMAP_CHUNK: 1, FALLBACK_PARTICIONES_EQ: 1 }))

import robots from './robots'

const lista = (v: string | string[] | undefined) => (v == null ? [] : Array.isArray(v) ? v : [v])

describe('robots.txt · /api/', () => {
  it('cierra /api/ a los buscadores sin cortar las suscripciones de calendario', async () => {
    const r = await robots()
    const reglas = Array.isArray(r.rules) ? r.rules : [r.rules]
    for (const ua of ['Googlebot', 'bingbot', '*']) {
      const g = reglas.find((x) => lista(x.userAgent).includes(ua))!
      expect(lista(g.disallow), ua).toContain('/api/')
      expect(lista(g.allow), ua).toEqual(['/', '/api/calendario/'])
    }
  })
})

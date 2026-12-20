import { clubSlug } from '@/lib/clubSlug'

// Línea «Club: <nombre> · N equipos» de la cabecera de la ficha de equipo. PURA: recibe el club ya leído
// (getClub, null si no hay ficha) y la temporada en curso.
// - Sin club (el equipo no tiene codclub) o sin ficha de club (getClub -> null): null, la línea no sale.
// - N = equipos del club en la temporada en curso que no están marcados inactivos. Solo `activo` no basta:
//   hay equipos de temporadas pasadas con activo = true.
// - El enlace es el canónico de la ficha de club (mismo clubSlug que /clubes/[slug]): sin 308.
export type ClubParaLinea = {
  codclub: string; nombre: string
  equipos: { activo: boolean | null; codtemporada: number | string | null }[]
}
export type LineaClub = { href: string; nombre: string; nEquipos: number }

export function lineaClub(club: ClubParaLinea | null, temporadaEnCurso: number): LineaClub | null {
  if (!club || !club.nombre) return null
  const nEquipos = club.equipos.filter((e) => Number(e.codtemporada) === temporadaEnCurso && e.activo !== false).length
  return { href: `/clubes/${clubSlug(club.codclub, club.nombre)}`, nombre: club.nombre, nEquipos }
}

export const textoEquipos = (n: number) => `${n} equipo${n === 1 ? '' : 's'}`

// Texto de la línea. Con N = 0 (club sin equipos activos esta temporada: retirados, de temporadas pasadas) solo
// «Club: X», sin «· 0 equipos».
export const textoLineaClub = (l: LineaClub) => (l.nEquipos > 0 ? `Club: ${l.nombre} · ${textoEquipos(l.nEquipos)}` : `Club: ${l.nombre}`)

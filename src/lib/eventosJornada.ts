import { porteriaACero } from '@/lib/porteroRanking'

// Carril de eventos de la tira de jornadas de la ficha de jugador (Jornadas.tsx). PURA.
// - Jugó (estado 'valor'): gol (con su número), portería a cero, amarilla, doble amarilla, roja.
// - Banquillo (convocado sin entrar, jugado=false): SOLO sus tarjetas. Un jugador del banquillo puede ser
//   amonestado o expulsado; no marca goles ni hace portería a cero. Sin minutos ni puntos (eso lo pintan
//   los otros carriles).
// - Resto (no convocado, con su otro equipo, sin dato): nada (null).
export type EventoJornada = 'gol' | 'p0' | 'ta' | 'td' | 'tr'
export type DatoEventos = {
  estado: { tipo: string }
  goles?: number | null; minutos?: number | null; gc?: number | null
  amarillas?: number | null; dobles?: number | null; rojas?: number | null
}

export function eventosJornada(d: DatoEventos): { eventos: EventoJornada[]; goles: number } | null {
  const tipo = d.estado.tipo
  if (tipo !== 'valor' && tipo !== 'banquillo') return null
  const eventos: EventoJornada[] = []
  const goles = tipo === 'valor' ? d.goles ?? 0 : 0
  if (goles > 0) eventos.push('gol')
  if (tipo === 'valor' && porteriaACero(d.minutos, d.gc)) eventos.push('p0')
  if ((d.amarillas ?? 0) > 0) eventos.push('ta')
  if ((d.dobles ?? 0) > 0) eventos.push('td')
  if ((d.rojas ?? 0) > 0) eventos.push('tr')
  return { eventos, goles }
}

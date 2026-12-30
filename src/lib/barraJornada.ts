// Valor que pinta la barra de una columna de la gráfica «Puntos y ELO por jornada» (Jornadas.tsx). PURA.
// - Jugó (estado 'valor'): sus puntos.
// - Banquillo con tarjeta (jugado=false y puntos no nulos, banquillo.v): sus puntos, normalmente negativos. La
//   barra y la cifra se pintan igual que las de un partido jugado; el resto de la columna sigue siendo banquillo
//   (sin minutos, sin ELO, su tarjeta en el carril de eventos).
// - Banquillo sin puntos, no convocado, otro equipo, sin dato: null (sin barra de valor).
export type EstadoJornada = { tipo: string; v?: number | null }

export function valorBarra(estado: EstadoJornada): number | null {
  if (estado.tipo === 'valor') return estado.v ?? 0
  if (estado.tipo === 'banquillo' && estado.v != null) return estado.v
  return null
}

// Media de la línea de la gráfica = (puntos de los partidos jugados + puntos de banquillo con tarjeta) / partidos
// jugados, igual que la media de los totales (pts_fantasy / pj). El banquillo resta pero no cuenta como partido.
// Sin partidos jugados: 0 (la gráfica no pinta media útil).
export function mediaJornadas(estados: readonly EstadoJornada[]): number {
  let suma = 0, pj = 0
  for (const e of estados) {
    if (e.tipo === 'valor') { suma += e.v ?? 0; pj++ }
    else if (e.tipo === 'banquillo' && e.v != null) suma += e.v
  }
  return pj ? suma / pj : 0
}

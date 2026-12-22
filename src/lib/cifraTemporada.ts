// Tercera cifra de la tarjeta de temporada (sección «Temporadas» de la ficha de jugador). PURA.
// - Portero de esa temporada (lib/porteria: mayoría de sus partidos jugados de esa temporada, de portero): los goles
//   encajados de esa etapa (web_jugador_carrera.goles_encajados, el mismo dato que la columna GC de la
//   trayectoria), con la etiqueta de Totales e icono de goles en contra. Nulo = en esa etapa jugó de campo: «—», no 0.
// - Jugador de campo: los goles, como siempre.
export type CifraTemporada = { valor: number | null; etiqueta: string; enContra: boolean }

export function terceraCifraTemporada(
  c: { goles: number | null; goles_encajados: number | null },
  portero: boolean,
): CifraTemporada {
  return portero
    ? { valor: c.goles_encajados, etiqueta: 'GOLES ENC.', enContra: true }
    : { valor: c.goles, etiqueta: 'GOLES', enContra: false }
}

// Guante de portería a cero en una fila de partido de la trayectoria (portero). Solo con encajados igual a 0:
// nulo = ese partido lo jugó de campo, no es un 0, así que no hay guante.
export const guantePartido = (golesEncajados: number | null | undefined): boolean => golesEncajados === 0

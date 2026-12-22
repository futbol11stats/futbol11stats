// Tercera cifra de la tarjeta de temporada (sección «Temporadas» de la ficha de jugador). PURA.
// - Portero (la misma regla que la ficha usa para «Goles enc.» en Totales: web_jugador.es_portero): los goles
//   encajados de esa etapa (web_jugador_carrera.goles_encajados, el mismo dato que la columna GC de la
//   trayectoria), con la etiqueta de Totales e icono de goles en contra. Sin dato (null): «—», no 0.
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

// Guante de portería a cero en una fila de partido de la trayectoria (portero). Solo con dato de encajados
// igual a 0: que falte el dato (null) no es un 0, así que sin dato no hay guante.
export const guantePartido = (golesEncajados: number | null | undefined): boolean => golesEncajados === 0

// Orden del MVP global de jornada: puntos, después el rank del MVP de su grupo (ya lleva el desempate del pipeline) y
// por último codjugador. Fijo: los empates no dependen del orden en que lleguen las filas.
type Fila = { codjugador: string | number; rank: number | null; pts_fantasy: number | null }

export const ordenMvpGlobal = (a: Fila, b: Fila): number => {
  const ca = String(a.codjugador), cb = String(b.codjugador)
  return (Number(b.pts_fantasy) || 0) - (Number(a.pts_fantasy) || 0)
    || (a.rank ?? 999) - (b.rank ?? 999)
    || (ca < cb ? -1 : ca > cb ? 1 : 0)
}

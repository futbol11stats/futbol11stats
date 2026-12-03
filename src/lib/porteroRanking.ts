// Ranking de porteros (porteros_temp) y su tarjeta de líder: el criterio es goles encajados por partido (goles_pj),
// MENOS es mejor. Helpers puros (sin Supabase) para poder probarlos.

export const fmtGpj = (v: number | null | undefined): string => (v == null ? '—' : Number(v).toFixed(2).replace('.', ','))

// Barra del ranking: la llena el MEJOR (el que menos encaja) y se acorta cuanto más encaja, sin llegar a 0. Con
// (mejor + 0,1) / (v + 0,1): monótona, la del líder al 100 % y un 0,00 no divide por cero. Sin dato, sin barra.
export function barPctGpj(v: number | null | undefined, todos: (number | null | undefined)[]): number {
  if (v == null) return 0
  const vals = todos.filter((x): x is number => x != null).map(Number)
  if (!vals.length) return 0
  const mejor = Math.min(...vals)
  return Math.min(100, ((mejor + 0.1) / (Number(v) + 0.1)) * 100)
}

// «6 porterías a cero · 8 PJ» (las P0 viajan en la columna `goles` de porteros_temp).
export function secPortero(p0: number | null | undefined, pj: number | null | undefined): string {
  const n = p0 ?? 0
  return `${n} ${n === 1 ? 'portería' : 'porterías'} a cero${pj != null ? ` · ${pj} PJ` : ''}`
}

// ¿Lleva guante (portería a cero) un portero en UN partido? La regla de scoring.cuenta_porteria_a_cero del pipeline:
// 0 encajados y 20 minutos o más, la misma con la que suman los rankings y los hitos.
export const porteriaACero = (minutos: number | null | undefined, encajados: number | null | undefined): boolean =>
  encajados === 0 && (minutos ?? 0) >= 20

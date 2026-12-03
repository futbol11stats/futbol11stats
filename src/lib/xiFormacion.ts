// Helpers puros del XI Óptimo (sin React ni Supabase: se testean aislados en xiFormacion.test.ts).
// Copa (XI único, 03/12/2026): ya no trae pts_por_jornada (todos juegan las mismas rondas) ni power_ranking -> sin
// power cuenta como «por fantasy». La rama racha/power de abajo y leyXiTemp se quedan de red hasta que el export
// nuevo esté verificado (se retiran en un despliegue posterior).
export const xiPorFantasy = (xi: any[]): boolean =>
  xi.some((j) => j.pts_por_jornada != null) || xi.every((j) => j.power_ranking == null)
// tope_club (web_xi_optimo / web_top_jugadores): el mismo en las 11 filas de un XI. Con valor -> el XI cumple
// «como mucho N del mismo club»; NULL -> no se aplicó (XI de un solo partido) o no pudo cumplirse, y entonces NO
// se dice. El número sale de la columna, no de un 3 escrito aquí.
export const topeXi = (xi: any[]): number | null =>
  xi.length > 0 && xi.every((j) => j.tope_club != null && j.tope_club === xi[0].tope_club) ? Number(xi[0].tope_club) : null
// Formación DEF-MED-DEL contada de `posicion`; solo con 11, un portero y las 10 de campo con línea (la reserva
// «portero + 10» o posiciones «—» -> sin formación).
export function formacionXi(xi: any[]): string | null {
  if (xi.length !== 11) return null
  const n: Record<string, number> = { POR: 0, DEF: 0, MED: 0, DEL: 0 }
  for (const j of xi) { if (!(j.posicion in n)) return null; n[j.posicion]++ }
  return n.POR === 1 ? `${n.DEF}-${n.MED}-${n.DEL}` : null
}
// Subtítulo del XI: «<base> · 3-4-3 · máximo 3 por club» (cada parte solo si existe).
export const subXi = (base: string, xi: any[]): string => {
  const f = formacionXi(xi), t = topeXi(xi)
  return [base, f, t != null ? `máximo ${t} por club` : null].filter(Boolean).join(' · ')
}

// Dónde va cada jugador en el campo (x, y en %). Con formación: cada uno en su línea. XI SIN formación (portero + 10,
// con posiciones «—»): los de campo en dos filas, que no se leen como una formación; en una sola se montaban los
// nombres. Los que sí tienen línea conocida quedan hacia su lado (DEF abajo, DEL arriba).
const LINE_Y: Record<string, number> = { POR: 88, DEF: 70, MED: 48, DEL: 24 }
const ORDEN: Record<string, number> = { DEF: 0, MED: 1, DEL: 2 }
export function colocarXi<T extends { posicion: string }>(xi: T[]): { p: T; x: number; y: number }[] {
  const fila = (arr: T[], y: number) => arr.map((p, i) => ({ p, x: ((i + 1) / (arr.length + 1)) * 100, y }))
  const de = (l: string) => xi.filter((p) => p.posicion === l)
  if (xi.every((p) => p.posicion in LINE_Y)) return ['POR', 'DEF', 'MED', 'DEL'].flatMap((l) => fila(de(l), LINE_Y[l]))
  const campo = xi.filter((p) => p.posicion !== 'POR').sort((a, b) => (ORDEN[a.posicion] ?? 1) - (ORDEN[b.posicion] ?? 1))
  const mitad = Math.ceil(campo.length / 2)
  return [...fila(de('POR'), LINE_Y.POR), ...fila(campo.slice(0, mitad), 62), ...fila(campo.slice(mitad), 32)]
}

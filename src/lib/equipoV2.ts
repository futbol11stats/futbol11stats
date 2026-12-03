// Capa de datos de la FICHA DE EQUIPO v2. Reutiliza helpers de equipo.ts (resultados por grupo,
// copas, temporadas) y replica el sistema de la ficha de jugador v2. Ruta paralela: no toca la ficha
// de equipo actual ni sus componentes.

import { supabase, sel } from '@/lib/supabase'
import { getResultadosGrupo, filaEsLocal, codgrupoFamilia, type ResultadoRow, type EquipoFicha, COLS_EQUIPO } from '@/lib/equipo'
import { esProvisional } from '@/lib/rotulos'
import { claveFecha, claveFechaDesc } from '@/lib/fechaOrden'
import { cacheEquipo, hashCols, V_PUNTOS } from '@/lib/cacheComp'
import { partidoSlug } from '@/lib/partidoSlug'
import { badgeEdad, type BadgeEdad } from '@/lib/badgeEdad'
import { anioInicioTemporada } from '@/lib/temporadaSlug'

// Paleta de la escala (hex, como en Jornadas de jugador — el runtime de Vercel no purga literales).
const PAL = ['#f87171', '#94a3b8', '#22a050', '#2ee56b', '#8cf0a2']

// Cortes de EQUIPO. web_percentiles NO tiene métricas de equipo (solo jugador), así que aquí van fijos
// (calibrados sobre Preferente, como en la maqueta). Provisionales hasta que el pipeline publique
// percentiles por categoría de equipo — ver DECISIONES-PENDIENTES.md (E-perc).
export const CORTES_EQUIPO = {
  fanJornada: [38, 48, 58, 68] as const,   // puntos fantasy de equipo en UNA jornada
  mediaFan: [42, 50, 57, 65] as const,      // media de fantasy por jornada
  elo: [1020, 1090, 1150, 1210] as const,
}
function esc(v: number, c: readonly [number, number, number, number]) {
  if (v < c[0]) return 0
  for (let i = c.length - 1; i >= 0; i--) if (v > c[i]) return i + 1
  return 1
}
export const colorFan = (v: number | null) => (v == null ? '' : PAL[esc(v, CORTES_EQUIPO.fanJornada)])
export const colorMedia = (v: number | null) => (v == null ? '' : PAL[esc(v, CORTES_EQUIPO.mediaFan)])
export const colorElo = (v: number | null) => (v == null ? '' : PAL[esc(v, CORTES_EQUIPO.elo)])


export async function getEquipoV2(cod: string): Promise<EquipoFicha | null> {
  return cacheEquipo(async () => {
    const { data, error } = await supabase.from('web_equipo').select(COLS_EQUIPO).eq('codequipo', cod).limit(1).maybeSingle()
    if (error) throw error   // no cachear null por un error transitorio (ver checklist: caché envenenada)
    return (data as unknown as EquipoFicha) || null
    // v2-eloserie: bump para recalcular con el elo_serie/elo_actual movidos por la copa (el Data Cache persiste
    // entre deploys; la revalidación por PATH regenera el HTML pero no esta caché de datos si la clave no cambia).
  }, ['getEquipoV2', V_PUNTOS, 'v1', hashCols(COLS_EQUIPO), cod], cod)   // clave derivada del select (hashCols(COLS_EQUIPO); antes 'v2-eloserie'); 'v1' = versión de lógica (bump manual si cambia la transformación post-fetch).
}

export async function getTemporadasEquipo(cod: string) {
  const cols = 'codtemporada, nombre_comp, categoria_nivel, rama, codgrupo, grupo_nombre, pj, pts, posicion_final, gf, gc, badge, fecha_inicio, fecha_fin, zona_actual, zona_jornada'
  return cacheEquipo(async () => {
    const { data, error } = await supabase.from('web_equipo_temporadas').select(cols).eq('codequipo', cod)
    if (error) throw error   // no cachear [] si la query falla (ver checklist: caché envenenada)
    return ((data || []) as any[]).sort((a, b) => String(b.codtemporada).localeCompare(String(a.codtemporada)))
    // clave derivada del select (hashCols(cols) auto-invalida al cambiar columnas; antes 'v3-finicio' a mano por
    // añadir fecha_inicio); 'v1' = versión de lógica.
  }, ['getTemporadasEquipo', 'v1', hashCols(cols), cod], cod)
}

// Temporadas (cod, número) en las que el equipo tiene ACTA de copa (JSONB web_equipo.copas). El acta
// construye la realidad: una temporada de SOLO-COPA es una temporada del equipo aunque no tenga fila de liga
// en web_equipo_temporadas. Se une a las de liga para el selector y el default de la ficha (ver FichaEquipoV2).
export async function getCopaTemporadas(cod: string): Promise<number[]> {
  return cacheEquipo(async () => {
    const { data, error } = await supabase.from('web_equipo').select('copas').eq('codequipo', cod).limit(1).maybeSingle()
    if (error) throw error   // no cachear [] por un error transitorio (ver checklist: caché envenenada)
    const raw = (data as { copas?: unknown } | null)?.copas
    if (!Array.isArray(raw)) return []
    const set = new Set<number>()
    for (const c of raw as any[]) { const n = Number((c as any)?.codtemporada); if (Number.isInteger(n)) set.add(n) }
    return Array.from(set).sort((a, b) => b - a)
  }, ['getCopaTemporadas', cod], cod)
}

// --- Serie de clasificación: una fila por jornada del equipo en su grupo de liga ---
// pts_fantasy es ACUMULADO en web_clasificacion; el fantasy de UNA jornada = diferencia con la anterior.
export type ClasifRow = {
  jornada: number; pos: number | null; pts: number | null; pts_fantasy: number | null
  mov: string | null; elo: number | null; pj: number | null
  gf: number | null; gc: number | null; pg: number | null; pe: number | null; pp: number | null
  retirado?: boolean | null     // equipo retirado de la competición en esa jornada: su pos no es un puesto
  // Fecha de la jornada (DATE, publicada por el pipeline). Sirve para ORDENAR el gráfico por cronología
  // cuando la jornada aún no se ha jugado y por tanto no hay fila de resultado de la que sacar la fecha.
  fecha_iso?: string | null
}
const COLS_CLASIF = 'jornada, pos, pts, pts_fantasy, mov, elo, pj, gf, gc, pg, pe, pp, fecha_iso, retirado'

export async function getSerieLiga(codequipo: string, codgrupo: string | null): Promise<ClasifRow[]> {
  if (!codgrupo) return []
  return cacheEquipo(async () => {
    const { data } = await supabase.from('web_clasificacion').select(COLS_CLASIF)
      .eq('codgrupo', String(codgrupo)).eq('codequipo', String(codequipo)).order('jornada', { ascending: true })
    return (data || []) as ClasifRow[]
  }, ['getSerieLiga', V_PUNTOS, 'v1', hashCols(COLS_CLASIF), codequipo, String(codgrupo)], codequipo, { codgrupo })
}

// --- Datum de una jornada para el gráfico (barra=fantasy de esa jornada; carriles marcador·pos/mov·rival) ---
export type MovDir = { dir: -1 | 0 | 1; n: number } | null
export function parseMov(mov: string | null): MovDir {
  if (!mov) return null
  if (mov.includes('↑')) return { dir: 1, n: parseInt(mov.replace(/\D/g, ''), 10) || 0 }
  if (mov.includes('↓')) return { dir: -1, n: parseInt(mov.replace(/\D/g, ''), 10) || 0 }
  return { dir: 0, n: 0 }
}
export type JornadaEquipoDatum = {
  jornada: number
  fan: number | null            // puntos fantasy de ESA jornada (diff del acumulado)
  pos: number | null; mov: MovDir
  retirado: boolean             // retirado en esa jornada -> el carril no pinta puesto ni movimiento
  provisional: boolean          // marcador con el acta abierta: se pinta con marca, fuera de Últimos partidos y racha
  rivalNombre: string | null; rivalEscudo: string | null
  marcador: string | null; signo: 'G' | 'E' | 'P' | null; esLocal: boolean | null; fecha: string | null
  codacta: string | null        // -> enlace a la ficha del partido
  eloDelta: number | null       // ΔELO de equipo del partido (post − pre, del lado del equipo; web_resultados)
}

// Cruza la serie de clasificación (fantasy/pos/mov) con los resultados del grupo (marcador/rival/localía).
//
// DOS ÓRDENES DISTINTOS, y confundirlos rompe una cosa u otra:
//   · El fantasy de UNA jornada se calcula restando el ACUMULADO de la anterior, y el acumulado de
//     web_clasificacion se acumula por NÚMERO DE JORNADA. Esa resta tiene que hacerse con la serie en orden
//     de jornada — que es como la pide getSerieLiga — o sale un valor sin sentido.
//   · Lo que se PINTA va en orden CRONOLÓGICO. Si un partido de la J10 se adelanta entre la J3 y la J4, el
//     eje dice J3 · J10 · J4 · J5. Las etiquetas desordenadas son la verdad, no un fallo.
// Por eso se calcula primero en orden de jornada y se reordena por fecha al final.
//
// Afecta a TODO lo que cuelga de este array: el gráfico, "Últimas 5/10" y la racha (formaEquipo hace
// slice(-5) sobre él) y "Últimos partidos" (slice(-3)). Los cuatro querían cronología; ninguno la tenía.
// Misma familia que el bug de FORMA del jugador; ver [[buscar-la-forma-del-bug-no-del-arreglo]].
export function buildJornadasEquipo(serie: ClasifRow[], resultados: ResultadoRow[], nombre: string, codequipo?: string | number | null): JornadaEquipoDatum[] {
  const resPorJornada = new Map<number, ResultadoRow>()
  for (const r of resultados) if (r.goles_local != null && r.goles_visitante != null) resPorJornada.set(r.jornada, r)
  const filas = serie.map((c, i) => {
    const prev = i > 0 ? (serie[i - 1].pts_fantasy ?? 0) : 0
    const fan = c.pts_fantasy != null ? Math.max(0, c.pts_fantasy - prev) : null
    const r = resPorJornada.get(c.jornada)
    let rivalNombre: string | null = null, rivalEscudo: string | null = null
    let marcador: string | null = null, signo: 'G' | 'E' | 'P' | null = null, esLocal: boolean | null = null
    let eloDelta: number | null = null
    if (r) {
      const local = filaEsLocal(r, nombre, codequipo)
      esLocal = local
      const gf = (local ? r.goles_local : r.goles_visitante) as number
      const gc = (local ? r.goles_visitante : r.goles_local) as number
      signo = gf > gc ? 'G' : gf < gc ? 'P' : 'E'
      marcador = `${r.goles_local}-${r.goles_visitante}`  // absoluto local-visitante
      rivalNombre = (local ? r.nombre_visitante : r.nombre_local) as string
      // ΔELO del lado del equipo, desde la propia fila (web_resultados). null genuino si el pipeline no lo tiene.
      const elPre = local ? r.elo_pre_local : r.elo_pre_visitante
      const elPost = local ? r.elo_post_local : r.elo_post_visitante
      eloDelta = (elPre != null && elPost != null) ? Math.round((elPost - elPre) * 10) / 10 : null
    }
    // Clave de orden: la fecha del PARTIDO si lo hay (la de verdad), y si la jornada no se ha jugado, la
    // fecha de la propia jornada en web_clasificacion. claveFecha manda al final lo que no tiene ninguna.
    const orden = claveFecha(r?.fecha_iso ?? c.fecha_iso ?? null, r?.fecha ?? null)
    return { orden, d: { jornada: c.jornada, fan, pos: c.pos, mov: parseMov(c.mov), retirado: !!c.retirado, provisional: !!r && esProvisional(r), rivalNombre, rivalEscudo, marcador, signo, esLocal, fecha: r?.fecha ?? null, codacta: r?.codacta ?? null, eloDelta } }
  })
  // Reordenar a CRONOLOGÍA ya con el fantasy calculado. Desempate por jornada: dos partidos el mismo día
  // (o dos jornadas sin fecha) mantienen el orden del calendario en vez de quedar al azar.
  return filas
    .sort((a, b) => a.orden.localeCompare(b.orden) || a.d.jornada - b.d.jornada)
    .map((x) => x.d)
}

// Escudos de rival por nombre (web_resultados no trae codequipo -> se cruza por nombre con web_equipo).
export async function escudosPorNombre(nombres: string[]): Promise<Map<string, string | null>> {
  const uniq = Array.from(new Set(nombres.filter(Boolean)))
  if (!uniq.length) return new Map()
  const { data } = await supabase.from('web_equipo').select('nombre, escudo').in('nombre', uniq)
  return new Map(((data || []) as any[]).map((e) => [e.nombre as string, (e.escudo as string) ?? null]))
}

// --- Mini clasificación: filas alrededor del equipo (±2), con la última jornada del grupo ---
// zona: la de web_clasificacion; solo decide el fondo del RETIRADO (zonaDeFila), el resto de filas no pinta zona.
export type MiniRow = { pos: number; codequipo: string; nombre: string; escudo: string | null; pts: number; me: boolean; retirado: boolean; zona: string | null }
export async function getMiniClasif(codgrupo: string | null, codequipo: string): Promise<{ filas: MiniRow[]; jornada: number | null }> {
  if (!codgrupo) return { filas: [], jornada: null }
  const cols = 'pos, codequipo, nombre_equipo, escudo, pts, retirado, zona'   // select de datos que define la caché (la de 'jornada' es auxiliar)
  return cacheEquipo(async () => {
    const { data: jr } = await supabase.from('web_clasificacion').select('jornada')
      .eq('codgrupo', String(codgrupo)).order('jornada', { ascending: false }).limit(1)
    const jornada = (jr && jr[0]?.jornada) ?? null
    if (jornada == null) return { filas: [], jornada: null }
    const { data } = await supabase.from('web_clasificacion').select(cols)
      .eq('codgrupo', String(codgrupo)).eq('jornada', jornada).order('pos', { ascending: true })
    const rows = (data || []) as any[]
    const idx = rows.findIndex((r) => String(r.codequipo) === String(codequipo))
    if (idx < 0) return { filas: [], jornada }
    const from = Math.max(0, idx - 2), to = Math.min(rows.length, idx + 3)
    const filas: MiniRow[] = rows.slice(from, to).map((r) => ({
      pos: r.pos, codequipo: String(r.codequipo), nombre: r.nombre_equipo, escudo: r.escudo ?? null,
      pts: r.pts, me: String(r.codequipo) === String(codequipo), retirado: !!r.retirado, zona: r.zona ?? null,
    }))
    return { filas, jornada }
  }, ['getMiniClasif', 'v1', hashCols(cols), String(codgrupo), codequipo], codequipo, { codgrupo })
}

// --- Análisis: balance V/E/D + casa/fuera + goles, todo desde los resultados del grupo ---
export type LadoEq = { v: number; e: number; d: number; gf: number; gc: number; pj: number }
export function analisisResultados(resultados: ResultadoRow[], nombre: string, codequipo?: string | number | null): { v: number; e: number; d: number; pj: number; casa: LadoEq; fuera: LadoEq } {
  const zero = (): LadoEq => ({ v: 0, e: 0, d: 0, gf: 0, gc: 0, pj: 0 })
  const casa = zero(), fuera = zero()
  let v = 0, e = 0, d = 0
  for (const r of resultados) {
    if (r.goles_local == null || r.goles_visitante == null) continue
    const local = filaEsLocal(r, nombre, codequipo)
    const gf = (local ? r.goles_local : r.goles_visitante) as number
    const gc = (local ? r.goles_visitante : r.goles_local) as number
    const s = gf > gc ? 'v' : gf < gc ? 'd' : 'e'
    if (s === 'v') v++; else if (s === 'd') d++; else e++
    const b = local ? casa : fuera
    b.pj++; b.gf += gf; b.gc += gc; b[s]++
  }
  return { v, e, d, pj: v + e + d, casa, fuera }
}

// --- Forma del equipo: media de PUNTOS FANTASY por partido en ventanas + racha de 5 ---
// Equivalente de equipo al bloque Forma de jugador (que también son puntos fantasy). Usa el `fan` de cada
// jornada (fantasy de esa jornada) para que hable el mismo idioma que el KPI "Media F." y se coloree con
// los MISMOS cortes (CORTES_EQUIPO.mediaFan). La racha sigue saliendo del signo del resultado.
export type VentanaEq = { label: string; media: number | null; pj: number; delta: number | null }
export function formaEquipo(jornadas: JornadaEquipoDatum[]): { ventanas: VentanaEq[]; racha: Array<{ signo: 'G' | 'E' | 'P'; jornada: number; marcador: string | null }> } {
  const conFan = jornadas.filter((j) => j.fan != null)
  const pts = conFan.map((j) => j.fan as number)
  const jug = jornadas.filter((j) => j.signo != null)
  const media = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null)
  const mTemp = media(pts)
  const win = (n: number) => { const s = pts.slice(-n); const m = media(s); return { media: m, pj: s.length, delta: m != null && mTemp != null ? m - mTemp : null } }
  const ventanas: VentanaEq[] = [
    { label: 'Últimas 5', ...win(5) },
    { label: 'Últimas 10', ...win(10) },
    { label: 'Temporada', media: mTemp, pj: pts.length, delta: null },
  ]
  // Racha: sin los PROVISIONALES (acta abierta, no computan). Sí siguen en el gráfico, con su marca.
  const racha = jug.filter((j) => !j.provisional).slice(-5).map((j) => ({ signo: j.signo as 'G' | 'E' | 'P', jornada: j.jornada, marcador: j.marcador }))
  return { ventanas, racha }
}

// --- Goles por tramos (7 tramos, incluido 90+). Filtra por grupo (que es propio de la temporada). ---
export type TramoRow = { tramo: string; gf: number; gc: number }
const TRAMOS_ORDEN = ['0-15', '16-30', '31-45', '46-60', '61-75', '76-90', '90+']
export async function getTramos(codequipo: string, codgrupo: string | null): Promise<TramoRow[]> {
  if (!codgrupo) return []
  const cols = 'tramo, gf, gc'
  return cacheEquipo(async () => {
    const { data } = await supabase.from('web_goles_tramos').select(cols)
      .eq('codequipo', String(codequipo)).eq('codgrupo', String(codgrupo))
    const rows = (data || []) as any[]
    if (!rows.length) return []
    return TRAMOS_ORDEN.map((t) => { const r = rows.find((x) => x.tramo === t); return { tramo: t, gf: r?.gf ?? 0, gc: r?.gc ?? 0 } })
  }, ['getTramos', 'v1', hashCols(cols), codequipo, String(codgrupo)], codequipo, { codgrupo })
}

// --- Facetas: ranking del equipo DENTRO DE SU GRUPO en gf, gc (menos es mejor), pts_fantasy. ---
// El RETIRADO (web_clasificacion.retirado) no entra: los demás se ordenan sin él, y en su propia ficha no hay
// ranking (retirado=true -> el bloque no se pinta).
export type Facetas = { gf: number | null; gc: number | null; ptsFan: number | null; n: number; retirado?: boolean }
export function rankFacetas(todas: any[], codequipo: string): Facetas {
  if (todas.find((r) => String(r.codequipo) === String(codequipo))?.retirado) return { gf: null, gc: null, ptsFan: null, n: 0, retirado: true }
  const rows = todas.filter((r) => !r.retirado)
  const n = rows.length
  const rank = (key: string, desc: boolean) => {
    const me = rows.find((r) => String(r.codequipo) === String(codequipo))
    if (!me || me[key] == null) return null
    const mv = me[key] as number
    return 1 + rows.filter((r) => r[key] != null && (desc ? r[key] > mv : r[key] < mv)).length
  }
  return { gf: rank('gf', true), gc: rank('gc', false), ptsFan: rank('pts_fantasy', true), n }
}
export async function getFacetasGrupo(codgrupo: string | null, codequipo: string): Promise<Facetas> {
  if (!codgrupo) return { gf: null, gc: null, ptsFan: null, n: 0 }
  const cols = 'codequipo, gf, gc, pts_fantasy, retirado'   // select de datos que define la caché (la de 'jornada' es auxiliar)
  return cacheEquipo(async () => {
    const { data: jr } = await supabase.from('web_clasificacion').select('jornada')
      .eq('codgrupo', String(codgrupo)).order('jornada', { ascending: false }).limit(1)
    const jornada = (jr && jr[0]?.jornada) ?? null
    if (jornada == null) return { gf: null, gc: null, ptsFan: null, n: 0 }
    const { data } = await supabase.from('web_clasificacion').select(cols)
      .eq('codgrupo', String(codgrupo)).eq('jornada', jornada)
    return rankFacetas((data || []) as any[], codequipo)
  }, ['getFacetasGrupo', V_PUNTOS, 'v1', hashCols(cols), String(codgrupo), codequipo], codequipo, { codgrupo })
}

// --- Plantilla de la temporada seleccionada (aficionados): por líneas + top por fantasy ---
export type PlantillaEqRow = {
  codjugador: string; nombre: string; pos: string | null; linea: 'POR' | 'DEF' | 'MED' | 'DEL' | 'OTR'
  portero: boolean; pj: number; goles: number; minutos: number; porteriasCero: number
  ta: number; td: number; tr: number; pts: number | null; elo: number | null
  badgeEdad: BadgeEdad   // categoría de edad POR TEMPORADA (juvenil/sub23/null); solo equipos adultos
}
const LINEA_DE: Record<string, 'POR' | 'DEF' | 'MED' | 'DEL'> = { POR: 'POR', DEF: 'DEF', MED: 'MED', DEL: 'DEL' }
export async function getPlantillaEquipoV2(codequipo: string, codtemp: string | null, rama?: string | null): Promise<PlantillaEqRow[]> {
  if (!codtemp) return []
  const baseCols = 'codjugador, nombre, posicion_pastilla, pj, goles, minutos, ta, td, tr, pts_fantasy, porterias_cero'
  return cacheEquipo(async () => {
    // La plantilla REAL (adultos + menores) vive en las tablas de plantilla por rama, no en
    // web_jugador_carrera (que solo tiene adultos, por eso los menores no aparecían). Ambas tablas
    // replican el mismo esquema —pts_fantasy, goles_encajados, porterías a cero—; ninguna trae ELO.
    // Los menores no tienen ficha -> el render los lista con nombre y datos pero sin enlace (fichasExistentes).
    const tabla = rama === 'juvenil' ? 'web_equipo_plantilla_juvenil' : 'web_equipo_plantilla_aficionado'
    // ENGANCHE PIPELINE: si la fila trae `badge_edad` (badge derivado ya calculado por el pipeline —cubre a los
    // MENORES sin exponer su fecha—), se usa. Mientras la columna no exista, esta query falla con 42703
    // (undefined_column) y se reintenta sin ella. Así, el día que el pipeline la publique, el badge de los
    // menores aparece solo, sin tocar nada aquí. Nunca guardamos el año de un menor, solo el badge.
    const filtro = (q: any) => q.eq('codequipo', String(codequipo)).eq('codtemporada', String(codtemp))
    let rows: any[]
    const q1 = await filtro(supabase.from(tabla).select(`${baseCols}, badge_edad`))
    if (q1.error && q1.error.code === '42703') {
      const q2 = await filtro(supabase.from(tabla).select(baseCols))
      if (q2.error) throw q2.error
      rows = (q2.data as any[]) || []
    } else if (q1.error) {
      throw q1.error
    } else {
      rows = (q1.data as any[]) || []
    }
    // Badge de edad por AÑO DE NACIMIENTO relativo a la temporada — SOLO equipos ADULTOS (en juvenil todos lo
    // son -> el badge no distingue nada y solo añade ruido). Para los adultos con ficha, el año sale de
    // web_jugador; los que no estén (menores sin ficha, o adultos sin año en la fuente) se quedan sin badge
    // web-side hasta que llegue `badge_edad` del pipeline. Ausencia de ficha NO se interpreta como "menor".
    const esAdulto = rama !== 'juvenil'
    const anioIni = anioInicioTemporada(codtemp)
    const anioMap = new Map<string, number>()
    if (esAdulto && anioIni != null && rows.length) {
      const { data: wj } = await supabase.from('web_jugador').select('codjugador, anio_nacimiento')
        .in('codjugador', rows.map((r) => String(r.codjugador)))
      for (const j of (wj || []) as any[]) if (j.anio_nacimiento != null) anioMap.set(String(j.codjugador), Number(j.anio_nacimiento))
    }
    return rows.map((r) => {
      const pos = r.posicion_pastilla ?? null
      // Preferimos el badge del pipeline (autoritativo, cubre menores); si la fila no lo trae (undefined) o es
      // null, caemos al cálculo web-side por año de nacimiento. Mismo corte -> los adultos no cambian al llegar.
      const badge: BadgeEdad = !esAdulto ? null
        : ((r.badge_edad as BadgeEdad | undefined) ?? badgeEdad(anioMap.get(String(r.codjugador)) ?? null, anioIni))
      return {
        codjugador: String(r.codjugador), nombre: r.nombre ?? '', pos,
        linea: (pos && LINEA_DE[pos]) || 'OTR', portero: pos === 'POR',
        pj: r.pj ?? 0, goles: r.goles ?? 0, minutos: r.minutos ?? 0, porteriasCero: r.porterias_cero ?? 0,
        ta: r.ta ?? 0, td: r.td ?? 0, tr: r.tr ?? 0, pts: r.pts_fantasy ?? null, elo: null,
        badgeEdad: badge,
      } as PlantillaEqRow
    })
  }, ['getPlantillaEquipoV2', V_PUNTOS, 'v1', hashCols(`${baseCols}, badge_edad`), codequipo, String(codtemp), rama ?? 'afic'], codequipo, { codtemporada: codtemp })   // clave derivada del select primario (baseCols + badge_edad); 'v1' = versión de lógica. rama diferencia las dos tablas.
}

// --- Movimientos (altas/bajas/promociones) e hitos del club ---
export async function getMovimientosEquipo(cod: string) {
  const cols = 'codtemporada, fecha, clase, direccion, codjugador, nombre, equipo_rel_nombre, equipo_rel_escudo'
  return cacheEquipo(async () => {
    const { data } = await supabase.from('web_equipo_movimientos').select(cols).eq('codequipo', String(cod))
    return ((data || []) as any[]).sort((a, b) => String(b.fecha || b.codtemporada || '').localeCompare(String(a.fecha || a.codtemporada || '')))
  }, ['getMovimientosEquipo', 'v1', hashCols(cols), cod], cod)
}
// Hitos del MÁS RECIENTE al más antiguo. Clave = la fecha (DD/MM/YYYY): partidos_acumulados, mayor_goleada y
// mejor_racha la traen siempre (medido: 100 % de cada tipo). mejor_temporada no trae fecha (0 %) y va al FINAL
// DE SU TEMPORADA: el 30/06 del año en que acaba, que es posterior a cualquier fecha de esa temporada (medido:
// ninguna fecha cae fuera de su julio–junio). Empate -> orden fijo por tipo, con mejor_temporada primero para
// que el cierre de temporada siga encabezando la suya. Sin fecha ni temporada -> al final.
const ORDEN_TIPO_HITO = ['mejor_temporada', 'mejor_racha', 'mayor_goleada', 'partidos_acumulados']
function claveHito(h: { fecha?: string | null; codtemporada?: string | number | null }): string {
  const k = claveFechaDesc(null, h.fecha)
  if (k) return k
  const ini = anioInicioTemporada(h.codtemporada)   // codtemporada llega como TEXTO en web_equipo_hitos
  return h.codtemporada != null && ini != null ? `${ini + 1}-06-30` : ''
}
export function ordenarHitos<T extends { tipo_hito: string; fecha?: string | null; codtemporada?: string | number | null }>(hitos: T[]): T[] {
  const tipo = (t: string) => { const i = ORDEN_TIPO_HITO.indexOf(t); return i < 0 ? ORDEN_TIPO_HITO.length : i }
  return [...hitos].sort((a, b) => claveHito(b).localeCompare(claveHito(a)) || tipo(a.tipo_hito) - tipo(b.tipo_hito))
}
// Contexto del hito = competición del equipo esa temporada (web_equipo_hitos no trae categoría propia).
// mejor_temporada NO lo lleva: su detalle ya trae la categoría ("10º · Nacional Juvenil"; medido 2.052 de 2.052)
// y saldría repetida.
export function contextoHito<T extends { codtemporada?: unknown; nombre_comp?: string | null }>(
  h: { tipo_hito: string; codtemporada?: unknown }, temporadas: T[],
): string | null {
  if (h.tipo_hito === 'mejor_temporada') return null
  return temporadas.find((t) => t.codtemporada === h.codtemporada)?.nombre_comp ?? null
}
export async function getHitosEquipo(cod: string) {
  const cols = 'tipo_hito, fecha, codtemporada, detalle, valor, rival_cod, rival_nombre, rival_escudo, resultado'
  return cacheEquipo(async () => {
    const { data } = await supabase.from('web_equipo_hitos').select(cols).eq('codequipo', String(cod))
    return ordenarHitos((data || []) as any[])
  }, ['getHitosEquipo', 'v2-orden', hashCols(cols), cod], cod)   // clave derivada del select; 'v2-orden' = versión de lógica (ordena por fecha).
}

// Media de fantasy y ELO de cierre POR temporada (para las tarjetas de Temporadas). Una query: todas las
// filas de clasificación del equipo; en JS se toma la de mayor jornada de cada temporada.
export async function getMediasPorTemporada(codequipo: string): Promise<Record<string, { media: number | null; elo: number | null }>> {
  const cols = 'codtemporada, jornada, pts_fantasy, pj, elo'
  return cacheEquipo(async () => {
    // SOLO LIGA: esta query no fija codgrupo (barre todas las temporadas del equipo), así que hay que excluir
    // las filas de clasificación de COPA (fase de grupos) que el pipeline añade a web_clasificacion -> se
    // colarían por temporada y la "última jornada gana" podría coger una fila de copa. codgrupo_familia IS NULL
    // = liga (mismo patrón que en web_resultados). Las métricas de copa se calculan aparte (getCopasConMetricas).
    // sel() propaga el error en vez de congelar {} 30 días: fue la regresión que borró la MEDIA F. de las
    // tarjetas de liga (añadir el filtro is('codgrupo_familia', null) por una columna nueva hacía fallar la
    // query -> {} cacheado). Helper "vacío en silencio" (lanza ante error; el vacío legítimo sigue devolviendo []).
    const data = await sel<any[]>(supabase.from('web_clasificacion').select(cols)
      .eq('codequipo', String(codequipo)).is('codgrupo_familia', null).order('jornada', { ascending: true }))
    const last = new Map<string, any>()
    for (const r of ((data || []) as any[])) last.set(String(r.codtemporada), r)  // la última jornada gana
    const out: Record<string, { media: number | null; elo: number | null }> = {}
    for (const [t, r] of Array.from(last.entries())) {
      out[t] = { media: r.pts_fantasy != null && r.pj ? r.pts_fantasy / r.pj : null, elo: r.elo ?? null }
    }
    return out
    // clave derivada del select (hashCols(cols)); 'v1' = versión de lógica (bump manual si cambia la fórmula).
  }, ['getMediasPorTemporada', V_PUNTOS, 'v1', hashCols(cols), codequipo], codequipo)
}

// --- Copa: tira de rondas (opción A). No hay pts_fantasy por jornada en copa, así que NO se pintan
// barras: solo el/los partido(s) de la ronda, con el patrón de "Últimos partidos". web_equipo.copas
// registra la ronda alcanzada por competición; se sacan sus partidos de web_resultados por su codgrupo. ---
export type RondaDatum = {
  marcador: string; signo: 'G' | 'E' | 'P'
  propioNombre: string | null; propioEscudo: string | null; propioCod: string | null   // equipo de la ficha (look híbrido)
  rivalNombre: string | null; rivalEscudo: string | null; rivalCod: string | null
  esLocal: boolean; fecha: string | null; ronda: string
  eloDelta: number | null   // ΔELO del equipo tras el partido (post − pre; null si no hay dato)
  provisional?: boolean     // acta abierta: marcador con marca de provisional (sin ΔELO: elo_post llega NULL)
  goles: number             // goles a favor (del marcador) — mismo criterio que "Últimos partidos" de liga
  p0: boolean               // portería a cero (goles en contra == 0)
  ta: number; td: number; tr: number   // tarjetas agregadas del equipo en esa acta
  href: string | null   // -> ficha del partido (como cualquier otra fila de partido); null si falta codacta
}
// fechaOrden = fecha_fin (último partido del equipo en esa copa). Hoy el JSONB de copas NO la trae -> null
// -> el comparador cae a la fase. Se lee ya para que se encienda sola cuando el pipeline la publique.
export type CopaComp = { label: string; titulo: string; competicion: string; rondas: RondaDatum[]; fechaOrden: string | null }
// Etiqueta corta del chip a partir de campos SEPARADOS (regla general, no recorte de string): tipo de
// competición abreviado + ronda alcanzada. "Final Copa 1ª Autonómica" + "Final" -> "Copa · Final".
function etiquetaCopa(competicion: string, rondaLabel: string | null): string {
  // El nombre corto NO se recorta por el primer espacio (eso daba "PLAY" a partir de "PLAY OFF TERCERA
  // FEDERACIÓN"): se detecta la familia. Playoff -> "Play Off"; copa -> "Copa"; resto -> primera palabra.
  const tipo = /play\s*off/i.test(competicion) ? 'Play Off'
    : /copa/i.test(competicion) ? 'Copa'
    : (competicion.split(/\s+/)[0] || 'Copa')
  return rondaLabel ? `${tipo} · ${rondaLabel}` : tipo
}
// Nombre de ronda POR ÍNDICE de una copa/playoff. web_grupos.rondas = [{idx,label,...}] y en web_resultados
// la `jornada` de copa == ese idx (verificado: J1=semifinales, J2=final). Devuelve Map idx -> label.
async function getRondasGrupo(codgrupo: string): Promise<Map<number, string>> {
  const map = new Map<number, string>()
  const { data, error } = await supabase.from('web_grupos').select('rondas').eq('codgrupo', codgrupo).limit(1).maybeSingle()
  if (error) throw error
  const rondas = (data as { rondas?: unknown } | null)?.rondas
  if (Array.isArray(rondas)) for (const r of rondas as any[]) {
    if (r?.idx != null && r?.label) map.set(Number(r.idx), String(r.label))
  }
  return map
}
export async function getCopasAmbito(codequipo: string, tempSel: string | null, nombre: string): Promise<CopaComp[]> {
  if (!tempSel) return []
  return cacheEquipo(async () => {
    const { data, error } = await supabase.from('web_equipo').select('copas').eq('codequipo', String(codequipo)).limit(1).maybeSingle()
    if (error) throw error   // no cachear [] por un error transitorio (ver checklist: caché envenenada)
    const raw = (data as { copas?: unknown } | null)?.copas
    if (!Array.isArray(raw)) return []
    const out: CopaComp[] = []
    for (const c of (raw as any[]).filter((c) => String(c.codtemporada) === String(tempSel))) {
      // Los resultados de copa viven bajo el codgrupo de FAMILIA (fam-*), no el de la edición suelta que el
      // JSONB trae en `codgrupo`. Se DERIVA con codgrupoFamilia (no basta c.codgrupo_familia: falta en algunas
      // entradas, p.ej. equipos permanentemente solo-copa). Mismo helper que resolveCopaRows.
      const cg = codgrupoFamilia(c) ?? c.codgrupo
      if (!cg) continue
      const res = await getResultadosGrupo(codequipo, nombre, String(cg))
      // Orden CRONOLÓGICO INVERSO (reciente arriba), con claveFecha (fecha_iso si viene, si no la de mostrar):
      // era un parser DD/MM/AAAA escrito a mano, duplicado del helper.
      const jugados = res.filter((r) => r.goles_local != null && r.goles_visitante != null)
        .sort((a, b) => claveFecha(b.fecha_iso, b.fecha).localeCompare(claveFecha(a.fecha_iso, a.fecha))
          || ((b.jornada ?? 0) - (a.jornada ?? 0)))
      // Ronda POR PARTIDO (no la máxima alcanzada) + tarjetas agregadas del equipo por acta, igual que la liga.
      const rondaPorIdx = await getRondasGrupo(String(cg))
      const evMap = await getEventosEquipo(codequipo, jugados.map((r) => r.codacta).filter(Boolean) as string[])
      const rondas: RondaDatum[] = jugados.map((r) => {
        const local = filaEsLocal(r, nombre, codequipo)
        const gf = (local ? r.goles_local : r.goles_visitante) as number
        const gc = (local ? r.goles_visitante : r.goles_local) as number
        const pre = local ? r.elo_pre_local : r.elo_pre_visitante
        const post = local ? r.elo_post_local : r.elo_post_visitante
        const ev = r.codacta ? evMap.get(String(r.codacta)) : undefined
        return {
          marcador: `${r.goles_local}-${r.goles_visitante}`, signo: gf > gc ? 'G' : gf < gc ? 'P' : 'E',
          propioNombre: nombre, propioEscudo: (local ? r.escudo_local : r.escudo_visitante) ?? null,
          propioCod: codequipo != null ? String(codequipo) : null,
          rivalNombre: (local ? r.nombre_visitante : r.nombre_local) as string,
          rivalEscudo: (local ? r.escudo_visitante : r.escudo_local) ?? null,
          rivalCod: (local ? r.codequipo_visitante : r.codequipo_local) ?? null,
          esLocal: local, fecha: r.fecha, ronda: rondaPorIdx.get(r.jornada) || c.ronda_label || 'Ronda',
          eloDelta: (pre != null && post != null) ? Math.round(post - pre) : null,
          provisional: esProvisional(r),
          goles: gf, p0: gc === 0, ta: ev?.ta ?? 0, td: ev?.td ?? 0, tr: ev?.tr ?? 0,
          href: r.codacta ? `/madrid/partido/${partidoSlug(r.codacta, r.nombre_local, r.nombre_visitante)}` : null,
        }
      })
      if (rondas.length) out.push({ label: etiquetaCopa(c.competicion, c.ronda_label), titulo: c.competicion, competicion: c.competicion, rondas, fechaOrden: (c.fecha_fin as string | null) || null })
    }
    return out
    // Historial de bumps: v2 playoff, v3 fecha_inicio en la salida, v8 el campo pasa a `fechaOrden` y se
    // alimenta de fecha_fin. Clave MANUAL (no hay hashCols aquí): sin bumpear, el ámbito seguiría
    // sirviendo objetos con la forma vieja y las pastillas se ordenarían como antes.
  }, ['getCopasAmbito', V_PUNTOS, 'v8-fechaorden', codequipo, String(tempSel)], codequipo, { codtemporada: tempSel })
}

// Eventos de EQUIPO por partido (Últimos partidos): tarjetas agregadas sumando las de sus jugadores en
// cada acta (web_jugador_partidos, único sitio con tarjetas por partido; web_resultados solo trae goles).
// Los goles a favor y la portería a cero NO salen de aquí: se derivan del marcador (autoritativo, incluye
// goles en propia). Devuelve Map codacta -> {ta,td,tr}. Lote pequeño (las ~3 actas de "Últimos partidos").
export async function getEventosEquipo(
  codequipo: string | number | null | undefined,
  codactas: string[],
): Promise<Map<string, { ta: number; td: number; tr: number }>> {
  const out = new Map<string, { ta: number; td: number; tr: number }>()
  if (codequipo == null || codactas.length === 0) return out
  const { data, error } = await supabase
    .from('web_jugador_partidos')
    .select('codacta, amarillas, dobles_amarilla, rojas')
    .eq('codequipo', String(codequipo))
    .in('codacta', codactas)
  if (error) throw error   // no enmascarar un fallo transitorio como "sin tarjetas"
  for (const r of (data || []) as { codacta: string; amarillas: number | null; dobles_amarilla: number | null; rojas: number | null }[]) {
    const k = String(r.codacta)
    const cur = out.get(k) || { ta: 0, td: 0, tr: 0 }
    cur.ta += r.amarillas || 0
    cur.td += r.dobles_amarilla || 0
    cur.tr += r.rojas || 0
    out.set(k, cur)
  }
  return out
}

export { getResultadosGrupo }

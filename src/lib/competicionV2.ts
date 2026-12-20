// Capa de datos de la FICHA DE COMPETICIÓN v2 (rutas paralelas con sufijo /v2). No toca las rutas
// actuales ni sus componentes. Reutiliza el sistema de color de equipo v2 y las tablas del pipeline.

import { supabase } from '@/lib/supabase'
import { cacheComp, hashCols, V_PUNTOS } from '@/lib/cacheComp'
import { ordenMvpGlobal } from '@/lib/mvpGlobal'
import { COLS_CLASIFICACION, COLS_TOP_JUGADORES, COLS_TOP_JUGADORES_BASE, COLS_EQUIPOS_FORMA, COLS_XI_OPTIMO, COLS_XI_OPTIMO_PTS, COLS_XI_OPTIMO_BASE } from '@/lib/columns'
import { CORTES_FIJOS } from '@/lib/escala'
import { type Ronda } from '@/lib/competiciones'
import { ordenarPorFechaHora } from '@/lib/fechaOrden'
import { todasLasFilas } from '@/lib/paginar'
import type { Incidencia } from '@/lib/rotulos'

// Color de la MEDIA de puntos fantasy de un jugador (por partido), con los cortes fijos de la escala
// (mediaPartido) — misma semántica que la ficha de jugador. Sin ámbar como escalón.
const PAL_JUG = ['#f87171', '#94a3b8', '#22a050', '#2ee56b', '#8cf0a2']
function escFijo(v: number, c: readonly number[]) {
  if (v < c[0]) return 0
  for (let i = c.length - 1; i >= 0; i--) if (v > c[i]) return i + 1
  return 1
}
export const colorMediaJug = (v: number | null | undefined) => (v == null ? '' : PAL_JUG[escFijo(v, CORTES_FIJOS.mediaPartido)])

// Conversión cod<->slug de temporada: fuente única en @/lib/temporadaSlug (relación lineal, sin lista que
// mantener). Se re-exporta para que los componentes de competición la importen desde aquí como antes.
export { codToSlug, slugToCod, universoTemporadas } from '@/lib/temporadaSlug'
export const CATEGORIA_MAP: Record<string, string> = { aficionados: 'AFICIONADO', juveniles: 'JUVENIL' }

// Temporadas (cod) en las que existe esta competición (por slug_comp + categoría), de más nueva a más vieja.
// Data-driven -> alimenta el universo del selector global (techo) y su griseado (link solo donde hay dato);
// una temporada nueva aparece sola. La consulta es barata (una columna) y la página va cacheada por ISR.
export async function getTemporadasCompV2(categoria: string, slugComp: string): Promise<number[]> {
  let q = supabase.from('web_grupos').select('codtemporada').eq('slug_comp', slugComp)
  const cat = CATEGORIA_MAP[categoria]
  if (cat) q = q.eq('categoria', cat)
  const { data } = await q
  return Array.from(new Set((data || []).map((r: any) => r.codtemporada as number))).sort((a, b) => b - a)
}

// --- Resolución del grupo (misma lógica que la ruta actual: prefiere la fila de FAMILIA fam-*) ---
export async function getGrupoV2(categoria: string, slugComp: string, slugGrupo: string, codtemporada: number) {
  let query = supabase.from('web_grupos').select('*')
    .eq('slug_comp', slugComp).eq('slug_grupo', slugGrupo).eq('codtemporada', codtemporada)
  const cat = CATEGORIA_MAP[categoria]
  if (cat) query = query.eq('categoria', cat)
  const { data } = await query
  if (!data || !data.length) return null
  return (data as any[]).find((g) => String(g.codgrupo).startsWith('fam-')) ?? data[0]
}

// Mismo grupo en otras temporadas (por slug). Devuelve, por codtemporada, el segmento [jornada] destino.
export async function getVariantesV2(categoria: string, slugComp: string, slugGrupo: string) {
  let query = supabase.from('web_grupos')
    .select('codgrupo, codtemporada, slug_comp, slug_grupo, jornada_actual, rondas')
    .eq('slug_comp', slugComp).eq('slug_grupo', slugGrupo)
  const cat = CATEGORIA_MAP[categoria]
  if (cat) query = query.eq('categoria', cat)
  const { data } = await query
  const map: Record<number, { slug_comp: string; slug_grupo: string; seg: string }> = {}
  for (const g of (data || []) as any[]) {
    const esFamilia = String(g.codgrupo).startsWith('fam-')
    if (map[g.codtemporada] && !esFamilia) continue
    const rondas: Ronda[] = Array.isArray(g.rondas) ? g.rondas : []
    const dflt = rondas.find((r) => r.idx === g.jornada_actual) || rondas[rondas.length - 1]
    map[g.codtemporada] = { slug_comp: g.slug_comp, slug_grupo: g.slug_grupo, seg: dflt ? dflt.slug : `jornada-${g.jornada_actual}` }
  }
  return map
}

// Grupos hermanos de la misma competición (solo liga), ordenados por número de grupo.
export async function getGruposHermanos(nombreComp: string, codtemporada: number) {
  const { data } = await supabase.from('web_grupos')
    .select('slug_grupo, nombre_grupo, slug_comp, codgrupo')
    .eq('nombre_comp', nombreComp).eq('codtemporada', codtemporada)
  return (data || []).sort((a, b) =>
    (parseInt(a.nombre_grupo?.replace(/\D/g, '') || '0') || 0) - (parseInt(b.nombre_grupo?.replace(/\D/g, '') || '0') || 0))
}

// --- Clasificación de una jornada (web_clasificacion, ordenada por posición) ---
export type ClasifCompRow = {
  pos: number; codequipo: string; nombre_equipo: string; escudo: string | null
  pj: number; pg: number; pe: number; pp: number; gf: number; gc: number; dg: number; pts: number
  mov: string | null; elo: number | null; pts_fantasy: number | null
  forma: string | null; racha: string | null; zona: string | null; p0: number | null
  retirado?: boolean | null   // equipo retirado: última fila, sin puesto (se pinta RETIRADO)
}
export async function getClasifV2(codgrupo: string, codtemporada: number, jornada: number): Promise<ClasifCompRow[]> {
  return cacheComp(async () => {
    // La clasificación es ACUMULADA ("tras la jornada N"): si la jornada elegida no tiene snapshot (una jornada
    // futura/sin jugar), REBOBINA al último snapshot <= N en vez de salir vacía. Antes filtraba .eq('jornada')
    // exacto -> al elegir una jornada sin jugar (o la por-defecto mal puesta en jornada_actual=34), la tabla Y
    // las cifras (que derivan de aquí) se quedaban en blanco pese al rótulo "tras la jornada N". fetchSnapshot ya
    // hace exacto -> más cercano; una jornada JUGADA sigue dando su snapshot exacto (sin cambio).
    // OJO: COLS_CLASIFICACION NO trae `jornada`, y el 3er nivel de fetchSnapshot (rebobinar) la lee para elegir
    // la más cercana. Sin ella, Number(undefined)=NaN -> devolvía [] en toda jornada sin snapshot exacto (J
    // futura o la por-defecto=34), vaciando la tabla Y las cifras Competición/Goles que derivan de aquí (mientras
    // Disciplina/Resultados, con otras fuentes, sí traían dato). Por eso se añade `jornada` al select.
    const rows = await fetchSnapshot((q: any) => q.from('web_clasificacion').select(COLS_CLASIFICACION + ', jornada')
      .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada), jornada, 'pos')
    return rows as unknown as ClasifCompRow[]
  }, ['getClasifV2', V_PUNTOS, 'v2-vecina', hashCols(COLS_CLASIFICACION + ', jornada'), codgrupo, codtemporada, jornada], [codgrupo], codtemporada)
}

// Clasificación de PRETEMPORADA (liga sin partidos jugados: web_clasificacion está vacía). Se compone con los
// equipos del grupo (de los emparejamientos) ORDENADOS POR SU ELO —el último conocido en la BD; equipo nuevo sin
// histórico -> 1000 (arranque estándar)— y el resto de columnas a cero. Sin avisos: con todo a cero se entiende
// que no ha empezado (como hace la propia RFFM).
export async function getClasifPretemporada(codgrupo: string, codtemporada: number): Promise<ClasifCompRow[]> {
  return cacheComp(async () => {
    const { data: res } = await supabase.from('web_resultados')
      .select('codequipo_local, nombre_local, escudo_local, codequipo_visitante, nombre_visitante, escudo_visitante')
      .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada)
    const teams = new Map<string, { nombre: string; escudo: string | null }>()
    for (const r of (res || []) as Array<Record<string, string | null>>) {
      if (r.codequipo_local) teams.set(String(r.codequipo_local), { nombre: r.nombre_local || '', escudo: r.escudo_local ?? null })
      if (r.codequipo_visitante) teams.set(String(r.codequipo_visitante), { nombre: r.nombre_visitante || '', escudo: r.escudo_visitante ?? null })
    }
    if (teams.size === 0) return []
    const codeqs = Array.from(teams.keys())
    // Último ELO por equipo: su fila de clasificación (cualquier temporada) más nueva, UNA consulta limit(1) por
    // equipo (~16-20, en paralelo, por el índice web_clasificacion(codequipo)). Antes era una sola .in(...) con
    // .limit(1000) sobre el historial de todos: un equipo cuyo último ELO quedara más allá de la fila 1.000 salía
    // con 1000 en silencio. web_equipo.elo_actual NO vale de atajo: difiere en 12 de 2.054 equipos (medido).
    const ultimos = await Promise.all(codeqs.map((cod) => supabase.from('web_clasificacion')
      .select('codequipo, elo').eq('codequipo', cod).not('elo', 'is', null)
      .order('codtemporada', { ascending: false }).order('jornada', { ascending: false }).limit(1)))
    const eloUlt = new Map<string, number>()
    for (const { data: cl, error: elErr } of ultimos) {
      // NO tragarse un error como "sin ELO" (todos a 1000 sería una tabla engañosa): que se propague y reintente.
      if (elErr) throw elErr
      const r = (cl || [])[0] as { codequipo: string; elo: number } | undefined
      if (r) eloUlt.set(String(r.codequipo), Number(r.elo))
    }
    const rows: ClasifCompRow[] = codeqs.map((cod) => {
      const info = teams.get(cod) as { nombre: string; escudo: string | null }
      return {
        pos: 0, codequipo: cod, nombre_equipo: info.nombre, escudo: info.escudo,
        pj: 0, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, dg: 0, pts: 0,
        mov: null, elo: eloUlt.get(cod) ?? 1000, pts_fantasy: 0, forma: null, racha: null, zona: null, p0: 0,
      }
    })
    rows.sort((a, b) => (b.elo as number) - (a.elo as number))
    rows.forEach((r, i) => { r.pos = i + 1 })
    return rows
  }, ['getClasifPretemporada', 'v3-limit1', codgrupo, codtemporada], [codgrupo], codtemporada)
}

// KPIs de la cabecera a partir de la clasificación de la jornada: nº equipos, partidos disputados,
// goles totales, goles/PJ y ELO medio. (Partidos = suma de PJ / 2; goles = suma de GF.)
export type KpisComp = { equipos: number; partidos: number; goles: number; golesPj: number | null; eloMedio: number | null }
export function kpisDeClasif(rows: ClasifCompRow[]): KpisComp {
  const equipos = rows.length
  const sumPj = rows.reduce((s, r) => s + (r.pj || 0), 0)
  const partidos = Math.round(sumPj / 2)
  const goles = rows.reduce((s, r) => s + (r.gf || 0), 0)
  const elos = rows.map((r) => r.elo).filter((e): e is number => e != null)
  return {
    equipos,
    partidos,
    goles,
    golesPj: partidos ? goles / partidos : null,
    eloMedio: elos.length ? Math.round(elos.reduce((s, e) => s + e, 0) / elos.length) : null,
  }
}

// web_clasificacion.zona trae valores GRANULARES: ascenso_directo, playoff_ascenso, ascenso_arrastre,
// descenso_directo, descenso_coeficiente, descenso_arrastre, filial_bloqueado, "" (media tabla). Se
// agrupan en familias para el color/etiqueta. Playoff = ÁMBAR (regla del sitio, no azul de la maqueta).
export type ZonaFam = 'ascenso' | 'playoff' | 'descenso' | 'filial'
export function zonaFamilia(zona: string | null): ZonaFam | null {
  if (!zona) return null
  if (zona === 'ascenso_directo') return 'ascenso'
  if (zona.startsWith('playoff') || zona === 'ascenso_arrastre') return 'playoff'
  if (zona.startsWith('filial')) return 'filial'
  if (zona.startsWith('descenso')) return 'descenso'
  return null
}
export const ZONA_FAM_COL: Record<ZonaFam, string> = {
  ascenso: 'var(--e3)', playoff: 'var(--amber)', descenso: 'var(--e0)', filial: 'var(--zona-po)',
}
export const ZONA_FAM_LABEL: Record<ZonaFam, string> = {
  ascenso: 'ASCENSO', playoff: 'PLAYOFF', descenso: 'DESCENSO', filial: 'FILIAL',
}
export const zonaColor = (zona: string | null): string => {
  const f = zonaFamilia(zona)
  return f ? ZONA_FAM_COL[f] : 'transparent'
}
// Chips de racha G/E/P (mismo criterio que jugador/equipo).
export const RACHA_COL: Record<string, string> = { G: 'var(--e3)', E: 'var(--ink-3)', P: 'var(--e0)' }
// web_clasificacion.forma viene como 5 emojis: 🟢 victoria, 🟡 empate, 🔴 derrota. Color por resultado
// (empate en gris; ámbar reservado). Se recorre con [...forma] para separar por code point (los emojis
// ocupan más de un char y split('') los rompería).
export const FORMA_COL: Record<string, string> = { '🟢': 'var(--e3)', '🟡': 'var(--ink-3)', '🔴': 'var(--e0)' }

// --- Time-machine (foto por jornada -> foto-final -> jornada más cercana), como la ruta actual. ---
// `orden` va APARTE de `build` para que la búsqueda de la jornada vecina pueda ordenar por jornada (un .order()
// dentro de build quedaría delante y mandaría él).
async function fetchSnapshot(build: (q: any) => any, jornada: number, orden?: string) {
  const ordenar = (q: any) => (orden ? q.order(orden) : q)
  const exact = await ordenar(build(supabase).eq('jornada', jornada))
  if (exact.data && exact.data.length > 0) return exact.data
  const foto = await ordenar(build(supabase).is('jornada', null))
  if (foto.data && foto.data.length > 0) return foto.data
  // La jornada con datos MÁS CERCANA (a igual distancia, la anterior), con dos lecturas de UNA fila. Antes se
  // bajaban TODAS las jornadas del grupo para elegirla: con la temporada avanzada pasaba de 1.000 y PostgREST lo
  // cortaba en silencio.
  const [abajo, arriba] = await Promise.all([
    build(supabase).select('jornada').lt('jornada', jornada).order('jornada', { ascending: false }).limit(1),
    build(supabase).select('jornada').gt('jornada', jornada).order('jornada', { ascending: true }).limit(1),
  ])
  if (abajo.error) throw abajo.error
  if (arriba.error) throw arriba.error
  const ja = abajo.data?.[0]?.jornada as number | undefined, jb = arriba.data?.[0]?.jornada as number | undefined
  if (ja == null && jb == null) return []
  const objetivo = ja == null ? jb : jb == null ? ja : (jornada - ja <= jb - jornada ? ja : jb)
  const r = await ordenar(build(supabase).eq('jornada', objetivo))
  if (r.error) throw r.error
  return r.data || []
}

// Destacados de UNA jornada (web_top_jugadores por tipo): mvp_jornada, goleadores_jornada, xi_jornada…
export async function getDestacadosV2(codgrupo: string, codtemporada: number, jornada: number, tipo: string) {
  return cacheComp(async () => {
    const { data } = await supabase.from('web_top_jugadores').select(await colsTop())
      .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada).eq('jornada', jornada).eq('tipo', tipo).order('rank')
    return (data || []) as any[]
  }, ['getDestacadosV2', V_PUNTOS, 'v2-xi-unico', hashCols(COLS_TOP_JUGADORES), codgrupo, codtemporada, jornada, tipo], [codgrupo], codtemporada)
}

// Equipos en forma de UNA jornada (web_equipos_forma).
export async function getEquiposFormaV2(codgrupo: string, codtemporada: number, jornada: number) {
  return cacheComp(async () => {
    // Forma = ventana móvil "a fecha de la jornada N" (acumulado): rebobina al snapshot <= N (fetchSnapshot),
    // no exacto (si no, se vacía en una jornada sin jugar). COLS_EQUIPOS_FORMA no trae jornada -> se añade.
    const rows = await fetchSnapshot((q: any) => q.from('web_equipos_forma').select(COLS_EQUIPOS_FORMA + ', jornada')
      .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada), jornada, 'rank')
    return rows as any[]
  }, ['getEquiposFormaV2', V_PUNTOS, 'v2-vecina', hashCols(COLS_EQUIPOS_FORMA + ', jornada'), codgrupo, codtemporada, jornada], [codgrupo], codtemporada)
}

// Rankings de TEMPORADA (acumulado hasta la jornada): goleadores/porteros/fantasy rebobinan (snapshot);
// elo_temp es foto-final (no rebobina), como en la ruta actual.
export async function getTopTemporadaV2(codgrupo: string, codtemporada: number, jornada: number) {
  return cacheComp(async () => {
    const ct = await colsTop()
    const [snap, elo] = await Promise.all([
      fetchSnapshot((q: any) => q.from('web_top_jugadores').select(ct)
        .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada)
        .in('tipo', ['goleadores_temp', 'fantasy_temp', 'porteros_temp']), jornada, 'rank'),
      supabase.from('web_top_jugadores').select(ct)
        .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada).eq('tipo', 'elo_temp').is('jornada', null).order('rank'),
    ])
    const all = [...snap, ...((elo.data || []) as any[])]
    return {
      goleadores: all.filter((j) => j.tipo === 'goleadores_temp'),
      porteros: all.filter((j) => j.tipo === 'porteros_temp'),
      fantasy: all.filter((j) => j.tipo === 'fantasy_temp'),
      elo: all.filter((j) => j.tipo === 'elo_temp'),
    }
  }, ['getTopTemporadaV2', V_PUNTOS, 'v2-vecina', hashCols(COLS_TOP_JUGADORES), codgrupo, codtemporada, jornada], [codgrupo], codtemporada)
}

// Columnas del XI: pts_por_jornada/jornadas_grupo son nuevas del pipeline. Si la tabla aún no las tiene (42703 =
// columna inexistente) se lee el select anterior, y la vista se pinta como antes (con ellas nulas). El sí se
// recuerda en el proceso: una vez creadas no desaparecen.
let xiColsNuevas = false
let xiTopeOk = false
async function colsXi(): Promise<string> {
  if (xiTopeOk) return COLS_XI_OPTIMO
  const t = await supabase.from('web_xi_optimo').select('tope_club').limit(1)
  if (!t.error) { xiTopeOk = true; return COLS_XI_OPTIMO }
  if (t.error.code !== '42703') throw t.error
  if (xiColsNuevas) return COLS_XI_OPTIMO_PTS
  const { error } = await supabase.from('web_xi_optimo').select('pts_por_jornada, jornadas_grupo').limit(1)
  if (error?.code === '42703') return COLS_XI_OPTIMO_BASE
  if (error) throw error
  xiColsNuevas = true
  return COLS_XI_OPTIMO_PTS
}
// Lo mismo para web_top_jugadores y su tope_club: sin la columna (42703) se lee el select anterior y no hay tope.
let topTopeOk = false
async function colsTop(): Promise<string> {
  if (topTopeOk) return COLS_TOP_JUGADORES
  const { error } = await supabase.from('web_top_jugadores').select('tope_club').limit(1)
  if (error?.code === '42703') return COLS_TOP_JUGADORES_BASE
  if (error) throw error
  topTopeOk = true
  return COLS_TOP_JUGADORES
}

// XI Óptimo de temporada (web_xi_optimo tipo temporada, acumulado por jornada).
export async function getXiTemporadaV2(codgrupo: string, codtemporada: number, jornada: number) {
  return cacheComp(async () => {
    const cols = await colsXi()
    return fetchSnapshot((q: any) => q.from('web_xi_optimo').select(cols)
      .eq('tipo', 'temporada').eq('codgrupo', codgrupo).eq('codtemporada', codtemporada), jornada, 'pos_orden') as Promise<any[]>
  }, ['getXiTemporadaV2', V_PUNTOS, 'v3-xi-unico', hashCols(COLS_XI_OPTIMO), codgrupo, codtemporada, jornada], [codgrupo], codtemporada)
}

// XI Óptimo de UNA jornada: en copa vive en web_xi_optimo (tipo jornada); en liga, en web_top_jugadores (xi_jornada).
export async function getXiJornadaV2(codgrupo: string, codtemporada: number, jornada: number, isCopa: boolean) {
  return cacheComp(async () => {
    if (isCopa) {
      const { data } = await supabase.from('web_xi_optimo').select(await colsXi())
        .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada).eq('tipo', 'jornada').eq('jornada', jornada).order('pos_orden')
      return (data || []) as any[]
    }
    return getDestacadosV2(codgrupo, codtemporada, jornada, 'xi_jornada')
  }, ['getXiJornadaV2', V_PUNTOS, 'v2-xi-unico', hashCols(COLS_XI_OPTIMO), codgrupo, codtemporada, jornada, String(isCopa)], [codgrupo], codtemporada)
}

// --- Resultados de una jornada (web_resultados). campo ya poblado; fecha/hora pueden venir NULL. ---
export type ResultadoCompRow = {
  id: number   // PK de la fila -> href del botón "Añadir a mi calendario" (/api/ics/<id>)
  codacta: string | null
  nombre_local: string; escudo_local: string | null; goles_local: number | null
  nombre_visitante: string; escudo_visitante: string | null; goles_visitante: number | null
  fecha: string | null; hora: string | null; campo: string | null
  fecha_iso?: string | null   // DATE del pipeline: solo para ordenar (respaldo de `fecha`, ver fechaOrden.ts)
  // Resultado ADMINISTRATIVO: no NULL = no se disputó (valores y lado en rotulos.ts: Incidencia).
  incidencia?: Incidencia | null
  estado_partido?: string | null   // 'suspendido' = no se jugó y sigue pendiente de resolución
  computa?: boolean | null   // false + marcador = PROVISIONAL (acta abierta): marcador con marca, ver esProvisional
  // Copa/playoff: tanda (NULL si no hubo) + resolución posterior; qué se enseña lo decide tandaPenaltis.
  penaltis_local?: number | null; penaltis_visitante?: number | null; motivo_estado?: string | null
  grupo_label: string | null   // copa fase de grupos: "Grupo A"/"Grupo B" (NULL en liga y eliminatorias)
  // Enlace a Maps del campo del PARTIDO (no la instalación habitual del equipo). PENDIENTE de cableado: el
  // pipeline publicará codigo_campo (y quizá campo_lat/campo_lng) en web_resultados -> añadir al select de abajo.
  // Hasta entonces vienen undefined y el campo se muestra como texto plano (sin enlace). Ver CHECKLIST.
  codigo_campo?: string | null; campo_lat?: number | null; campo_lng?: number | null; campo_localidad?: string | null
}
// ¿La competición tiene ALGÚN partido jugado? Discriminante del estado de la cabecera (sin empezar vs en juego/
// finalizada): jornada_actual NO basta -> el pipeline la fija por calendario (db.sql_jornada_actual) y una temporada
// sin empezar trae la jornada MÁS BAJA (normalmente 1) con 0 resultados. Uniforme para liga y copa (por codgrupo).
// La usan la vista por grupo y la global (una por grupo). limit(1), no count (el
// count con anon key falla en silencio, ver checklist).
export async function tienePartidosJugados(codgrupo: string, codtemporada: number): Promise<boolean> {
  return cacheComp(async () => {
    const { data, error } = await supabase.from('web_resultados').select('codacta')
      .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada).not('goles_local', 'is', null).limit(1)
    if (error) throw error   // no cachear false por un error transitorio (ver checklist: caché envenenada)
    return (data?.length ?? 0) > 0
  }, ['tienePartidosJugados', 'v1', codgrupo, codtemporada], [codgrupo], codtemporada)
}

export async function getResultadosV2(codgrupo: string, codtemporada: number, jornada: number): Promise<ResultadoCompRow[]> {
  const cols = 'id, codacta, nombre_local, escudo_local, goles_local, goles_visitante, nombre_visitante, escudo_visitante, ' +
    'fecha, fecha_iso, hora, campo, grupo_label, codigo_campo, campo_lat, campo_lng, incidencia, estado_partido, computa, ' +
    'penaltis_local, penaltis_visitante, motivo_estado'
  return cacheComp(async () => {
    // El .order de la BD se queda como orden de partida (desempate estable a igual fecha y hora). Ordenar `fecha`
    // en SQL es TEXTO DD/MM/AAAA ("01/11" antes que "31/10"): el orden cronológico real lo pone ordenarPorFechaHora,
    // sin separar jugados de pendientes; sin hora, al final de su día.
    const { data, error } = await supabase.from('web_resultados').select(cols)
      .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada).eq('jornada', jornada).order('fecha').order('hora')
    if (error) throw error   // no cachear [] por un error transitorio (ver checklist: caché envenenada)
    return ordenarPorFechaHora((data || []) as unknown as ResultadoCompRow[])
    // clave derivada del select (hashCols(cols) auto-invalida al cambiar columnas; antes 'v4-id' a mano); 'v1' = versión de lógica.
  }, ['getResultadosV2', 'v2-cronologico', hashCols(cols), codgrupo, codtemporada, jornada], [codgrupo], codtemporada)
}

// Clasificación de FASE DE GRUPOS de copa: TODOS los snapshots (matchdays 1..3) de los DOS grupos, de una vez.
// Se filtra por codgrupo_familia (la clave del grupo suelto es el código federativo, distinto por grupo) y por
// la ronda de grupos. El componente cliente elige el matchday (máquina del tiempo) y separa por grupo_label.
export type ClasifCopaRow = ClasifCompRow & { jornada: number; grupo_label: string }
export async function getClasifCopaV2(codgrupoFamilia: string, codtemporada: number, rondaSlug: string): Promise<ClasifCopaRow[]> {
  return cacheComp(async () => {
    const { data, error } = await supabase.from('web_clasificacion').select(`${COLS_CLASIFICACION}, jornada, grupo_label`)
      .eq('codgrupo_familia', codgrupoFamilia).eq('codtemporada', codtemporada).eq('ronda_slug', rondaSlug)
      .order('jornada', { ascending: true }).order('grupo_label', { ascending: true }).order('pos', { ascending: true })
    if (error) throw error   // filtra/selecciona columnas NUEVAS -> no cachear [] si la query falla (ver checklist)
    return (data || []) as unknown as ClasifCopaRow[]
  }, ['getClasifCopaV2', V_PUNTOS, 'v1', hashCols(`${COLS_CLASIFICACION}, jornada, grupo_label`), codgrupoFamilia, codtemporada, rondaSlug], [codgrupoFamilia], codtemporada)
}

// nombre_equipo -> codequipo (para enlazar equipos en Resultados; web_resultados no trae codequipo).
// NO se envuelve en cacheComp: devuelve un Map y unstable_cache serializa el resultado (el Map se
// perdería a {}). Se lee siempre junto a getResultadosV2 (ya etiquetada), así que la ruta queda cubierta.
export async function getEquiposMapV2(codgrupo: string, codtemporada: number): Promise<Map<string, string>> {
  // Copa: las filas de clasificación llevan el código FEDERATIVO por grupo (no el fam-*), así que para el grupo
  // de familia se filtra por codgrupo_familia; en liga, por codgrupo. Así los equipos de resultados/goleadores
  // de copa también enlazan.
  const esFam = codgrupo.startsWith('fam-')
  let q = supabase.from('web_clasificacion').select('codequipo, nombre_equipo').eq('codtemporada', codtemporada).eq('jornada', 1)
  q = esFam ? q.eq('codgrupo_familia', codgrupo) : q.eq('codgrupo', codgrupo)
  const { data } = await q
  const m = new Map<string, string>()
  for (const r of (data || []) as any[]) m.set(r.nombre_equipo, String(r.codequipo))
  return m
}

// --- GLOBAL: grupos de la competición + clasificación de todos para la vista por zonas. ---
export async function getGlobalGruposV2(categoria: string, slugComp: string, codtemporada: number) {
  let q = supabase.from('web_grupos')
    .select('codgrupo, nombre_grupo, slug_grupo, slug_comp, nombre_comp, jornada_actual, total_jornadas, tipo')
    .eq('slug_comp', slugComp).eq('codtemporada', codtemporada)
  const cat = CATEGORIA_MAP[categoria]
  if (cat) q = q.eq('categoria', cat)
  const { data } = await q
  return ((data || []) as any[]).filter((g) => !g.tipo || g.tipo === 'LIGA')
    .sort((a, b) => (parseInt(a.nombre_grupo?.replace(/\D/g, '') || '0') || 0) - (parseInt(b.nombre_grupo?.replace(/\D/g, '') || '0') || 0))
}
// --- GLOBAL: FOTO POR GRUPO ---
// Antes cada lectura global pedía TODAS las jornadas <= la mostrada de todos los grupos y se quedaba en JS con
// la última de cada equipo/jugador: en 2ª Aficionados T22 a la J6, 2.008 filas de clasificación y 3.821 de
// rankings, y PostgREST las cortaba a 1.000 SIN error (la global veía 173 de 344 equipos). Ahora, en dos pasos:
//  1) por grupo, la última jornada con datos <= la mostrada, leyendo una fila TESTIGO por grupo y jornada
//     (pos=1 en la clasificación, rank=1 en los rankings): ~22 filas por jornada;
//  2) solo las filas de esas (grupo, jornada). La clasificación son ~344 filas y ya no crece con la temporada.
type Testigo = (q: any) => any
async function ultimaJornadaPorGrupo(tabla: string, codgrupos: string[], codtemporada: number, jornada: number, testigo: Testigo, porTipo = false): Promise<Map<string, number>> {
  const cols = porTipo ? 'codgrupo, tipo, jornada' : 'codgrupo, jornada'
  const filas = await todasLasFilas<{ codgrupo: string; tipo?: string; jornada: number }>(() =>
    testigo(supabase.from(tabla).select(cols).in('codgrupo', codgrupos).eq('codtemporada', codtemporada).lte('jornada', jornada)))
  const m = new Map<string, number>()
  for (const r of filas) {
    const k = porTipo ? `${r.codgrupo}|${r.tipo}` : String(r.codgrupo)
    const j = Number(r.jornada)
    if (!m.has(k) || j > (m.get(k) as number)) m.set(k, j)
  }
  return m
}
// Filtro de la foto: or=(and(jornada.eq.6,codgrupo.in.(…)),and(jornada.eq.4,codgrupo.in.(…))). Agrupado por
// jornada (normalmente 1-3 distintas) y no un and() por grupo, para que la URL no crezca con los grupos.
function filtroFoto(mapa: Map<string, number>, porTipo = false): string | null {
  const grupos = new Map<string, string[]>()   // "jornada" o "jornada|tipo" -> codgrupos
  for (const [k, j] of Array.from(mapa)) {
    const [g, tipo] = k.split('|')
    const kk = porTipo ? `${j}|${tipo}` : String(j)
    grupos.set(kk, [...(grupos.get(kk) || []), g])
  }
  if (!grupos.size) return null
  return Array.from(grupos, ([kk, gs]) => {
    const [j, tipo] = kk.split('|')
    return `and(jornada.eq.${j}${porTipo ? `,tipo.eq.${tipo}` : ''},codgrupo.in.(${gs.join(',')}))`
  }).join(',')
}
const testigoClasif: Testigo = (q) => q.eq('pos', 1)
// Foto de clasificación de todos los grupos (cada uno en su última jornada <= la mostrada).
async function fotoClasifGlobal<T>(cols: string, codgrupos: string[], codtemporada: number, jornada: number): Promise<T[]> {
  const mapa = await ultimaJornadaPorGrupo('web_clasificacion', codgrupos, codtemporada, jornada, testigoClasif)
  const f = filtroFoto(mapa)
  return f ? todasLasFilas<T>(() => supabase.from('web_clasificacion').select(cols).eq('codtemporada', codtemporada).or(f)) : []
}
// Reparto V/E/D de los partidos con resultado, CONTADO por PostgREST (cabecera count, sin descargar filas).
// PostgREST no compara dos columnas, así que "gana el local" se expresa como
// or(and(goles_local.eq.1,goles_visitante.lt.1),and(goles_local.eq.2,goles_visitante.lt.2),…) hasta el
// máximo de goles; los empates salen por diferencia. Cinco peticiones pequeñas en vez de ~5.000 filas.
async function repartoResultados(codgrupos: string[], codtemporada: number): Promise<{ vl: number; em: number; vv: number; disputados: number }> {
  const filtro = (q: any) => q.in('codgrupo', codgrupos).eq('codtemporada', codtemporada)
  const maxGoles = async (col: string) => {
    const { data, error } = await filtro(supabase.from('web_resultados').select(col)).not(col, 'is', null).order(col, { ascending: false }).limit(1)
    if (error) throw error
    return Number((data || [])[0]?.[col]) || 0
  }
  const contar = async (q: any) => { const { count, error } = await q; if (error) throw error; return (count || 0) as number }
  const base = () => filtro(supabase.from('web_resultados').select('id', { count: 'exact', head: true }))
  const gana = (a: string, b: string, max: number) => Array.from({ length: max }, (_, i) => `and(${a}.eq.${i + 1},${b}.lt.${i + 1})`).join(',')
  const [mL, mV] = await Promise.all([maxGoles('goles_local'), maxGoles('goles_visitante')])
  const [disputados, vl, vv] = await Promise.all([
    contar(base().not('goles_local', 'is', null).not('goles_visitante', 'is', null)),
    mL ? contar(base().or(gana('goles_local', 'goles_visitante', mL))) : 0,
    mV ? contar(base().or(gana('goles_visitante', 'goles_local', mV))) : 0,
  ])
  return { vl, vv, em: disputados - vl - vv, disputados }
}

// Clasificación de TODOS los grupos a una jornada (para KPIs agregados + vista por zonas). Trae pj/gf/elo
// para reutilizar kpisDeClasif y pos/zona para el bloque por zonas.
export async function getGlobalClasifV2(codgrupos: string[], codtemporada: number, jornada: number) {
  if (!codgrupos.length) return [] as any[]
  const cols = 'codgrupo, pos, codequipo, nombre_equipo, escudo, pj, gf, pts, elo, zona, jornada, retirado'
  return cacheComp(async () => {
    // Foto por grupo (última jornada con datos <= la pedida): rebobina igual que antes ante una jornada sin
    // jugar, sin bajarse todas las jornadas. Ordena por pos en JS.
    const rows = await fotoClasifGlobal<any>(cols, codgrupos, codtemporada, jornada)
    return rows.sort((a, b) => (Number(a.pos) || 0) - (Number(b.pos) || 0))
  }, ['getGlobalClasifV2', 'v2-foto', hashCols(cols), codgrupos.join(','), codtemporada, jornada], codgrupos, codtemporada)
}

// --- Carrera de posiciones: posición por jornada de cada equipo + bandas de zona (de la última jornada). ---
const CARRERA_PAL = ['#d94f4f', '#2f9e6d', '#e0a53f', '#6b8fd6', '#5b6fa8', '#c93f6f', '#9e7a3f', '#7a9e3f', '#3fb0a5', '#8a4fd6', '#3f9ed6', '#a04fd6', '#4fae7a', '#d67a3f', '#6b5fd6', '#8a9ab8', '#5b8fa8', '#b0863f', '#5fae9e', '#c96f9e']
const iniEq = (n: string) => (n || '').replace(/['"]/g, '').split(/\s+/).filter((w) => w.length > 2).slice(0, 1).join('').slice(0, 3).toUpperCase() || (n || '').slice(0, 3).toUpperCase()
export type CarreraSerie = { codequipo: string; nombre: string; ini: string; color: string; pos: number[] }
export type CarreraBand = { from: number; to: number; color: string }
export async function getCarreraV2(codgrupo: string, codtemporada: number): Promise<{ series: CarreraSerie[]; jornadas: number[]; bands: CarreraBand[] }> {
  return cacheComp(async () => {
  // 1) Última jornada: define los equipos de la carrera (orden final + zona para las bandas). Evita traer
  //    series de equipos que no están en la tabla final (retirados, filas sueltas).
  const { data: jr } = await supabase.from('web_clasificacion').select('jornada')
    .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada).order('jornada', { ascending: false }).limit(1)
  const maxJ = jr && jr[0] ? Number(jr[0].jornada) : null
  if (maxJ == null) return { series: [], jornadas: [], bands: [] }
  const { data: lastData } = await supabase.from('web_clasificacion').select('codequipo, nombre_equipo, pos, zona, retirado')
    .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada).eq('jornada', maxJ).order('pos')
  // Sin el RETIRADO: su "posición" es el hueco de la última fila, no una carrera. Fuera su línea y su banda; la
  // escala vertical (nº de series) queda en los N-1 equipos reales.
  const last = ((lastData || []) as any[]).filter((t) => !t.retirado)
  if (!last.length) return { series: [], jornadas: [], bands: [] }
  const codequipos = last.map((t) => String(t.codequipo))
  // 2) Serie de posición por jornada, SOLO de esos equipos.
  const { data } = await supabase.from('web_clasificacion').select('jornada, codequipo, pos')
    .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada).in('codequipo', codequipos).order('jornada').order('pos')
  const rows = (data || []) as any[]
  if (!rows.length) return { series: [], jornadas: [], bands: [] }
  const jornadas = Array.from(new Set(rows.map((r) => Number(r.jornada)))).sort((a, b) => a - b)
  const byTeam = new Map<string, Map<number, number>>()
  for (const r of rows) { const k = String(r.codequipo); if (!byTeam.has(k)) byTeam.set(k, new Map()); byTeam.get(k)!.set(Number(r.jornada), r.pos) }
  const series: CarreraSerie[] = last.map((t, idx) => {
    const m = byTeam.get(String(t.codequipo))!
    let prev = m.get(jornadas[0]) ?? t.pos
    // Tope en N-1 (nº de series): si el retirado dejó de ocupar el último puesto a mitad de temporada, en
    // jornadas anteriores alguien pudo estar por debajo del hueco que ya no se pinta.
    const pos = jornadas.map((j) => { const p = m.get(j); if (p != null) prev = p; return Math.min(prev, last.length) })
    return { codequipo: String(t.codequipo), nombre: t.nombre_equipo, ini: iniEq(t.nombre_equipo), color: CARRERA_PAL[idx % CARRERA_PAL.length], pos }
  })
  // Bandas por posición desde la última jornada (zona real), fusionando posiciones consecutivas de la misma familia.
  const famByPos = new Map<number, ZonaFam>()
  for (const r of last) { const f = zonaFamilia(r.zona); if (f) famByPos.set(r.pos, f) }
  const raw: { from: number; to: number; fam: ZonaFam }[] = []
  for (let p = 1; p <= last.length; p++) {
    const f = famByPos.get(p); if (!f) continue
    const prev = raw[raw.length - 1]
    if (prev && prev.fam === f && prev.to === p - 1) prev.to = p
    else raw.push({ from: p, to: p, fam: f })
  }
  return { series, jornadas, bands: raw.map((b) => ({ from: b.from, to: b.to, color: ZONA_FAM_COL[b.fam] })) }
  }, ['getCarreraV2', 'v2-sinretirado', codgrupo, codtemporada], [codgrupo], codtemporada)
}

// Líder "más tarjetas" desde web_alertas_tarjetas. Fuente ÚNICA para ficha y global (y el pipeline replica la
// MISMA fórmula en el digest de la home, para no divergir). Columnas DISJUNTAS:
//  - amarillas_ciclo es SUBCONJUNTO de amarillas_simples (las que van cerrando ciclo de 5) -> NUNCA sumarla
//    (el bug viejo hacía simples+ciclo e inflaba: 7 simples daban 9).
//  - un doble amarilla va SOLO en dobles_amarillas (1 evento); sus dos amarillas NO están en amarillas_simples,
//    ni su roja en rojas_directas. rojas_directas = solo rojas directas.
// NÚMERO mostrado = recuento LITERAL de tarjetas; ORDEN = peso por gravedad (amarilla 1, doble 3, roja 5): un
// doble/roja es una EXPULSIÓN, categóricamente peor que amonestaciones, y la roja directa manda.
function lidTarjetas(rows: any[]) {
  return rows
    .map((r) => {
      const am = r.amarillas_simples || 0, db = r.dobles_amarillas || 0, rj = r.rojas_directas || 0
      return { ...r, amarillas: am, dobles: db, rojas: rj, tarjetas: am + db + rj, peso: am + 3 * db + 5 * rj }
    })
    .filter((r) => r.tarjetas > 0)   // sin tarjetas no es líder de tarjetas (evita el "0" absurdo de jornada inicial)
    // Desempate DETERMINISTA final por codjugador: sin él, dos empatados (p. ej. dos rojas: peso 5, recuento 1)
    // heredaban el orden por id de PostgREST -> home y ficha podían mostrar líderes distintos si ese orden
    // cambiaba (divergencia silenciosa). El pipeline aplica el idéntico en su _pick del digest.
    .sort((a, b) => b.peso - a.peso || b.tarjetas - a.tarjetas || String(a.codjugador).localeCompare(String(b.codjugador)))[0] || null
}

// --- Aside: líderes (goleador/portero/mejor ELO) y cifras de la competición. ---
export async function getLideresV2(codgrupo: string, codtemporada: number) {
  return cacheComp(async () => {
    const [top, al] = await Promise.all([
      supabase.from('web_top_jugadores')
        .select('tipo, jornada, codjugador, nombre, posicion, codequipo, nombre_equipo, escudo, goles, pj, goles_pj, elo, pts_fantasy, media_fantasy')
        .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada)
        // fantasy_temp = Mejor PF (rank 1 por puntos fantasy). "Mejor Media PF" NO existe como ranking en el
        // pipeline (solo elo/fantasy/goleadores/porteros_temp) -> pendiente de que publiquen media_fantasy_temp.
        .in('tipo', ['goleadores_temp', 'porteros_temp', 'elo_temp', 'fantasy_temp', 'media_fantasy_temp']).eq('rank', 1),
      // "Más tarjetas": no hay ranking de tarjetas por jugador de temporada; se usa la mejor fuente
      // disponible, web_alertas_tarjetas (amarillas de ciclo + simples). Cubre solo a los que tienen
      // registro disciplinario, así que es aproximado (ver DECISIONES C-lideres).
      supabase.from('web_alertas_tarjetas')
        .select('codjugador, nombre, posicion, codequipo, nombre_equipo, escudo, amarillas_simples, dobles_amarillas, rojas_directas')
        .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada),
    ])
    const rows = (top.data || []) as any[]
    const pick = (t: string) => rows.filter((r) => r.tipo === t).sort((a, b) => (Number(b.jornada) || 0) - (Number(a.jornada) || 0))[0] || null
    const tarj = lidTarjetas((al.data || []) as any[])
    return {
      goleador: pick('goleadores_temp'), portero: pick('porteros_temp'), elo: pick('elo_temp'),
      pf: pick('fantasy_temp'), mediaPf: pick('media_fantasy_temp'),   // mediaPf null hasta que el pipeline lo publique
      tarjetas: tarj,
    }
  }, ['getLideresV2', V_PUNTOS, 'v4-gpj', codgrupo, codtemporada], [codgrupo], codtemporada)   // v4-gpj: pj y goles_pj del portero líder. v3-pf: media_fantasy_temp ya poblada (v2 cacheó null antes del re-export)
}

export type CifrasComp = {
  disputados: number; totalPartidos: number; goles: number; mediaGoles: number | null
  vLocalPct: number; empPct: number; vVisitPct: number
  amarillas: number; dobles: number; rojas: number; p0: number
}
export async function getCifrasV2(codgrupo: string, codtemporada: number, jornada: number, clasif: ClasifCompRow[], totalJornadas: number): Promise<CifrasComp> {
  return cacheComp(async () => {
    const equipos = clasif.length
    const disputados = Math.round(clasif.reduce((s, r) => s + (r.pj || 0), 0) / 2)
    const goles = clasif.reduce((s, r) => s + (r.gf || 0), 0)
    const p0 = clasif.reduce((s, r) => s + (r.p0 || 0), 0)
    const totalPartidos = totalJornadas && equipos ? Math.round((totalJornadas * equipos) / 2) : disputados
    const [{ data: res }, jl] = await Promise.all([
      supabase.from('web_resultados').select('goles_local, goles_visitante').eq('codgrupo', codgrupo).eq('codtemporada', codtemporada),
      fetchSnapshot((q: any) => q.from('web_juego_limpio').select('amarillas, dobles, rojas, jornada').eq('codgrupo', codgrupo).eq('codtemporada', codtemporada), jornada),
    ])
    let vl = 0, em = 0, vv = 0
    for (const m of (res || []) as any[]) {
      if (m.goles_local == null || m.goles_visitante == null) continue
      if (m.goles_local > m.goles_visitante) vl++
      else if (m.goles_local < m.goles_visitante) vv++
      else em++
    }
    const tot = vl + em + vv || 1
    const jlRows = jl as any[]
    return {
      disputados, totalPartidos, goles, mediaGoles: disputados ? goles / disputados : null,
      vLocalPct: Math.round((vl / tot) * 100), empPct: Math.round((em / tot) * 100), vVisitPct: Math.round((vv / tot) * 100),
      amarillas: jlRows.reduce((s, r) => s + (r.amarillas || 0), 0),
      dobles: jlRows.reduce((s, r) => s + (r.dobles || 0), 0),
      rojas: jlRows.reduce((s, r) => s + (r.rojas || 0), 0),
      p0,
    }
  }, ['getCifrasV2', codgrupo, codtemporada, jornada, totalJornadas], [codgrupo], codtemporada)
}

// Goles por equipo en la jornada, derivados de web_resultados (no hay tabla). Se AGREGA por equipo: en LIGA
// cada equipo juega una vez (no-op), pero en COPA la fase de grupos se muestra como una sola "jornada" donde un
// equipo juega VARIOS partidos -> sin agregar salían filas duplicadas (una por partido). Clave: codequipo, o el
// nombre si no resuelve.
export type GolEquipoRow = { nombre: string; escudo: string | null; codequipo: string | null; goles: number }
export function golesEquipoJornada(res: ResultadoCompRow[], equiposMap: Map<string, string>): GolEquipoRow[] {
  const acc = new Map<string, GolEquipoRow>()
  const add = (nombre: string, escudo: string | null, goles: number | null) => {
    if (goles == null) return
    const codequipo = equiposMap.get(nombre) ?? null
    const key = codequipo ?? nombre
    const prev = acc.get(key)
    if (prev) prev.goles += goles
    else acc.set(key, { nombre, escudo, codequipo, goles })
  }
  for (const r of res) {
    add(r.nombre_local, r.escudo_local, r.goles_local)
    add(r.nombre_visitante, r.escudo_visitante, r.goles_visitante)
  }
  return Array.from(acc.values()).filter((g) => g.goles > 0).sort((a, b) => b.goles - a.goles)
}

// Sancionados EN la jornada seleccionada (web_suspendidos). El pipeline guarda la sanción en la jornada DONDE
// SE PRODUJO, no en la que se pierde -> se filtra por la jornada vista; el jugador se pierde su PRÓXIMO partido.
// No calculamos "jornada+1" a propósito: con descansos/aplazamientos/byes no es directo, y el dato ya está por
// jornada-del-hecho, así que esto sirve para las 6 temporadas publicadas sin re-export.
// LÍMITE conocido (item aparte): las sanciones de VARIOS partidos no se resuelven — el pipeline registra el
// evento, no la duración, así que un jugador con 2-3 partidos aparece solo en la jornada donde lo expulsaron.
export async function getSuspendidosV2(codgrupo: string, codtemporada: number, jornada: number) {
  const cols = 'codjugador, nombre, posicion, codequipo, nombre_equipo, escudo, motivo'
  return cacheComp(async () => {
    const { data } = await supabase.from('web_suspendidos')
      .select(cols)
      .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada).eq('jornada', jornada).order('nombre_equipo')
    return (data || []) as any[]
  }, ['getSuspendidosV2', 'v1', hashCols(cols), codgrupo, codtemporada, jornada], [codgrupo], codtemporada)
}

// Datos por partido de UNA jornada para unos jugadores (web_jugador_partidos): titular, minutos, goles,
// tarjetas, puntos, goles encajados. Para la fila completa del Top 5 (web_top_jugadores no los expone).
// NO se envuelve en cacheComp: devuelve un Map (unstable_cache lo perdería a {}). Se lee junto a los
// destacados/XI de jornada (ya etiquetados), así que la ruta queda cubierta.
// Partido de cada jugador para el detalle (filaJornada) del ranking de jornada. LIGA: se cruza por número de
// jornada (un partido por jugador). COPA: se cruza por RONDA (`ronda_label`), NO por número -> en copa la
// `jornada` de web_jugador_partidos se numera por ronda (grupos 1-3, final 1) y el idx de ronda (final=2) no
// coincide con ningún matchday; cruzar por número traía otro partido. Además, en un ranking AGREGADO (fase de
// grupos: varios partidos por jugador) NO hay un único encuentro que lo represente -> se deja SIN dato (silencio,
// no un partido cualquiera). Solo se asigna cuando el jugador tiene EXACTAMENTE UNO en la ronda (final/
// eliminatoria, o una jornada de liga) -> detalle exacto.
export async function getPartidosJornadaV2(codgrupo: string, codtemporada: number, jornada: number, codjugadores: string[], rondaLabel?: string | null) {
  const m = new Map<string, any>()
  if (!codjugadores.length) return m
  let q = supabase.from('web_jugador_partidos')
    .select('codjugador, titular, minutos, goles, amarillas, dobles_amarilla, rojas, puntos, goles_encajados, jugado')
    .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada).eq('jugado', true).in('codjugador', codjugadores)
  q = rondaLabel ? q.eq('ronda_label', rondaLabel) : q.eq('jornada', jornada)
  const { data } = await q
  const rows = (data || []) as any[]
  const n = new Map<string, number>()
  for (const r of rows) n.set(String(r.codjugador), (n.get(String(r.codjugador)) ?? 0) + 1)
  for (const r of rows) if (n.get(String(r.codjugador)) === 1) m.set(String(r.codjugador), r)
  return m
}

// Goles marcados por tramo del partido en TODA la competición (suma de web_goles_tramos de sus equipos).
const TRAMOS_ORDEN = ['0-15', '16-30', '31-45', '46-60', '61-75', '76-90', '90+']
export async function getTramosCompeticionV2(codgrupo: string, codtemporada: number) {
  return cacheComp(async () => {
    const { data } = await supabase.from('web_goles_tramos').select('tramo, gf')
      .eq('codgrupo', codgrupo).eq('codtemporada', codtemporada)
    const m = new Map<string, number>()
    for (const r of (data || []) as any[]) m.set(r.tramo, (m.get(r.tramo) || 0) + (r.gf || 0))
    return TRAMOS_ORDEN.map((t) => ({ tramo: t, gf: m.get(t) || 0 }))
  }, ['getTramosCompeticionV2', codgrupo, codtemporada], [codgrupo], codtemporada)
}

// --- GLOBAL: rankings de JUGADOR agregando los grupos de la categoria. NO se suman puntos de equipo ni
// se ordena por puntos globales (los grupos no juegan entre si). Solo se fusionan rankings individuales
// (goleadores/porteros/fantasy/elo) por su valor. ---
export async function getGlobalTopTemporadaV2(codgrupos: string[], codtemporada: number, jornada: number) {
  if (!codgrupos.length) return { goleadores: [], porteros: [], fantasy: [], elo: [] }
  return cacheComp(async () => {
    // Foto por grupo y TIPO (rebobina a la última jornada <= la pedida). Cada grupo guarda su top 10 por tipo
    // (rank máx. 10, medido), así que la foto son ~3 x grupos x 10 filas; paginada por si acaso.
    const TIPOS = ['goleadores_temp', 'porteros_temp', 'fantasy_temp']
    const mapa = await ultimaJornadaPorGrupo('web_top_jugadores', codgrupos, codtemporada, jornada, (q) => q.in('tipo', TIPOS).eq('rank', 1), true)
    const f = filtroFoto(mapa, true)
    const ct = await colsTop()
    const [snap, elo] = await Promise.all([
      f ? todasLasFilas<any>(() => supabase.from('web_top_jugadores').select(ct).eq('codtemporada', codtemporada).or(f)) : Promise.resolve([] as any[]),
      supabase.from('web_top_jugadores').select(ct)
        .in('codgrupo', codgrupos).eq('codtemporada', codtemporada).eq('tipo', 'elo_temp').is('jornada', null),
    ])
    if (elo.error) throw elo.error
    const all = [...snap, ...((elo.data || []) as any[])]
    const top = (tipo: string, key: string) => all.filter((j) => j.tipo === tipo)
      .sort((a, b) => (Number(b[key]) || 0) - (Number(a[key]) || 0)).slice(0, 10)
      .map((j, i) => ({ ...j, rank: i + 1 }))
    // Porteros: como el ranking de cada grupo, por goles encajados por partido (menos es mejor; sin dato, al final);
    // a igualdad, más porterías a cero y codjugador. Antes se fusionaban por porterías a cero y el global elegía
    // otro criterio que el grupo.
    const gpj = (j: any) => (j.goles_pj == null ? Infinity : Number(j.goles_pj))
    const porteros = all.filter((j) => j.tipo === 'porteros_temp')
      .sort((a, b) => gpj(a) - gpj(b) || (Number(b.goles) || 0) - (Number(a.goles) || 0) || String(a.codjugador).localeCompare(String(b.codjugador)))
      .slice(0, 10).map((j, i) => ({ ...j, rank: i + 1 }))
    return { goleadores: top('goleadores_temp', 'goles'), porteros, fantasy: top('fantasy_temp', 'pts_fantasy'), elo: top('elo_temp', 'elo') }
  }, ['getGlobalTopTemporadaV2', V_PUNTOS, 'v3-gpj', hashCols(COLS_TOP_JUGADORES), codgrupos.join(','), codtemporada, jornada], codgrupos, codtemporada)
}

// GLOBAL: destacados de jornada agregando grupos (mvp / equipos en forma). Top 5 por valor.
export async function getGlobalMvpV2(codgrupos: string[], codtemporada: number, jornada: number) {
  if (!codgrupos.length) return [] as any[]
  return cacheComp(async () => {
    const { data } = await supabase.from('web_top_jugadores').select(await colsTop())
      .in('codgrupo', codgrupos).eq('codtemporada', codtemporada).eq('tipo', 'mvp_jornada').eq('jornada', jornada)
      .order('pts_fantasy', { ascending: false, nullsFirst: false }).order('rank').order('codjugador')
    return ((data || []) as any[]).sort(ordenMvpGlobal).slice(0, 5).map((j, i) => ({ ...j, rank: i + 1 }))
  }, ['getGlobalMvpV2', V_PUNTOS, 'v1', hashCols(COLS_TOP_JUGADORES), codgrupos.join(','), codtemporada, jornada], codgrupos, codtemporada)
}
export async function getGlobalEquiposFormaV2(codgrupos: string[], codtemporada: number, jornada: number) {
  if (!codgrupos.length) return [] as any[]
  return cacheComp(async () => {
    // Forma = ventana móvil "a fecha de la jornada N" (acumulado) -> rebobinar al último snapshot <= N por
    // equipo, no exacto (si no, se vacía en una jornada sin jugar). COLS_EQUIPOS_FORMA no trae jornada -> se añade.
    // Foto por grupo (testigo rank=1): cada grupo guarda su top 5, así que son ~5 filas por grupo.
    const mapa = await ultimaJornadaPorGrupo('web_equipos_forma', codgrupos, codtemporada, jornada, (q) => q.eq('rank', 1))
    const f = filtroFoto(mapa)
    const rows = f ? await todasLasFilas<any>(() => supabase.from('web_equipos_forma').select(COLS_EQUIPOS_FORMA + ', jornada').eq('codtemporada', codtemporada).or(f)) : []
    return rows.sort((a, b) => (Number(b.pts_fantasy) || 0) - (Number(a.pts_fantasy) || 0)).slice(0, 5).map((e, i) => ({ ...e, rank: i + 1 }))
  }, ['getGlobalEquiposFormaV2', V_PUNTOS, 'v2-foto', hashCols(COLS_EQUIPOS_FORMA + ', jornada'), codgrupos.join(','), codtemporada, jornada], codgrupos, codtemporada)
}

// --- Tarjetas de TEMPORADA (grupo o global): juego limpio (web_juego_limpio) + sancionados
// (web_alertas_tarjetas, foto-final). Reciben lista de grupos -> valen para grupo (uno) y global (varios). ---
export async function getJuegoLimpioV2(codgrupos: string[], codtemporada: number, jornada: number) {
  if (!codgrupos.length) return [] as any[]
  const cols = 'codequipo, nombre_equipo, escudo, amarillas, dobles, rojas, amarillas_tec, dobles_tec, rojas_tec, jornada'
  return cacheComp(async () => {
    // Foto por grupo: la jornada de cada grupo la da la CLASIFICACIÓN (web_juego_limpio no tiene una fila testigo
    // por grupo y jornada). Medido 2026-11-02: misma última jornada en los 44 grupos de 2ª Aficionados y 2ª
    // Juvenil T22. Robusto ante grupos de distinta longitud, como antes.
    const mapa = await ultimaJornadaPorGrupo('web_clasificacion', codgrupos, codtemporada, jornada, testigoClasif)
    const f = filtroFoto(mapa)
    return f ? todasLasFilas<any>(() => supabase.from('web_juego_limpio').select(cols).eq('codtemporada', codtemporada).or(f)) : []
  }, ['getJuegoLimpioV2', 'v2-foto', hashCols(cols), codgrupos.join(','), codtemporada, jornada], codgrupos, codtemporada)
}
export async function getAlertasV2(codgrupos: string[], codtemporada: number) {
  if (!codgrupos.length) return [] as any[]
  // posicion_es_estimada (20/12/2026): la posición es la de la ficha y lleva su asterisco si es la estimada por el dorsal.
  const cols = 'codjugador, nombre, posicion, posicion_es_estimada, codequipo, nombre_equipo, escudo, amarillas_ciclo, amarillas_simples, dobles_amarillas, rojas_directas, ciclos_completados, ciclo_umbral'
  return cacheComp(async () => {
    // Foto final de sancionados: la lista se pinta ENTERA (no hay top), así que se pide todo, paginado por id
    // (425 filas en 2ª Aficionados T22 a la J6 y crece con la temporada).
    return todasLasFilas<any>(() => supabase.from('web_alertas_tarjetas').select(cols).in('codgrupo', codgrupos).eq('codtemporada', codtemporada))
  }, ['getAlertasV2', 'v2-paginado', hashCols(cols), codgrupos.join(','), codtemporada], codgrupos, codtemporada)
}

// --- GLOBAL: XI óptimo de la competición (el pipeline lo guarda como tipo temporada_global / jornada_global;
// el de temporada se elige por puntos fantasy por jornada de su grupo, pts_por_jornada). Solo se consume. ---
export async function getGlobalXiV2(codgrupos: string[], codtemporada: number, tipo: 'temporada_global' | 'jornada_global', jornada?: number) {
  if (!codgrupos.length) return [] as any[]
  return cacheComp(async () => {
    let q = supabase.from('web_xi_optimo').select(await colsXi())
      .eq('codtemporada', codtemporada).in('codgrupo', codgrupos).eq('tipo', tipo)
    if (jornada != null) q = q.eq('jornada', jornada)
    const { data } = await q.order('pos_orden')
    return (data || []) as any[]
  }, ['getGlobalXiV2', V_PUNTOS, 'v2-xi-unico', hashCols(COLS_XI_OPTIMO), codgrupos.join(','), codtemporada, tipo, jornada ?? 'null'], codgrupos, codtemporada)
}

// GLOBAL: reparto V/E/D de toda la categoría (cuenta partidos, NO suma puntos). Porcentajes agregados.
export async function getGlobalCifrasV2(codgrupos: string[], codtemporada: number) {
  if (!codgrupos.length) return { vLocalPct: 0, empPct: 0, vVisitPct: 0, disputados: 0 }
  return cacheComp(async () => {
    const { vl, em, vv } = await repartoResultados(codgrupos, codtemporada)
    const tot = vl + em + vv || 1
    return { vLocalPct: Math.round((vl / tot) * 100), empPct: Math.round((em / tot) * 100), vVisitPct: Math.round((vv / tot) * 100), disputados: vl + em + vv }
  }, ['getGlobalCifrasV2', 'v2-count', codgrupos.join(','), codtemporada], codgrupos, codtemporada)
}

// GLOBAL: perfil goleador de cada equipo de la categoría (gf/gc a foto-final), ordenado por goles marcados.
// No es una tabla por puntos: cada fila es el equipo con su grupo; no se comparan posiciones entre grupos.
export async function getGlobalTeamGoalsV2(codgrupos: string[], codtemporada: number, jornada: number) {
  if (!codgrupos.length) return [] as any[]
  const cols = 'codgrupo, codequipo, nombre_equipo, escudo, gf, gc, jornada'
  return cacheComp(async () => {
    // Foto por grupo (gf/gc acumulados a la última jornada <= la pedida), como getGlobalClasifV2.
    const rows = await fotoClasifGlobal<any>(cols, codgrupos, codtemporada, jornada)
    return rows.sort((a, b) => (b.gf || 0) - (a.gf || 0))
  }, ['getGlobalTeamGoalsV2', 'v2-foto', hashCols(cols), codgrupos.join(','), codtemporada, jornada], codgrupos, codtemporada)
}

// GLOBAL: goles por tramo del partido en toda la categoría (suma de web_goles_tramos de todos los grupos).
export async function getGlobalTramosV2(codgrupos: string[], codtemporada: number) {
  if (!codgrupos.length) return TRAMOS_ORDEN.map((t) => ({ tramo: t, gf: 0 }))
  return cacheComp(async () => {
    // Total de temporada por equipo y tramo (~equipos x 6 filas, no crece con las jornadas): paginado por id.
    // Es una suma; una vista agregada del pipeline lo dejaría en ~6 filas.
    const data = await todasLasFilas<{ tramo: string; gf: number | null }>(() => supabase.from('web_goles_tramos').select('tramo, gf')
      .in('codgrupo', codgrupos).eq('codtemporada', codtemporada))
    const m = new Map<string, number>()
    for (const r of data) m.set(r.tramo, (m.get(r.tramo) || 0) + (r.gf || 0))
    return TRAMOS_ORDEN.map((t) => ({ tramo: t, gf: m.get(t) || 0 }))
  }, ['getGlobalTramosV2', 'v2-paginado', codgrupos.join(','), codtemporada], codgrupos, codtemporada)
}

// --- GLOBAL: Panorama (líderes + cifras) de toda la categoría, para el mismo componente Panorama. ---
// Líderes: top-1 de cada ranking individual agregado + "más tarjetas" (aprox, web_alertas).
export async function getGlobalLideresV2(codgrupos: string[], codtemporada: number, jornada: number) {
  if (!codgrupos.length) return { goleador: null, portero: null, elo: null, tarjetas: null, pf: null, mediaPf: null }
  return cacheComp(async () => {
    const [top, al, media] = await Promise.all([
      getGlobalTopTemporadaV2(codgrupos, codtemporada, jornada),
      getAlertasV2(codgrupos, codtemporada),
      // "Mejor Media PF" a nivel GLOBAL: media_fantasy_temp (foto final, jornada null) de todos los grupos; el mejor
      // por media entre grupos. El dato existe por grupo (no hay codgrupo agregado), se fusiona aquí como el resto.
      supabase.from('web_top_jugadores').select(await colsTop())
        // Solo el 1º de cada grupo (su rank sigue la media, medido): el mejor global es el mejor de esos.
        .in('codgrupo', codgrupos).eq('codtemporada', codtemporada).eq('tipo', 'media_fantasy_temp').is('jornada', null).eq('rank', 1),
    ])
    if (media.error) throw media.error
    const tarjetas = lidTarjetas(al as any[])
    const mediaPf = ((media.data || []) as any[])
      .sort((a, b) => (Number(b.media_fantasy) || 0) - (Number(a.media_fantasy) || 0))[0] || null
    return { goleador: top.goleadores[0] || null, portero: top.porteros[0] || null, elo: top.elo[0] || null, tarjetas, pf: top.fantasy[0] || null, mediaPf }
  }, ['getGlobalLideresV2', V_PUNTOS, 'v4-gpj', codgrupos.join(','), codtemporada, jornada], codgrupos, codtemporada)
}

// Cifras completas de la categoría (agrega los grupos; cuenta partidos, NO suma puntos).
export async function getGlobalCifrasFullV2(grupos: any[], codtemporada: number, jornada: number): Promise<CifrasComp> {
  const codgrupos = grupos.map((g) => String(g.codgrupo))
  if (!codgrupos.length) return { disputados: 0, totalPartidos: 0, goles: 0, mediaGoles: null, vLocalPct: 0, empPct: 0, vVisitPct: 0, amarillas: 0, dobles: 0, rojas: 0, p0: 0 }
  return cacheComp(async () => {
    // Partidos, goles y porterías a cero: suma de la FOTO de clasificación por grupo (antes .eq('jornada') exacta:
    // un grupo que iba por detrás, p. ej. en la J4 con la global en la J6, no sumaba nada). V/E/D: contado.
    const [clas, reparto, jl] = await Promise.all([
      fotoClasifGlobal<any>('codgrupo, pj, gf, p0', codgrupos, codtemporada, jornada),
      repartoResultados(codgrupos, codtemporada),
      getJuegoLimpioV2(codgrupos, codtemporada, jornada),
    ])
    const disputados = Math.round(clas.reduce((s, r) => s + (r.pj || 0), 0) / 2)
    const goles = clas.reduce((s, r) => s + (r.gf || 0), 0)
    const p0 = clas.reduce((s, r) => s + (r.p0 || 0), 0)
    const eqPorGrupo = new Map<string, number>()
    for (const r of clas) eqPorGrupo.set(String(r.codgrupo), (eqPorGrupo.get(String(r.codgrupo)) || 0) + 1)
    let totalPartidos = 0
    for (const g of grupos) totalPartidos += Math.round(((g.total_jornadas || 0) * (eqPorGrupo.get(String(g.codgrupo)) || 0)) / 2)
    if (!totalPartidos) totalPartidos = disputados
    const { vl, em, vv } = reparto
    const tot = vl + em + vv || 1
    return {
      disputados, totalPartidos, goles, mediaGoles: disputados ? goles / disputados : null,
      vLocalPct: Math.round((vl / tot) * 100), empPct: Math.round((em / tot) * 100), vVisitPct: Math.round((vv / tot) * 100),
      amarillas: jl.reduce((s, r) => s + (r.amarillas || 0), 0),
      dobles: jl.reduce((s, r) => s + (r.dobles || 0), 0),
      rojas: jl.reduce((s, r) => s + (r.rojas || 0), 0),
      p0,
    }
  }, ['getGlobalCifrasFullV2', 'v2-foto', codgrupos.join(','), codtemporada, jornada], codgrupos, codtemporada)
}

// Capa de datos de la ficha de jugador V2 (ruta /v2). Reutiliza columnas y helpers de @/lib/jugador y
// @/lib/equipo; NO importa fetchers privados de la página actual (viven dentro de su page.tsx y no se
// exportan) — se reimplementan aquí para no tocar archivos existentes. Ver DECISIONES-PENDIENTES.md (D1).

import { supabase } from '@/lib/supabase'
import { cacheJugador, cacheEquipo, cacheTagged, hashCols, V_PUNTOS } from '@/lib/cacheComp'
import { sancionPendiente, elegirAlerta, type AlertaRow, type SuspensionRow, type PartidoEquipo } from '@/lib/alertaTarjetas'
import { esColumnaInexistente } from '@/lib/golSubtipo'
export { alertaHumana, type AlertaRow } from '@/lib/alertaTarjetas'
import {
  COLS_JUGADOR, COLS_CARRERA, COLS_HITOS, COLS_ACTUACIONES,
  tempLabel, marcadorLocalVisitante,
  type JugadorFicha, type HitoRow,
} from '@/lib/jugador'
import { slugToCod } from '@/lib/temporadaSlug'
import { getResultadosGrupo, filaEsLocal, type ChipRacha } from '@/lib/equipo'
import { derivarRol, escalon, cortesValidos, CORTES_FIJOS, type RolPartido } from '@/lib/escala'
import { claveFecha } from '@/lib/fechaOrden'
import { tramoDeGrupo, bloqueDeGrupo, clasificarAusencia, esCopaGrupo, type ActaCrono } from '@/lib/tramoEtapa'
import { cronoAsc, aPartidoCrono } from '@/lib/forma'
import type { PartidoPorteria } from '@/lib/porteria'
// Re-export: la lógica pura de forma vive en lib/forma.ts (testeable sin cliente de BD), pero se sigue
// importando desde aquí en toda la ficha.
export { ventanasForma, ultimosDePartidos, ordenCronologico, ordenCronologicoInverso, cronoAsc, cronoDesc,
  aPartidoCrono, type Ventana, type PartidoCrono } from '@/lib/forma'

export type { JugadorFicha, HitoRow }

// Etiqueta de temporada ('2025-26') -> codtemporada TEXT ('21'), vía slugToCod (fórmula, fuente única en
// '@/lib/temporadaSlug'; sin lista topada -> '/jugador/x/2026-27' resuelve solo). null si el slug es inválido.
export function labelToCod(label: string | null | undefined): string | null {
  if (!label) return null
  const cod = slugToCod(label)
  return cod == null ? null : String(cod)
}

// --- Fetchers base ---
export async function getJugadorV2(cod: string): Promise<JugadorFicha | null> {
  return cacheJugador(async () => {
    const { data, error } = await supabase.from('web_jugador').select(COLS_JUGADOR).eq('codjugador', cod).limit(1).maybeSingle()
    if (error) throw error   // no cachear null por un error transitorio -> 404 falso persistente (ver checklist)
    return (data as unknown as JugadorFicha) || null
  }, ['getJugadorV2', V_PUNTOS, 'v2-poblacion', hashCols(COLS_JUGADOR), cod], cod)   // clave derivada del select (hashCols(COLS_JUGADOR) auto-invalida al cambiar columnas; antes 'rating-serie' a mano); 'v1' = versión de lógica (bump manual solo si cambia la transformación post-fetch).
}

export type CarreraRow = {
  codtemporada: string; orden_temporada: number | null; codequipo: string
  equipo_nombre: string | null; escudo: string | null; nombre_comp: string | null
  categoria_rama: string | null; categoria_nivel: number | null; codgrupo: string | null
  grupo_nombre: string | null; pj: number | null; goles: number | null; minutos: number | null
  pts_fantasy: number | null; media_fantasy: number | null; elo_final: number | null
  titular: number | null; suplente: number | null; tarjetas_amarillas: number | null
  tarjetas_dobles: number | null; tarjetas_rojas: number | null; goles_encajados: number | null; porterias_cero: number | null
  // Rankings POR TEMPORADA (los usa el bloque Nivel desde la fila rank_principal de la temporada seleccionada).
  rank_general_temp: number | null; rank_general_temp_total: number | null
  rank_categoria_temp: number | null; rank_categoria_temp_total: number | null
  rank_posicion_temp: number | null; rank_posicion_temp_total: number | null
  rank_principal: boolean | null
  // Ranking GENERAL definitivo por temporada (unidad codjugador+codtemporada, sobre el total fantasy de la
  // temporada, contra jugadores distintos). Poblado solo en la fila rank_principal.
  rank_general_season: number | null; rank_general_season_total: number | null
  // Rankings por FRANJA DE EDAD de la temporada (mismo total fantasy, universo acotado por edad): SUB-23
  // (19-22 años en la temporada) y JUVENIL (<=18). Poblados solo en la fila rank_principal y solo si el
  // jugador cae en esa franja esa temporada (si no, null -> la fila no se pinta). El corte lo hace el pipeline.
  rank_sub23_season: number | null; rank_sub23_season_total: number | null
  rank_juvenil_season: number | null; rank_juvenil_season_total: number | null
  // Percentil de ELO por temporada (del elo_final de ESA etapa). El bloque Nivel lee el de la última etapa
  // cronológica (etapaUltima), la misma de la que sale el ELO.
  elo_percentil_temp: number | null
  // Fechas del PRIMER y ÚLTIMO partido DEL JUGADOR en esa etapa (ISO YYYY-MM-DD). El ORDEN de las etapas usa
  // fecha_fin (la etapa que terminó más tarde lleva el ELO vigente, que es cronológico); fecha_inicio se conserva
  // para detectar solapes (la copa dentro de la liga del mismo club). NULL hasta el recálculo -> el orden cae en
  // faseCompeticion. OJO: NO es el arranque de la competición/equipo (eso rompía el orden en fichajes a media
  // temporada); es el partido real del jugador. La ficha de EQUIPO sí usa el arranque de competición (correcto allí).
  fecha_inicio: string | null
  fecha_fin: string | null
  // Actas en las que fue convocado en esa etapa (jugara o no). Columna NUEVA del pipeline, pensada para las etapas
  // de 0 PJ (rotuloConvocado); undefined/null mientras no exista.
  convocatorias?: number | null
}
// Carrera ordenada: temporada DESC, y dentro de la temporada orden_temporada ASC (lo decide el pipeline).
export async function getCarreraV2(cod: string): Promise<CarreraRow[]> {
  return cacheJugador(async () => {
    let r: { data: unknown[] | null; error: { code?: string } | null } =
      await supabase.from('web_jugador_carrera').select(`${COLS_CARRERA}, convocatorias`).eq('codjugador', cod)
    // `convocatorias` aún no existe en la tabla (la añade el pipeline): 42703 = columna inexistente -> mismo select
    // sin ella, para que la ficha no caiga mientras tanto. Cualquier otro error sigue lanzando.
    if (r.error?.code === '42703') r = await supabase.from('web_jugador_carrera').select(COLS_CARRERA).eq('codjugador', cod)
    const { data, error } = r
    if (error) throw error   // fecha_inicio es columna NUEVA -> no cachear [] si la query falla (ver checklist)
    return ((data || []) as any[]).sort((a, b) =>
      String(b.codtemporada).localeCompare(String(a.codtemporada)) || (a.orden_temporada ?? 0) - (b.orden_temporada ?? 0)) as CarreraRow[]
    // keyParts = [fn, versión-de-LÓGICA, hashCols(select), args]. hashCols(COLS_CARRERA) deriva la versión del
    // PROPIO select: añadir/quitar columna cambia el hash -> cache-miss automático, sin bump a mano (mata la
    // familia que recayó 3 veces aquí: copa, flag jugado, fecha_fin). 'v1' es la versión de LÓGICA -> se bumpea a
    // mano SOLO si cambia la transformación post-fetch (el sort/map), no las columnas. (Fase 1 de la opción 2.)
    // 'v2-factor-cat': mismas columnas, VALORES nuevos -> hashCols no lo ve. El pipeline reordena
    // rank_general_temp/_season, rank_sub23_season y rank_juvenil_season por puntos × factor de nivel de la
    // categoría; sin el bump la ficha seguiría sirviendo los puestos viejos desde la caché de datos.
  }, ['getCarreraV2', V_PUNTOS, 'v3-poblacion', hashCols(`${COLS_CARRERA}, convocatorias`), cod], cod)
}

export async function getActuacionesV2(cod: string): Promise<any[]> {
  return cacheJugador(async () => {
    let r = await supabase.from('web_jugador_actuaciones').select(COLS_ACTUACIONES + ', es_local').eq('codjugador', cod).order('rank')
    if (r.error) r = await supabase.from('web_jugador_actuaciones').select(COLS_ACTUACIONES).eq('codjugador', cod).order('rank')
    const rows = (r.data || []) as any[]
    // web_jugador_actuaciones no trae jornada ni minutos, pero web_jugador_partidos SÍ (mismo codacta):
    // se cruza por codacta para poder mostrarlos. Ver punto 10.
    const codactas = rows.map((a) => a.codacta).filter(Boolean)
    if (codactas.length) {
      const { data } = await supabase.from('web_jugador_partidos').select('codacta, jornada, minutos, ronda_label, fecha, computa')
        .eq('codjugador', cod).in('codacta', codactas)
      const m = new Map<string, { jornada: number | null; minutos: number | null; ronda_label: string | null; fecha: string | null; provisional: boolean }>()
      for (const p of (data || []) as any[]) m.set(String(p.codacta), { jornada: p.jornada, minutos: p.minutos, ronda_label: p.ronda_label ?? null, fecha: p.fecha ?? null, provisional: p.computa === false })
      for (const a of rows) { const e = m.get(String(a.codacta)); if (e) { a.jornada = e.jornada; a.minutos = e.minutos; a.ronda_label = e.ronda_label; a.fecha = e.fecha; a.provisional = e.provisional } }
    }
    return rows
  }, ['getActuacionesV2', V_PUNTOS, 'v2-prov', hashCols(COLS_ACTUACIONES + ', es_local'), cod], cod)   // clave derivada del select real (COLS_ACTUACIONES + es_local, el primario); 'v1' = versión de lógica.
}

export async function getHitosV2(cod: string): Promise<HitoRow[]> {
  return cacheJugador(async () => {
    const { data } = await supabase.from('web_jugador_hitos').select(COLS_HITOS).eq('codjugador', cod)
    return (data || []) as unknown as HitoRow[]
  }, ['getHitosV2', V_PUNTOS, 'v1', hashCols(COLS_HITOS), cod], cod)   // clave derivada del select: hashCols(COLS_HITOS) auto-invalida al cambiar columnas (antes 'v2-rival' a mano); 'v1' = versión de lógica. (Fase 1 opción 2.)
}

// Alerta disciplinaria MÁS RECIENTE del jugador (web_alertas_tarjetas es por jornada). Null si no hay.
// `temp` = temporada de la ficha: los ciclos de tarjetas NO cruzan temporadas, así que la alerta debe ser de
// ESA temporada (si no, en una ficha de 2026-27 se colaba la foto-final de un ciclo de T21). Sin temp -> la
// más reciente de cualquier temporada (comportamiento antiguo, por si algún llamador lo necesita).
export async function getAlertaActual(cod: string, temp?: number | null): Promise<AlertaRow | null> {
  const cols = 'estado, codtemporada, jornada, amarillas_ciclo, ciclo_umbral, dobles_amarillas, rojas_directas, nombre_equipo'
  return cacheJugador(async () => {
    const leer = (c: string) => {
      let q = supabase.from('web_alertas_tarjetas').select(c).eq('codjugador', cod)
      if (temp != null) q = q.eq('codtemporada', temp)
      return q
    }
    // `vigente` (pipeline): si la columna no existe, el mismo select sin ella -> aviso como antes.
    let { data, error } = await leer(`${cols}, vigente`)
    if (esColumnaInexistente(error)) ({ data } = await leer(cols))
    // Todas las filas y la elección en elegirAlerta: con limit(1) una fila no vigente podía tapar a una vigente.
    return elegirAlerta((data || []) as unknown as AlertaRow[])
  }, ['getAlertaActual', 'v2-vigente', hashCols(`${cols}, vigente`), cod, String(temp ?? '')], cod)   // clave derivada del select (cols izado para estar en scope); 'v1' = versión de lógica.
}

// Sanción de web_suspendidos de la temporada `temp` que el jugador aún no ha cumplido (ver sancionPendiente).
async function leerSancionPendiente(cod: string, temp: number, cols: string): Promise<SuspensionRow | null> {
  const { data, error } = await supabase.from('web_suspendidos').select(cols).eq('codjugador', cod).eq('codtemporada', temp)
  if (error) throw error
  const sanciones = ((data || []) as unknown as SuspensionRow[]).map((s) => ({ ...s, codgrupo: String(s.codgrupo), codequipo: String(s.codequipo) }))
  if (!sanciones.length) return null
  const grupos = Array.from(new Set(sanciones.map((s) => s.codgrupo)))
  const equipos = Array.from(new Set(sanciones.map((s) => s.codequipo)))
  const desde = Math.min(...sanciones.map((s) => s.jornada))
  const { data: res, error: e2 } = await supabase.from('web_resultados')
    .select('codgrupo, jornada, codequipo_local, codequipo_visitante, goles_local, goles_visitante')
    .eq('codtemporada', temp).in('codgrupo', grupos).gt('jornada', desde).not('goles_local', 'is', null)
    .or(equipos.map((e) => `codequipo_local.eq.${e},codequipo_visitante.eq.${e}`).join(','))
  if (e2) throw e2
  return sancionPendiente(sanciones, (res || []) as unknown as PartidoEquipo[])
}

// Dos capas de caché para no colgar la ficha de `equipo:` sin necesidad: la primera (jugador:<cod>, que se
// revalida cuando el jugador sale en un acta, también la de su sanción) resuelve el caso normal, sin sanción o
// ya cumplida, que no vuelve atrás. Solo si queda una PENDIENTE se relee colgado de `equipo:<codequipo>`: el
// pipeline declara esa etiqueta cuando el equipo juega, y el sancionado no sale en esa acta, así que con la
// de jugador el aviso se quedaría puesto.
export async function getSancionPendiente(cod: string, temp: number | null | undefined): Promise<SuspensionRow | null> {
  if (temp == null) return null
  const cols = 'codgrupo, jornada, codequipo, motivo, equipo_eliminado'
  const s = await cacheJugador(() => leerSancionPendiente(cod, temp, cols),
    ['getSancionPendiente', 'v1', hashCols(cols), cod, String(temp)], cod)
  if (!s) return null
  return cacheEquipo(() => leerSancionPendiente(cod, temp, cols),
    ['getSancionPendiente:equipo', 'v1', hashCols(cols), cod, String(temp)], s.codequipo)
}

// ¿El jugador tiene algún partido con goles_encajados no nulo? (para decidir si mostrar "P. a 0").
export async function tienePorteriaDato(cod: string): Promise<boolean> {
  return cacheJugador(async () => {
    // Solo chequeo de EXISTENCIA (limit 1): no se usa el valor. Se selecciona `codacta` (no `id`) para no depender
    // de la columna id de web_jugador_partidos —el pipeline la va a quitar al promover (codjugador,codacta) a PK—.
    const { data } = await supabase.from('web_jugador_partidos').select('codacta')
      .eq('codjugador', cod).not('goles_encajados', 'is', null).limit(1)
    return !!(data && data.length)
  }, ['tienePorteriaDato', V_PUNTOS, cod], cod)
}

// Totales de tarjetas de TODA la carrera desde web_jugador_partidos. Sus tres columnas son DISJUNTAS
// a nivel de evento: amarilla simple, doble amarilla y roja directa no se solapan (la doble no suma
// al ciclo de sanción, va aparte). OJO: web_jugador_carrera.tarjetas_rojas mezcla rojas directas +
// dobles, por eso NO se usa aquí. web_jugador_partidos tiene una fila por partido jugado y su recuento
// coincide EXACTO con la suma de pj de carrera (verificado en los 38.173 jugadores).
export async function getTarjetasTotales(cod: string): Promise<{ amarillas: number; dobles: number; rojas: number }> {
  const cols = 'amarillas, dobles_amarilla, rojas'
  return cacheJugador(async () => {
    const { data } = await supabase.from('web_jugador_partidos')
      .select(cols).eq('codjugador', cod)
    let amarillas = 0, dobles = 0, rojas = 0
    for (const p of (data || []) as any[]) {
      amarillas += p.amarillas ?? 0
      dobles += p.dobles_amarilla ?? 0
      rojas += p.rojas ?? 0
    }
    return { amarillas, dobles, rojas }
  }, ['getTarjetasTotales', V_PUNTOS, 'v1', hashCols(cols), cod], cod)   // clave derivada del select (cols izado); 'v1' = versión de lógica.
}

// Partidos del jugador para la regla de portero (lib/porteria): todas las competiciones. Paginado de 1.000 en 1.000
// (tope de filas de la API) para no quedarse corto en carreras largas con muchas convocatorias.
export async function getPartidosPorteria(cod: string): Promise<PartidoPorteria[]> {
  const cols = 'codtemporada, codgrupo, codequipo, jugado, goles_encajados'
  return cacheJugador(async () => {
    const out: PartidoPorteria[] = []
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await supabase.from('web_jugador_partidos')
        .select(cols).eq('codjugador', cod).order('codacta').range(desde, desde + 999)
      if (error) throw error   // no cachear [] por un error transitorio: la regla caería al respaldo sin avisar
      out.push(...((data || []) as PartidoPorteria[]))
      if (!data || data.length < 1000) break
    }
    return out
  }, ['getPartidosPorteria', V_PUNTOS, 'v1', hashCols(cols), cod], cod)
}

// Cortes de percentil (métrica/categoría/temporada). Devuelve la 4-tupla o null si no hay fila.
export async function getPercentilCortes(
  metrica: string, categoria: string | null, codtempInt: number | null
): Promise<[number, number, number, number] | null> {
  if (!categoria || codtempInt == null) return null
  // No es jugador-scoped (percentiles por categoría+temporada, compartidos): se etiqueta por temporada.
  const cols = 'p20, p40, p60, p80'
  return cacheTagged(async () => {
    const { data } = await supabase.from('web_percentiles')
      .select(cols).eq('metrica', metrica).eq('categoria', categoria).eq('codtemporada', codtempInt).limit(1).maybeSingle()
    if (!data) return null
    const c = [data.p20, data.p40, data.p60, data.p80]
    if (c.some((x) => x == null)) return null
    return c as [number, number, number, number]
    // keyParts v2: el pipeline recalculó web_percentiles.elo_jugador (de elo_actual a elo_final por temporada).
    // TAG PROPIO `cortes:<metrica>:<t>` (NO temporada:): estos cortes son de la FICHA (color del ELO). Con
    // temporada:<t> heredaban el temporada:<activa> nocturno y enfriaban TODAS las fichas activas cada noche por
    // un dato que apenas se mueve noche a noche (percentiles de una categoría entera). Con el tag propio, el ciclo
    // nocturno NO los toca; se refrescan cuando de verdad cambian: en un REBAREMO (el pipeline debe emitir
    // `cortes:elo_jugador:<t>`), y opcionalmente un barrido SEMANAL. Ver CHECKLIST (cobertura rebaremo). El key
    // sigue con codtempInt (caché por temporada). La clave va por hashCols(cols) (auto-invalida si cambian las
    // columnas) + 'v1' = versión de lógica (bump manual si cambia la fórmula/transformación, como el viejo 'v2').
  }, ['getPercentilCortes', V_PUNTOS, 'v1', hashCols(cols), metrica, String(categoria), codtempInt], [`cortes:${metrica}:${codtempInt}`])
}

// Cortes de ELO por categoría/temporada, validados; si son degenerados o no hay, cae a CORTES_FIJOS.elo.
export async function getCortesElo(categoria: string | null, codtempInt: number | null): Promise<readonly [number, number, number, number]> {
  const p = await getPercentilCortes('elo_jugador', categoria, codtempInt)
  return p && cortesValidos(p) ? p : CORTES_FIJOS.elo
}

// --- Partidos de UNA temporada (todas las competiciones) ---
// El `.order('jornada')` de la consulta es solo para que la BD devuelva algo estable: NO es el orden de
// presentación. Esta lista MEZCLA liga, copa y playoff, y en copa la jornada no ordena, así que quien la
// pinte tiene que pasarla por ordenCronologico (lib/forma.ts). Las filas salen ya adaptadas con
// `jornadaEtiqueta`, que es el nombre que avisa de para qué sirve la jornada aquí: pintar y desempatar.
const COLS_PART = 'codacta, codtemporada, codgrupo, jornada, ronda_label, fecha, equipo_nombre, escudo, codequipo, ' +
  'rival_cod, rival_nombre, rival_escudo, resultado, titular, minutos, jugado, goles, amarillas, dobles_amarilla, ' +
  'rojas, puntos, elo_delta, goles_encajados, competicion, estado_partido, computa'
export async function getPartidosTemporada(cod: string, codtemp: string): Promise<any[]> {
  return cacheJugador(async () => {
    const q = (c: string) => supabase.from('web_jugador_partidos').select(c)
      .eq('codjugador', cod).eq('codtemporada', codtemp).order('jornada', { ascending: true })
    let r = await q(COLS_PART + ', es_local')
    if (r.error) r = await q(COLS_PART)
    return ((r.data || []) as any[]).map(aPartidoCrono)
    // Tag SOLO jugador:<cod> (NO temporada:): son hechos de partido del jugador, cambian cuando JUEGA (y entonces
    // el censo nocturno emite jugador:<cod>). Quitarle temporada: evita que el temporada:<activa> del ELO nocturno
    // enfríe la ficha cada noche en balde. Rebaremo (reescribe pts_fantasy): cubierto por el censo jugador: que
    // ya emite `_revalidar.py --temporada <c>` — ver CHECKLIST. La clave conserva codtemp (caché por temporada).
  }, ['getPartidosTemporada', V_PUNTOS, 'v1', hashCols(COLS_PART + ', es_local'), cod, String(codtemp)], cod)   // clave derivada del select (COLS_PART + es_local, el select real): añadir columna auto-invalida (antes el bug del flag `jugado` que no se cazó por no bumpear). 'v1' = versión de lógica. (Fase 1 opción 2.)
}

// --- Ámbito: por competición de la temporada, la secuencia de jornadas con estado (incluidas ausencias) ---
export type JornadaDatum = {
  jornada: number
  codacta?: string   // clave ÚNICA por partido (en copa la jornada colisiona entre rondas) -> React key del gráfico
  ronda?: string | null   // COPA: texto de la ronda ("Fase de grupos", "Final"...) -> el front lo muestra en vez de "J N"
  // otro_equipo: el equipo jugó y él no tiene acta aquí, pero sí con su otro equipo esa jornada (vínculo, ida y
  // vuelta; ver lib/tramoEtapa.ts). No es desconvocado.
  // banquillo.v: puntos de una fila de banquillo con tarjeta (jugado=false, puntos no nulos; negativos). null si no lleva.
  estado: { tipo: 'valor'; v: number } | { tipo: 'no_jugo' } | { tipo: 'banquillo'; v?: number | null } | { tipo: 'sin_dato' } | { tipo: 'otro_equipo'; equipo: string | null }
  goles?: number; amarillas?: number; dobles?: number; rojas?: number; gc?: number | null
  eloDelta?: number | null   // #7 Δ ELO del partido, para el carril de ELO por jornada
  titular?: boolean; minutos?: number; rol?: RolPartido
  rivalNombre?: string | null; rivalEscudo?: string | null; resultado?: string | null; esLocal?: boolean | null
  // SUSPENDIDO: no hay marcador que pintar, pero SÍ puntos y minutos (§8.24). El gráfico necesita saberlo
  // para rotular la casilla del resultado en vez de dejarla vacía, que descolocaba el escudo de esa columna.
  suspendido?: boolean
  // PROVISIONAL (web_jugador_partidos.computa=false): resultado con la marca (borde discontinuo), no cuenta en la racha.
  provisional?: boolean
}
export type CompAmbito = { codgrupo: string; nombre_comp: string; jornadas: JornadaDatum[] }

// Resultados del grupo con escudos y nombres (para pintar el rival también en jornadas NO jugadas).
// Partidos del equipo en el grupo (para pintar rival en jornadas NO jugadas). Se casa por CODEQUIPO (estable),
// con fallback a nombre en filas sin codequipo (copa), igual que getResultadosGrupo en @/lib/equipo.
type ResRich = { codacta: string; jornada: number; fecha: string | null; ronda_label: string | null; gl: number | null; gv: number | null; nl: string; nv: string; el: string | null; ev: string | null; cl: string | null; cv: string | null }
async function resultadosGrupoRich(codequipo: string | number | null, nombre: string | null, codgrupo: string): Promise<ResRich[]> {
  if (codequipo == null && !nombre) return []
  const cols = 'codacta, jornada, fecha, ronda_label, goles_local, goles_visitante, nombre_local, nombre_visitante, escudo_local, escudo_visitante, codequipo_local, codequipo_visitante'
  const base = () => supabase.from('web_resultados').select(cols).eq('codgrupo', codgrupo)
  // UNIÓN codequipo ∪ nombre (dedup): code casa liga; nombre casa copa y códigos reasignados viejos. Unívoco en el grupo.
  const qs: PromiseLike<{ data: unknown }>[] = []
  if (codequipo != null) qs.push(base().eq('codequipo_local', String(codequipo)), base().eq('codequipo_visitante', String(codequipo)))
  if (nombre) qs.push(base().eq('nombre_local', nombre), base().eq('nombre_visitante', nombre))
  const rs = await Promise.all(qs)
  const seen = new Set<string>(), out: ResRich[] = []
  for (const rr of rs) for (const r of ((rr.data || []) as any[])) {
    const k = String(r.codacta ?? `${r.jornada}|${r.nombre_local}|${r.nombre_visitante}`)   // dedup por acta (única por partido)
    if (seen.has(k)) continue; seen.add(k)
    out.push({ codacta: String(r.codacta ?? ''), jornada: r.jornada, fecha: r.fecha ?? null, ronda_label: r.ronda_label ?? null,
      gl: r.goles_local, gv: r.goles_visitante, nl: r.nombre_local, nv: r.nombre_visitante,
      el: r.escudo_local, ev: r.escudo_visitante, cl: r.codequipo_local, cv: r.codequipo_visitante })
  }
  return out
}

// Cruza partidos jugados con las jornadas reales del equipo (web_resultados) para materializar las
// AUSENCIAS: una jornada que el equipo jugó y el jugador no aparece -> {tipo:'no_jugo'}. Sin este cruce,
// una lesión larga sería invisible. Ver DECISIONES-PENDIENTES.md (D3).
export async function getAmbitoTemporada(cod: string, codtemp: string): Promise<CompAmbito[]> {
  return cacheJugador(async () => {
  const partidos = await getPartidosTemporada(cod, codtemp)
  if (partidos.length === 0) return []

  // Agrupar por codgrupo (una competición).
  const porGrupo = new Map<string, any[]>()
  for (const p of partidos) {
    const g = String(p.codgrupo ?? '')
    if (!porGrupo.has(g)) porGrupo.set(g, [])
    porGrupo.get(g)!.push(p)
  }

  // Actas del jugador en la temporada (todas las competiciones) por fecha: marcan el tramo de cada etapa de liga
  // (desde su primera acta con el equipo hasta la primera con el siguiente) y las jornadas «con su otro equipo».
  const diaDe = (f: unknown) => { const k = claveFecha(null, f); return /^9999/.test(k) ? '' : k }
  const actas: ActaCrono[] = partidos.map((p) => ({ codgrupo: String(p.codgrupo ?? ''), codequipo: p.codequipo != null ? String(p.codequipo) : null, dia: diaDe(p.fecha) }))
  const equipoDeGrupo = new Map<string, string | null>()
  for (const p of partidos) if (!equipoDeGrupo.has(String(p.codgrupo ?? ''))) equipoDeGrupo.set(String(p.codgrupo ?? ''), p.equipo_nombre ?? null)
  // club_grupo de cada etapa (mismo club o clubes vinculados): sus etapas de liga no se recortan entre ellas.
  // Columna NUEVA del pipeline: si no existe (42703) o viene nula, cada etapa es su propio bloque (recorte por fecha).
  const clubGrupoDe = new Map<string, string | null>()
  {
    const { data, error } = await supabase.from('web_jugador_carrera').select('codgrupo, club_grupo')
      .eq('codjugador', cod).eq('codtemporada', codtemp)
    if (error && error.code !== '42703') throw error
    for (const r of (data || []) as any[]) {
      const g = String(r.codgrupo ?? '')
      if (r.club_grupo != null || !clubGrupoDe.has(g)) clubGrupoDe.set(g, r.club_grupo ?? null)
    }
  }

  const comps: CompAmbito[] = []
  for (const [codgrupo, ps] of Array.from(porGrupo.entries())) {
    const nombreEquipo: string | null = ps[0]?.equipo_nombre ?? null
    const codeqEquipo: string | null = ps[0]?.codequipo ?? null
    const nombreComp: string = ps[0]?.competicion ?? 'Competición'
    // Partidos reales del equipo en ese grupo (para las ausencias), con rival/escudo/resultado.
    const teamRows = await resultadosGrupoRich(codeqEquipo, nombreEquipo, codgrupo)
    // Keyed por CODACTA (único por partido), NO por número de jornada: en copa la final y el 1er grupo comparten
    // jornada=1 -> colisionaban (se perdía un partido y se descolocaba el orden). La fecha ISO da el orden real.
    const teamPorActa = new Map<string, ResRich>()
    for (const r of teamRows) if (r.gl != null && r.codacta) teamPorActa.set(r.codacta, r)
    const jugadas = new Map<string, any>()
    for (const p of ps) if (p.codacta) jugadas.set(String(p.codacta), p)
    // Unión de ACTAS del equipo ∪ del jugador. Ausencia = acta que el equipo jugó y el jugador NO (no está en jugadas)
    // -> se preserva la detección de huecos, ahora por partido en vez de por número de jornada.
    const actasEquipo = new Set<string>(Array.from(teamPorActa.keys()).concat(Array.from(jugadas.keys())))
    // claveFecha en vez de un parser DD/MM/AAAA propio. Orden ASCENDENTE, y su centinela (9999-12-31) manda
    // lo que no tiene fecha al final, igual que hacía el '99999999' de antes.
    const fechaDeActa = (a: string) => (jugadas.get(a)?.fecha ?? teamPorActa.get(a)?.fecha) as string | null | undefined

    // Copa/playoff (fam-*): sin tramo, todas las actas del equipo como siempre.
    const tramo = esCopaGrupo(codgrupo) ? null : tramoDeGrupo(actas, codgrupo, bloqueDeGrupo(codgrupo, clubGrupoDe))
    const jornadas: JornadaDatum[] = Array.from(actasEquipo)
      .sort((a, b) => claveFecha(null, fechaDeActa(a)).localeCompare(claveFecha(null, fechaDeActa(b))))   // más antiguo primero
      .flatMap((acta): JornadaDatum[] => {
        const p = jugadas.get(acta)
        if (!p) {
          // Ausencia: rival y resultado desde los resultados del equipo (perspectiva del equipo).
          const r = teamPorActa.get(acta)
          if (!r) return [{ codacta: acta, jornada: 0, estado: { tipo: 'no_jugo' } }]
          const aus = clasificarAusencia(diaDe(r.fecha) || null, tramo, actas, codgrupo, codeqEquipo)
          if (aus.tipo === 'fuera') return []   // antes de llegar al equipo o después de irse
          const local = filaEsLocal({ codequipo_local: r.cl, codequipo_visitante: r.cv, nombre_local: r.nl }, nombreEquipo, codeqEquipo)
          const gf = (local ? r.gl : r.gv) ?? 0, gc = (local ? r.gv : r.gl) ?? 0
          return [{
            codacta: acta, jornada: r.jornada, ronda: r.ronda_label ?? null,
            estado: aus.tipo === 'otro_equipo' ? { tipo: 'otro_equipo', equipo: equipoDeGrupo.get(aus.acta.codgrupo) ?? null } : { tipo: 'no_jugo' },
            rivalNombre: local ? r.nv : r.nl, rivalEscudo: local ? r.ev : r.el,
            resultado: `${gf}-${gc} ${gf > gc ? 'G' : gf < gc ? 'P' : 'E'}`, esLocal: local,
          }]
        }
        const rol = derivarRol(!!p.titular, p.minutos ?? 0, p.rojas ?? 0, p.dobles_amarilla ?? 0)
        return [{
          codacta: acta, jornada: p.jornada, ronda: p.ronda_label ?? null,
          // jugado=false = convocado sin entrar (banquillo): estado propio -> NO barra de valor (no puntúa 0 ni
          // entra en la media/recuento) y distinto de "no convocado" (ausencia). Ver [[partidos-jugados-vs-convocatoria]].
          // Con tarjeta lleva sus puntos (banquillo.v): el gráfico pinta su barra, pero sigue siendo banquillo.
          estado: p.jugado === false ? { tipo: 'banquillo', v: p.puntos ?? null } : { tipo: 'valor', v: p.puntos ?? 0 },
          goles: p.goles ?? 0, amarillas: p.amarillas ?? 0, dobles: p.dobles_amarilla ?? 0,
          rojas: p.rojas ?? 0, gc: p.goles_encajados ?? null, eloDelta: p.elo_delta ?? null, titular: !!p.titular, minutos: p.minutos ?? 0, rol,
          rivalNombre: p.rival_nombre ?? null, rivalEscudo: p.rival_escudo ?? null,
          resultado: p.resultado ?? null, esLocal: p.es_local ?? null,
          suspendido: p.estado_partido === 'suspendido',
          provisional: p.computa === false && p.resultado != null,
        }]
      })
    comps.push({ codgrupo, nombre_comp: nombreComp, jornadas })
  }
  // Liga (más jornadas) primero.
  return comps.sort((a, b) => b.jornadas.length - a.jornadas.length)
    // Tag SOLO jugador:<cod> (NO temporada:), como getPartidosTemporada: hechos de partido del jugador; el
    // temporada:<activa> nocturno los invalidaba en balde y enfriaba la ficha. Rebaremo cubierto por el censo
    // jugador: de `_revalidar.py --temporada <c>`. Clave conserva codtemp (caché por temporada).
  }, ['getAmbitoTemporada', V_PUNTOS, 'copa-acta-fc-prov-tramo-clubgrupo-banqpts', cod, String(codtemp)], cod)   // -banqpts: banquillo.v (puntos de banquillo con tarjeta, 30/12). -prov: marca de provisional (computa). copa-acta-fc: codacta + orden fecha (bugs 1/2) + resultado favor-contra
}

// --- Forma: ventanas de últimas 5 / 10 / temporada sobre los partidos JUGADOS de la temporada ---
// CRONOLOGÍA, NO JORNADA. Estos bloques MEZCLAN competiciones (liga + copa + playoff del jugadoJUGADOS: un convocado sin entrar (jugado=false) tiene `resultado` (el del equipo), pero no lo
// jugó -> no entra en SU racha. Ver web_jugador_partidos.jugado (spec §57/§91.1) y [[partidos-jugados-vs-convocatoria]].
export function racha5DePartidos(partidos: any[]): ChipRacha[] {
  return partidos
    // computa=false = PROVISIONAL (acta abierta): se pinta con su marca, pero no entra en la racha.
    .filter((p) => p.resultado != null && p.jugado !== false && p.computa !== false)
    .sort(cronoAsc)
    .slice(-5)
    .map((p): ChipRacha => {
      const { marcador, signo } = marcadorLocalVisitante(p.resultado, p.es_local)
      // p.jornada aquí es ETIQUETA (se pinta en el chip), no criterio de orden: el orden lo puso cronoAsc.
      return { signo: signo as 'G' | 'E' | 'P', jornada: p.jornada ?? null, marcador, rival: p.rival_nombre ?? null }
    })
    .filter((c) => c.signo === 'G' || c.signo === 'E' || c.signo === 'P')
}

// --- Casa / Fuera de la temporada: PJ, goles, media de puntos ---
// SOLO partidos jugados: un suplente no utilizado (jugado=false) no jugó ni en casa ni fuera, y su 0/null no
// debe entrar en el recuento. Criterio "partidos jugados" de la spec §57; ver [[partidos-jugados-vs-convocatoria]].
export type SplitLocal = { pj: number; goles: number; media: number | null }
export function splitCasaFuera(partidos: any[]): { casa: SplitLocal; fuera: SplitLocal; hayLocal: boolean } {
  const agg = (rows: any[]): SplitLocal => {
    const pts = rows.map((r) => r.puntos).filter((x) => x != null) as number[]
    return { pj: rows.length, goles: rows.reduce((s, r) => s + (r.goles ?? 0), 0), media: pts.length ? pts.reduce((s, x) => s + x, 0) / pts.length : null }
  }
  const jugados = partidos.filter((p) => p.jugado !== false)
  const conLocal = jugados.filter((p) => p.es_local != null)
  return {
    casa: agg(jugados.filter((p) => p.es_local === true)),
    fuera: agg(jugados.filter((p) => p.es_local === false)),
    hayLocal: conLocal.length > 0,
  }
}

// --- Balance del equipo CON él y SIN él (V/E/D). Cruza resultados del equipo con las jornadas jugadas.
// Umbral de publicación: 8 partidos por lado; por debajo -> muestra insuficiente. NUNCA "impacto".
export type Balance = { pg: number; pe: number; pp: number; pj: number }
export async function balanceEquipo(partidos: any[]): Promise<{ con: Balance; sin: Balance; suficiente: boolean }> {
  const zero = (): Balance => ({ pg: 0, pe: 0, pp: 0, pj: 0 })
  const con = zero(), sin = zero()
  // Un grupo/nombre por competición (misma temporada). Cruce por codgrupo.
  const grupos = new Map<string, { nombre: string | null; codequipo: string | null }>()
  const jugadasPorGrupo = new Map<string, Set<number>>()
  for (const p of partidos) {
    const g = String(p.codgrupo ?? '')
    if (!grupos.has(g)) grupos.set(g, { nombre: p.equipo_nombre ?? null, codequipo: p.codequipo ?? null })
    if (!jugadasPorGrupo.has(g)) jugadasPorGrupo.set(g, new Set())
    // SOLO si jugó: un partido de banquillo (jugado=false) es un partido del equipo SIN él en el campo -> "sin",
    // no "con". Ver [[partidos-jugados-vs-convocatoria]].
    if (p.jugado !== false) jugadasPorGrupo.get(g)!.add(p.jornada)
  }
  for (const [g, { nombre, codequipo }] of Array.from(grupos.entries())) {
    if (!nombre && codequipo == null) continue
    const rows = await getResultadosGrupo(codequipo, nombre, g)
    const jugadas = jugadasPorGrupo.get(g)!
    for (const r of rows) {
      if (r.goles_local == null || r.goles_visitante == null) continue
      const local = filaEsLocal(r, nombre, codequipo)
      const gf = (local ? r.goles_local : r.goles_visitante) as number
      const gc = (local ? r.goles_visitante : r.goles_local) as number
      const bucket = jugadas.has(r.jornada) ? con : sin
      bucket.pj++
      if (gf > gc) bucket.pg++
      else if (gf < gc) bucket.pp++
      else bucket.pe++
    }
  }
  return { con, sin, suficiente: con.pj >= 8 && sin.pj >= 8 }
}


// Color de rendimiento por escala. Devuelve la clase de PALETA_TEXTO para un valor y sus cortes.
export function nivelDe(valor: number | null, cortes: readonly [number, number, number, number]): 0 | 1 | 2 | 3 | 4 | null {
  if (valor == null) return null
  return escalon(valor, cortes)
}

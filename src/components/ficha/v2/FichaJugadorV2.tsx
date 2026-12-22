import './ficha.css'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import EscudoBox from '@/components/ficha/v2/EscudoBox'
import { escudoUrl } from '@/lib/supabase'
import NombreEquipo from '@/components/NombreEquipo'
import Sello from '@/components/Sello'
import Pastilla from '@/components/Pastilla'
import EdadBadge from '@/components/ui/EdadBadge'
import { badgeEdadDeEdad } from '@/lib/badgeEdad'
import LigaPastilla from '@/components/LigaPastilla'
import CopasLinea from '@/components/CopasLinea'
import IndicadorLocal from '@/components/IndicadorLocal'
import Trayectoria from '@/components/ficha/Trayectoria'
import EloSparkline from '@/components/ficha/EloSparkline'
import RatingSerie from '@/components/ficha/v2/RatingSerie'
import JsonLd from '@/components/JsonLd'
import CompartirBtn from '@/components/ficha/v2/CompartirBtn'
import NavSpy from '@/components/ficha/v2/NavSpy'
import CompChips from '@/components/ficha/v2/CompChips'
import { faseCompeticion, ordenPorFechaOFase } from '@/lib/competiciones'
import NivelRankings, { type CompRank } from '@/components/ficha/v2/NivelRankings'
import KpiJugador, { type CompKpi } from '@/components/ficha/v2/KpiJugador'
import NivelElo, { type CompPct } from '@/components/ficha/v2/NivelElo'
import { etapaDelElo, percentilDelElo } from '@/lib/eloEtapa'
import CompReset from '@/components/ficha/v2/CompReset'
import RankFila from '@/components/ficha/v2/RankFila'
import Prime from '@/components/ui/Prime'
import { calcPrime } from '@/lib/prime'
import Echo from '@/components/ficha/v2/Echo'
import Jornadas from '@/components/ficha/v2/Jornadas'
import PorComp from '@/components/ficha/v2/PorComp'
import { terceraCifraTemporada } from '@/lib/cifraTemporada'
import { totalesCarrera } from '@/lib/totalesCarrera'
import { porteria, notaPartidosPortero } from '@/lib/porteria'
import {
  Balon, Reloj, Camiseta, CamisetaHueca, TarjetaAmarilla, TarjetaDoble, TarjetaRoja, Guante,
  Estrella, Calendario,
} from '@/components/iconos'
import { getEquipoActualInfo, getGrupoInfo, grupoHref, getCopasPorTemporada } from '@/lib/equipo'
import { graphLd, breadcrumbLd } from '@/lib/jsonld'
import { SITE_URL } from '@/lib/seo'
import {
  tempLabel, jugadorSlug, jugadorHref, curarHitos, HITO_CONFIG, fechaCorta,
  marcadorLocalVisitante, POS_LABEL, companerosActivos, type HitoRow, type CompaneroTop,
} from '@/lib/jugador'
import { nombreCompleto, nombreEquipo } from '@/lib/nombre'
import { CORTES_FIJOS } from '@/lib/escala'
import MatchRow from '@/components/ficha/v2/MatchRow'
import HitoRival from '@/components/ficha/v2/HitoRival'
import { partidoSlug } from '@/lib/partidoSlug'
import Badge11 from '@/components/ui/Badge11'
import SectionHeader from '@/components/ui/SectionHeader'
import PageLayout from '@/components/ui/PageLayout'
import EntityHero from '@/components/ui/EntityHero'
import FormaStrip from '@/components/ui/FormaStrip'
import PlayerAvatar from '@/components/ui/PlayerAvatar'
import { getSueloVivo, getTemporadaEnCurso } from '@/lib/temporadas'
import {
  getJugadorV2, getCarreraV2, getAlertaActual, getAmbitoTemporada, getCortesElo, labelToCod,
  getPartidosTemporada, ventanasForma, racha5DePartidos, splitCasaFuera, balanceEquipo,
  getActuacionesV2, getHitosV2, alertaHumana, getTarjetasTotales, getSancionPendiente, getPartidosPorteria,
  type CarreraRow,
} from '@/lib/jugadorV2'
import { fmtNum } from '@/lib/formato'
import { RETIRADO, rotuloConvocado } from '@/lib/rotulos'

const PAL = ['#f87171', '#94a3b8', '#22a050', '#2ee56b', '#8cf0a2']
function esc(v: number, c: readonly [number, number, number, number]) { if (v < 0) return 0; let n = 1; for (let i = 0; i < 4; i++) if (v >= c[i]) n = i + 1; return n }
const med1 = (v: number) => v.toFixed(1).replace('.', ',')

export default async function FichaJugadorV2({ cod, temporadaLabel }: { cod: string; temporadaLabel: string | null }) {
  const [j, carrera, suelo, tempEnCurso, partidosPorteria] = await Promise.all([getJugadorV2(cod), getCarreraV2(cod), getSueloVivo(), getTemporadaEnCurso(), getPartidosPorteria(cod)])
  if (!j) notFound()

  const rawNombre = j.nombre || ''
  const apellidos = (rawNombre.split(',')[0] || '').trim().toUpperCase()
  const pila = ((rawNombre.split(',')[1] || '').trim() || apellidos).toUpperCase()
  const nombre = nombreCompleto(j.nombre)
  // El avatar del héroe es ya el componente compartido PlayerAvatar (misma pastilla que el XI): gradiente +
  // aro por demarcación + iniciales. Ver más abajo en el render.
  const slug = jugadorSlug(j.codjugador, j.nombre)
  // ¿Portero? Mayoría de partidos jugados de portero (goles_encajados no nulo), todas las competiciones, sobre
  // toda la carrera; cada tarjeta de temporada lo decide sobre su temporada. Ver lib/porteria (respaldo:
  // web_jugador.es_portero si no hay filas de partidos).
  const por = porteria(partidosPorteria, !!j.es_portero)
  const portero = por.portero
  const inactivo = Number(j.codtemporada_ultima) < suelo

  const temporadas = Array.from(new Set(carrera.map((c) => c.codtemporada)))
  const codPedido = labelToCod(temporadaLabel)
  const tempSel = (codPedido && temporadas.includes(codPedido)) ? codPedido : (carrera[0]?.codtemporada ?? null)
  const etapas = carrera.filter((c) => c.codtemporada === tempSel)
  // Aviso disciplinario solo en la temporada en curso; en las cerradas ni se lee (ver alertaHumana).
  const tempAviso = tempSel && Number(tempSel) === tempEnCurso ? Number(tempSel) : null
  // Dos ámbitos distintos, no confundir:
  //  - filaPrincipal (rank_principal): elige la CATEGORÍA contra la que se rankea al jugador (un puesto solo
  //    existe dentro de una población). Manda en los RANKINGS y en la ETIQUETA de categoría (hero + Nivel).
  //    En promoción = la instalada superior; sin promoción = la de más actividad. Fallback a la primera etapa.
  //    orden_temporada NO elige etapa aquí; solo ordena la Trayectoria.
  const filaPrincipal: CarreraRow | undefined = etapas.find((c) => c.rank_principal) ?? etapas[0]
  const categoriaSel = filaPrincipal?.nombre_comp ?? j.categoria_rama ?? null
  //  - etapaDefecto: la que pintan por defecto la cabecera (KPIs), la pastilla de liga, las copas y las jornadas.
  //    Es filaPrincipal salvo un caso: una etapa de 0 PJ del equipo ACTUAL (el pipeline la publica cuando el último
  //    acta, convocado sin jugar, es de otro club) -> manda esa: el jugador ya está allí. SOLO con 0 PJ: con partidos
  //    en los dos, rank_principal y codequipo_actual ya discrepan en ~1.100 fichas (sobre todo filiales A/B que
  //    alternan acta a acta) y llevar el defecto al equipo actual las haría cambiar de equipo cada semana.
  //    rank_principal sigue mandando en los rankings, rotulados «ranking con <equipo>» cuando difiere.
  const etapaActual0 = j.codequipo_actual != null
    ? etapas.find((c) => c.pj === 0 && String(c.codequipo) === String(j.codequipo_actual))
    : undefined
  const etapaDefecto = etapaActual0 ?? filaPrincipal
  const rankingCon = etapaActual0 && filaPrincipal && filaPrincipal !== etapaActual0 ? filaPrincipal.equipo_nombre : null
  //  - El ELO es un valor PROPIO del jugador que evoluciona en el tiempo, NO depende de la categoría: el ELO de
  //    una temporada es el último que registró cronológicamente en ella, cierre en el equipo que sea (= la
  //    ÚLTIMA etapa, orden_temporada máximo). Sus CORTES de color deben venir de la categoría de ESA etapa
  //    (la que aporta el ELO), no de la principal, o coloraríamos p.ej. un ELO de 1ª Aficionada con cortes de
  //    3ª RFEF. Un solo ELO en pantalla (KpiBar y Nivel comparten eloCierre).
  // etapaUltima = la etapa que TERMINÓ más tarde en la temporada (la que aporta el ELO/percentil). Se elige por el
  // comparador canónico ordenando por fecha_fin (el ELO es cronológico -> la etapa que acabó después lleva el ELO
  // vigente; ordenar por fecha_inicio podía dejar arriba una etapa que terminó antes y mostrar un ELO caduco); fase
  // playoff>liga>copa como respaldo si falta fecha_fin. ROBUSTO al orden con que la BD devuelva las filas. NO cambia
  // categoriaSel (rank_principal/etapas[0]). El comparador ordena por `fechaOrden`; aquí es fecha_fin.
  // Solo etapas CON elo_final: una de 0 PJ (categoría nueva, sin partido) no aporta ELO, y elegirla pintaría el ELO
  // anterior con los cortes de la categoría nueva. Sin ninguna con ELO, se cae a todas (comportamiento previo).
  const etapaUltima: CarreraRow | undefined = etapaDelElo(etapas)
  const categoriaElo = etapaUltima?.nombre_comp ?? categoriaSel

  const sum = (f: (c: CarreraRow) => number | null) => etapas.reduce((s, c) => s + (f(c) ?? 0), 0)
  const pj = sum((c) => c.pj), golesT = sum((c) => c.goles), ptsF = sum((c) => c.pts_fantasy)
  const minT = sum((c) => c.minutos), p0Sel = sum((c) => c.porterias_cero)
  const media = pj > 0 ? ptsF / pj : null
  const eloCierre = etapaUltima?.elo_final ?? j.elo_actual ?? null

  const [equipoInfo, cortesElo, alerta, comps, partidosTemp, actuaciones, hitosRaw, grupoInfo, tarjetas, copasPorTempEquipo, sancion] = await Promise.all([
    inactivo ? Promise.resolve({ copas: [], posicionActual: null, retirado: false }) : getEquipoActualInfo(j.codequipo_actual),
    getCortesElo(categoriaElo, tempSel ? Number(tempSel) : null),   // cortes de la categoría que aporta el ELO (última etapa)
    tempAviso != null ? getAlertaActual(cod, tempAviso) : Promise.resolve(null),   // alerta SOLO de la temporada de la ficha: los ciclos no cruzan temporadas
    tempSel ? getAmbitoTemporada(cod, tempSel) : Promise.resolve([]),
    tempSel ? getPartidosTemporada(cod, tempSel) : Promise.resolve([] as any[]),
    getActuacionesV2(cod),
    getHitosV2(cod),
    getGrupoInfo(etapaDefecto?.codgrupo),
    getTarjetasTotales(cod),
    // Copas del EQUIPO de la temporada seleccionada (no la viva) -> la línea de honores del hero sigue el
    // selector, igual que en la ficha de equipo. Team = el de la etapa por defecto de esa temporada.
    getCopasPorTemporada(etapaDefecto?.codequipo ?? j.codequipo_actual),
    getSancionPendiente(cod, tempAviso),   // «Sancionado» solo mientras no la haya cumplido
  ])
  const { posicionActual, retirado: equipoRetirado } = equipoInfo   // `copas` (viva) ya no se usa: el hero muestra las de la temporada seleccionada
  // Equipo actual RETIRADO (web_equipo.retirado): su posicion_actual es el hueco de la última fila, no un puesto.
  // Mismo tratamiento que la ficha de equipo: «Retirado» en lugar de «Nº».
  const puestoTxt = equipoRetirado ? RETIRADO : posicionActual != null ? `${posicionActual}º` : null
  // Honores de copa de la TEMPORADA seleccionada (vacío si el equipo no jugó copa esa temporada -> no se muestra nada).
  const copasSelHero = (tempSel != null ? copasPorTempEquipo[String(tempSel)] : null) ?? []
  // ¿La competición PRINCIPAL de la temporada es copa/playoff? (categoria_nivel NULL / codgrupo fam-*). En ese
  // caso el hero NO pega la posición de liga a la pastilla (en copa no hay clasificación por puntos).
  const esCopaPrincipal = etapaDefecto != null && etapaDefecto.categoria_nivel == null
  const grupoUrl = grupoHref(grupoInfo)
  // FUSIÓN pastilla competición + honor de copa: si la principal es copa y existe un honor de la MISMA
  // familia (mismo slug_comp de web_grupos que el grupo de la etapa, ambos ya de la temporada seleccionada),
  // es la misma competición repetida -> se muestra UNA pastilla con nombre completo + estado. El honor fusionado
  // se saca de CopasLinea (copasResto) para que no salga dos veces. Honor de OTRA familia (jugador de liga con
  // copa) -> no se fusiona y siguen las dos pastillas.
  const famPrincipal = esCopaPrincipal ? (grupoInfo?.slug_comp ?? null) : null
  const idxHonorFusion = famPrincipal != null ? copasSelHero.findIndex((c) => c.slug_familia === famPrincipal) : -1
  const honorFusion = idxHonorFusion >= 0 ? copasSelHero[idxHonorFusion] : null
  const copasResto = honorFusion ? copasSelHero.filter((_, i) => i !== idxHonorFusion) : copasSelHero

  // Reorden de las competiciones (pastillas): la de etapaDefecto primero (la INSTALADA, rank_principal, salvo la
  // etapa de 0 PJ del equipo actual), luego el resto por
  // categoria_nivel ascendente (menor nivel = categoría superior). El orden se COMPARTE con las pastillas y el
  // gráfico de jornadas (CompChips/Jornadas) y con el bloque Nivel, para que el índice de pastilla mapee igual
  // en los tres. Se une a las etapas por codgrupo. Con una sola competición el reorden es trivial (idéntico).
  const etapaPorGrupo = new Map(etapas.map((e) => [String(e.codgrupo), e]))
  const compsOrd = [...comps].sort((a, b) => {
    const ea = etapaPorGrupo.get(String(a.codgrupo)), eb = etapaPorGrupo.get(String(b.codgrupo))
    const pri = (e: CarreraRow | undefined) => (etapaActual0 ? e === etapaActual0 : !!e?.rank_principal)
    const ia = pri(ea), ib = pri(eb)
    if (ia !== ib) return ia ? -1 : 1
    return (ea?.categoria_nivel ?? 99) - (eb?.categoria_nivel ?? 99)
  })
  // Datos por competición para Nivel (mismo orden que las pastillas): rankings de CATEGORÍA/POSICIÓN de cada
  // etapa + sello (pre-renderizado en servidor; el componente cliente elige el de la pastilla activa).
  const compsRank: CompRank[] = compsOrd.map((c) => {
    const e = etapaPorGrupo.get(String(c.codgrupo))
    return {
      nombreComp: c.nombre_comp,
      sello: <Sello nombreComp={c.nombre_comp} size={18} />,
      selloSm: <Sello nombreComp={c.nombre_comp} size={14} />,
      rankCat: e?.rank_categoria_temp ?? null, rankCatTotal: e?.rank_categoria_temp_total ?? null,
      rankPos: e?.rank_posicion_temp ?? null, rankPosTotal: e?.rank_posicion_temp_total ?? null,
    }
  })

  // CABECERA POR ETAPA: chip de equipo y de competición/puesto (con sus honores de copa) de la etapa de cada
  // pastilla. La de etapaDefecto es la de siempre (cabeceraDefecto). Equipo actual -> su chip de siempre (con
  // «Último equipo» si está inactivo); otro equipo -> el de la etapa. Puesto: el del equipo actual como hasta
  // ahora; el de otro equipo solo en la temporada en curso (posicion_actual es de hoy).
  const pillEquipoActual = j.equipo_actual_nombre ? (
    <span className="pill n">
      <EscudoBox escudo={j.escudo_actual} nombre={j.equipo_actual_nombre ?? undefined} size={26} radius={4} />
      {inactivo && <span style={{ color: 'var(--ink-3)' }}>Último equipo · </span>}
      <NombreEquipo codequipo={j.codequipo_actual} nombre={j.equipo_actual_nombre} />
      {inactivo && j.codtemporada_ultima && <span style={{ color: 'var(--ink-3)' }}> ({tempLabel(j.codtemporada_ultima)})</span>}
    </span>
  ) : null
  const esEquipoActual = (e: CarreraRow) => j.codequipo_actual != null && String(e.codequipo) === String(j.codequipo_actual)
  const pillsComp = (e: CarreraRow | undefined, href: string | null, honor: typeof honorFusion, puesto: string | null, honores: typeof copasSelHero) => (<>
    {e?.nombre_comp && (
      <LigaPastilla nombreComp={e.nombre_comp}
        slugFamilia={honor?.slug_familia ?? undefined}
        segments={honor
          ? [e.nombre_comp, honor.estado]   // fusionada: "Copa RFEF Fase Autonómica · En juego · Fase de grupos"
          : [e.nombre_comp, e.grupo_nombre ?? null, e.categoria_nivel == null || inactivo ? null : puesto]}
        href={honor?.href ?? href} muted={inactivo} />
    )}
    {/* Honores de copa de la temporada SELECCIONADA (no la viva). Sin la copa ya fusionada arriba. Vacío ->
        CopasLinea no renderiza. Mismo criterio que la ficha de equipo. */}
    <CopasLinea copas={honores} />
  </>)
  const pillEquipoDe = (e: CarreraRow | undefined) => (!e || esEquipoActual(e) ? pillEquipoActual : (
    <span className="pill n">
      <EscudoBox escudo={e.escudo} nombre={e.equipo_nombre ?? undefined} size={26} radius={4} />
      <NombreEquipo codequipo={e.codequipo} nombre={e.equipo_nombre} temporada={tempLabel(e.codtemporada)} />
    </span>
  ))
  // Sin etapa (temporada sin carrera) o etapa del equipo actual: chip de siempre. Etapa de otro equipo (filial
  // con rank_principal en el primer equipo, temporada pasada): el de esa etapa, coherente con su competición.
  const esTempViva = tempSel != null && tempSel === carrera[0]?.codtemporada
  const puestoDe = async (e: CarreraRow): Promise<string | null> => {
    if (esEquipoActual(e)) return puestoTxt
    if (!esTempViva || e.categoria_nivel == null) return null
    const info = await getEquipoActualInfo(e.codequipo)
    return info.retirado ? RETIRADO : info.posicionActual != null ? `${info.posicionActual}º` : null
  }
  const cabeceraDefecto = <>{pillEquipoDe(etapaDefecto)}{pillsComp(etapaDefecto, grupoUrl, honorFusion, etapaDefecto ? await puestoDe(etapaDefecto) : puestoTxt, copasResto)}</>
  const cabeceras: ReactNode[] = await Promise.all(compsOrd.map(async (c) => {
    const e = etapaPorGrupo.get(String(c.codgrupo))
    if (!e || e === etapaDefecto) return cabeceraDefecto
    const [gi, puesto, copasT] = await Promise.all([getGrupoInfo(e.codgrupo), puestoDe(e), getCopasPorTemporada(e.codequipo)])
    const honores = (tempSel != null ? copasT[String(tempSel)] : null) ?? []
    const fam = e.categoria_nivel == null ? (gi?.slug_comp ?? null) : null
    const iH = fam != null ? honores.findIndex((h) => h.slug_familia === fam) : -1
    return <>{pillEquipoDe(e)}{pillsComp(e, grupoHref(gi), iH >= 0 ? honores[iH] : null, puesto, iH >= 0 ? honores.filter((_, k) => k !== iH) : honores)}</>
  }))

  const cMed = (v: number | null) => (v == null ? '' : PAL[esc(v, CORTES_FIJOS.mediaPartido)])
  const cElo = (v: number | null) => (v == null ? '' : PAL[esc(v, cortesElo)])
  const cPts = (v: number) => PAL[esc(v, CORTES_FIJOS.puntosPartido)]

  // Datos por competición para las superficies REACTIVAS (mismo orden que las pastillas): la cabecera (KpiBar)
  // sigue la etapa seleccionada. Cada etapa trae sus cifras propias (la copa NO se
  // suma con la liga: son competiciones distintas). `kpiFallback` = temporada sin competiciones (sin partidos).
  const compsKpi: CompKpi[] = compsOrd.map((c) => {
    const e = etapaPorGrupo.get(String(c.codgrupo))
    const pjE = e?.pj ?? 0, ptsE = e?.pts_fantasy ?? 0
    return {
      pj: pjE, minutos: e?.minutos ?? 0, goles: e?.goles ?? 0, porterias_cero: e?.porterias_cero ?? 0,
      ptsFantasy: Math.round(ptsE), media: pjE > 0 ? ptsE / pjE : null, mediaColor: cMed(pjE > 0 ? ptsE / pjE : null),
    }
  })
  // Percentil del ELO: de la MISMA etapa que el ELO mostrado (etapaUltima), no de la competición del selector.
  // Antes seguía al selector y con otra competición activa casaba el ELO de una etapa con el percentil de otra.
  const pctElo = percentilDelElo(etapaUltima)
  const nivelPct: CompPct = { ...pctElo, selloSm: pctElo.nombreComp ? <Sello nombreComp={pctElo.nombreComp} size={14} /> : undefined }
  const kpiFallback: CompKpi = { pj, minutos: minT, goles: golesT, porterias_cero: p0Sel, ptsFantasy: Math.round(ptsF), media, mediaColor: cMed(media) }

  // Orden CRONOLÓGICO INVERSO (más reciente primero) por fecha_fin (último partido del jugador en la etapa), con la
  // FASE como respaldo (playoff→liga→copa) si falta. Es el orden canónico del sitio (ordenPorFechaOFase); lo COMPARTEN
  // la sección "Temporadas" y la Trayectoria. Se ordena por fecha_fin, no fecha_inicio: la etapa que terminó después
  // va arriba y coincide con el ELO vigente (fichajes a media temporada, no por arranque de competición). getCarreraV2
  // (orden_temporada) empataba liga/playoff/copa cuando el pipeline deja orden_temporada NULL -> orden arbitrario.
  // Copia aparte: NO altera `carrera`/`etapas`. El comparador ordena por `fechaOrden`; aquí es fecha_fin.
  const carreraOrd = [...carrera].sort((a, b) =>
    String(b.codtemporada).localeCompare(String(a.codtemporada))
    || ordenPorFechaOFase(
      { fechaOrden: a.fecha_fin, fase: faseCompeticion(a.nombre_comp, a.categoria_nivel) },
      { fechaOrden: b.fecha_fin, fase: faseCompeticion(b.nombre_comp, b.categoria_nivel) })
    || (a.orden_temporada ?? 0) - (b.orden_temporada ?? 0))

  // TOTALES de TODAS las competiciones (liga, copa y playoff) desde las etapas de carrera, no desde web_jugador
  // (*_total y temporadas son solo de liga en el pipeline). Cuadran con «Temporadas» y la trayectoria; una ficha
  // solo-copa ya no sale a 0, así que Totales se muestra también ahí (Fernando, 22/12). Ver lib/totalesCarrera.
  const tot = totalesCarrera(carrera)

  const ventanas = ventanasForma(partidosTemp)
  const racha = racha5DePartidos(partidosTemp)
  const split = splitCasaFuera(partidosTemp)
  const balance = await balanceEquipo(partidosTemp)
  // Global del equipo esa temporada = con él + sin él (balanceEquipo reparte TODOS los resultados del
  // equipo en esos dos cubos). Sirve de línea base para ver si con el jugador va mejor o peor.
  const glob = {
    pg: balance.con.pg + balance.sin.pg, pe: balance.con.pe + balance.sin.pe,
    pp: balance.con.pp + balance.sin.pp, pj: balance.con.pj + balance.sin.pj,
  }
  const pcWin = (o: { pg: number; pj: number }) => (o.pj ? Math.round((o.pg / o.pj) * 100) : 0)
  const { curados } = curarHitos(hitosRaw)
  // Solo compañeros activos en la temporada actual o la anterior; se filtra la lista completa y luego se
  // recorta a 6 (el pipeline solo exporta ~5-6, así que puede quedar por debajo de 6: ver companerosActivos).
  const companeros = (await companerosActivos(j.companeros_top || [])).slice(0, 6)
  const compNames = compsOrd.map((c) => c.nombre_comp)   // mismo orden que pastillas/Jornadas -> el subtítulo Echo nombra la comp correcta
  const ligaCod = comps[0]?.codgrupo

  // Percentil de ELO POR TEMPORADA: elo_percentil_temp de la ÚLTIMA etapa (etapaUltima), la misma fila de la
  // que sale el ELO -> coherente con el valor y su coloreado. Antes era web_jugador.elo_percentil (de hoy, en
  // cualquier temporada). Floor y TOPE 99. Batería: min(10, round(pct/10)) -> se llena entera en el tope.
  const eloBig = eloCierre   // Nivel y KpiBar comparten el ELO de la última etapa (un solo ELO en pantalla).
  // Rating F11S de la TEMPORADA seleccionada (reactivo, como ELO/rankings): el punto de rating_serie cuya t es
  // tempSel (misma clave). NO el escalar j.rating_f11s (estático de la última temporada; 999/1201 lo tenían de
  // años atrás). Si esa temporada no tiene rating de aficionados, es null -> el bloque no se pinta.
  const ratingSel = tempSel != null
    ? ((j.rating_serie || []).find((p) => p && String(p.t) === String(tempSel))?.r ?? null)
    : null

  const dorsalesOtros = (j.dorsales_otros || []).filter((d) => d !== j.dorsal_ultimo && d !== j.dorsal_comun)

  // Aviso de colaboración sobre la posición (mismo canal que la ficha actual): sin posición -> se muestra en
  // el hero (el hueco es visible); posición estimada -> al pie, junto a «Corregir datos». Confirmada -> nada
  // (el botón «Corregir datos» ya cubre ese caso). Ver AvisoDato / [slug]/page.tsx.
  const sinPosicion = !j.posicion_pastilla
  const avisoPos = sinPosicion
    ? { pre: '¿Conoces la posición de este jugador?', enlace: 'Dínoslo', post: ' y la añadimos.', asunto: `Posición de ${nombre}` }
    : j.posicion_es_estimada
      ? { pre: 'Esta demarcación es una estimación a partir del dorsal. ¿Sabes cuál es la suya?', enlace: 'Dínoslo', post: '.', asunto: `Posición de ${nombre}` }
      : null
  const avisoHref = avisoPos ? `mailto:futbol11stats@gmail.com?subject=${encodeURIComponent(avisoPos.asunto)}` : ''
  const avisoNode = avisoPos ? (
    <p className="aviso-pos">{avisoPos.pre}{' '}<a href={avisoHref}>{avisoPos.enlace}</a>{avisoPos.post}</p>
  ) : null

  const cuentaTemp = new Map<string, number>()
  for (const c of carrera) cuentaTemp.set(c.codtemporada, (cuentaTemp.get(c.codtemporada) ?? 0) + 1)

  const tempTxt = tempSel ? tempLabel(tempSel) : ''
  const aviso = alertaHumana(alerta, sancion, { ficha: tempSel ? Number(tempSel) : null, enCurso: tempEnCurso })

  // Orden EXACTO de aparición en el DOM: primero el aside (Nivel, Totales, Compañeros), luego el main.
  // `aside:true` -> el scroll-spy las ignora en desktop (columna sticky, siempre visible). Ver NavSpy.
  const secciones = ([
    { id: 's-nivel', label: 'Nivel', aside: true },
    { id: 's-totales', label: 'Totales', aside: true },   // todas las competiciones (también en solo-copa)
    companeros.length ? { id: 's-mates', label: 'Compañeros', aside: true } : null,
    comps.length ? { id: 's-jornadas', label: 'Jornadas' } : null,
    partidosTemp.length ? { id: 's-forma', label: 'Rendimiento' } : null,
    partidosTemp.length ? { id: 's-analisis', label: 'Análisis' } : null,
    carrera.length ? { id: 's-temporadas', label: 'Temporadas' } : null,
    carrera.length ? { id: 's-trayectoria', label: 'Trayectoria' } : null,
    actuaciones.length ? { id: 's-partidos', label: 'Partidos' } : null,
    curados.length ? { id: 's-hitos', label: 'Hitos' } : null,
  ].filter(Boolean)) as { id: string; label: string; aside?: boolean }[]

  const crumbs = [
    { name: 'Inicio', url: `${SITE_URL}/` },
    { name: 'Jugadores', url: `${SITE_URL}/madrid/aficionados` },
    { name: nombre, url: `${SITE_URL}/madrid/jugador/${slug}` },
  ]

  // --- helpers de render ---
  const filaBalance = (t: string, sub: string, o: { pg: number; pe: number; pp: number; pj: number }, hi: boolean) => {
    const pc = o.pj ? Math.round((o.pg / o.pj) * 100) : 0
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '9px 0', borderTop: '1px solid var(--line-2)' }}>
        <div style={{ width: 58, flex: 'none' }}>
          <div className="num" style={{ fontSize: 'var(--t-sm)', color: hi ? 'var(--e4)' : 'var(--ink-3)' }}>{t}</div>
          <div style={{ fontSize: 'var(--t-micro)', color: 'var(--ink-3)', marginTop: 1 }}>{sub}</div>
        </div>
        <div style={{ flex: 1, display: 'flex', height: 20, borderRadius: 5, overflow: 'hidden', gap: 2 }}>
          {o.pg > 0 && <span style={{ flex: o.pg, background: 'var(--e3)', opacity: hi ? 1 : .45 }} />}
          {o.pe > 0 && <span style={{ flex: o.pe, background: 'var(--e1)', opacity: hi ? 1 : .45 }} />}
          {o.pp > 0 && <span style={{ flex: o.pp, background: 'var(--e0)', opacity: hi ? 1 : .45 }} />}
        </div>
        <div className="num" style={{ width: 44, textAlign: 'right', fontSize: 'var(--n-md)', color: hi ? 'var(--e3)' : 'var(--ink-3)' }}>{pc}%</div>
      </div>
    )
  }

  // Fila de ranking con el mismo tratamiento que el ELO: icono del sitio + nº + barra de percentil.
  const badge11 = <Badge11 />

  // 3ª casilla: goles (jugador de campo) o porterías a cero (portero). Portero = mayoría de partidos jugados de
  // portero (lib/porteria), NO la mera existencia de goles_encajados: un jugador de campo que actuó de portero de
  // emergencia alguna vez tiene ese dato y NO pasa por portero (lleva la nota «N partidos de portero»).
  const golesTile: [ReactNode, string, string] = portero
    ? [<Guante size={13} key="i" />, fmtNum(tot.porteriasCero), 'P. a cero']
    : [<Balon size={13} key="i" />, fmtNum(tot.goles), 'Goles']
  // Dos filas por naturaleza del dato: arriba PARTICIPACIÓN (PJ·Min·Titular·Supl.), abajo EVENTOS
  // (Goles/P.a0 · TA · 2TA · TR). TA · 2TA · TR son DISJUNTAS (amarilla simple / doble amarilla / roja
  // directa) desde web_jugador_partidos, que las separa a nivel de evento. Ver getTarjetasTotales.
  const totales: Array<[ReactNode, string, string]> = [
    [null, fmtNum(tot.pj), 'PJ'],
    [<Reloj size={13} key="i" />, fmtNum(tot.minutos), 'Min'],
    [<Camiseta size={13} key="i" />, fmtNum(tot.titular), 'Titular'],
    [<CamisetaHueca size={13} key="i" />, fmtNum(tot.suplente), 'Supl.'],
    golesTile,
    [<span style={{ color: 'var(--card-y)', display: 'flex' }} key="i"><TarjetaAmarilla size={11} /></span>, fmtNum(tarjetas.amarillas), 'TA'],
    [<span style={{ color: 'var(--card-y)', display: 'flex' }} key="i"><TarjetaDoble size={12} /></span>, fmtNum(tarjetas.dobles), '2TA'],
    [<span style={{ color: 'var(--card-r)', display: 'flex' }} key="i"><TarjetaRoja size={11} /></span>, fmtNum(tarjetas.rojas), 'TR'],
  ]
  // Totales de carrera que no caben en la parrilla principal (participación/eventos): recuento de temporadas
  // y, para porteros, goles encajados y GC por partido. Van en una segunda parrilla con tantas columnas como
  // fichas, así siempre queda una fila completa. Ver ficha actual (Totales de [slug]/page.tsx).
  // Encajados y GC/partido: solo de sus partidos de portero (web_jugador_partidos). Sin filas de partidos (respaldo),
  // las etapas de carrera con encajados (una etapa nula = jugó de campo).
  const encT = por.pj > 0 ? por.encajados : tot.golesEncajados
  const gcT = por.pj > 0 ? por.gcPorPartido : tot.gcPorPartido
  const gc = gcT != null ? med1(gcT) : '—'
  const extras: Array<[ReactNode, string, string]> = []
  if (portero) {
    extras.push([<span style={{ color: 'var(--e0)', display: 'flex' }} key="i"><Balon size={13} /></span>, fmtNum(encT), 'Goles enc.'])   // balón rojo de goles en contra, como en las tarjetas de temporada
    extras.push([<Guante size={13} key="i" />, gc, 'GC/partido'])
  }
  extras.push([<Calendario size={13} key="i" />, fmtNum(tot.temporadas), 'Temporadas'])


  return (
    <div className="fjv2">
      <CompReset dep={j.codjugador} />
      <JsonLd data={graphLd(breadcrumbLd(crumbs))} />
      {/* 1 · HERO */}
      <EntityHero
        shareTitulo={`${nombre} · Fútbol11Stats`}
        visual={<PlayerAvatar nombre={j.nombre} pos={j.posicion_pastilla} className="avatar">{j.dorsal_ultimo != null && <div className="dorsal">{j.dorsal_ultimo}</div>}</PlayerAvatar>}
        title={
          <h1 className="hero-name">
            <span className="first">{pila}</span>
            <span className="last">{apellidos}</span>
          </h1>
        }
        pills={<>
          <Pastilla pos={j.posicion_pastilla} estimada={!!j.posicion_es_estimada} />
          {/* Badge de categoría de edad de HOY (identidad ACTUAL), coherente con la edad viva de al lado — NO por
              temporada: un "Juvenil" de hace años junto a "21 años" se contradiría. El badge por temporada es
              cosa del REGISTRO histórico (fila de plantilla del equipo), no de la identidad. */}
          <EdadBadge badge={badgeEdadDeEdad(j.edad)} />
          {j.edad != null && <span className="pill n">{j.anio_nacimiento != null ? `${j.anio_nacimiento} · ${j.edad} años` : `${j.edad} años`}</span>}
          {/* Chip de equipo + competición/puesto + honores: siguen a la etapa del selector (PorComp). Por defecto,
              la etapaDefecto; sin competiciones, la cabecera de siempre. */}
          <PorComp nodos={cabeceras} fallback={cabeceraDefecto} />
        </>}
      >
        {aviso && (
          <div className="alert">
            <span style={{ color: aviso.tarjeta === 'roja' ? 'var(--card-r)' : 'var(--card-y)', display: 'flex' }}>
              {aviso.tarjeta === 'roja' ? <TarjetaRoja size={13} /> : aviso.tarjeta === 'doble' ? <TarjetaDoble size={14} /> : <TarjetaAmarilla size={13} />}
            </span>
            <span dangerouslySetInnerHTML={{ __html: aviso.html }} />
          </div>
        )}
        {/* Sin posición: el aviso se queda en el hero, donde el hueco es visible (los demás casos bajan al pie). */}
        {sinPosicion && avisoNode}
      </EntityHero>

      {carrera.length === 0 ? (
        /* Incidente temporal (re-export del pipeline): sin carrera no hay temporada ni gráfico, aunque el
           jugador existe en web_jugador. Aviso CONDICIONAL AL DATO -> desaparece solo al repoblarse la
           tabla, sin bandera manual que haya que acordarse de quitar. */
        <div className="aviso-datos">Estamos actualizando los datos históricos de este jugador. Vuelve en un rato.</div>
      ) : (<>
      {/* 2 · KPIs — cabecera REACTIVA: las cifras (PJ/Min/Goles·P.a0/Pts F./Media) siguen la competición del
          selector (compStore); cada etapa trae las suyas y la copa no se suma con la liga. El ELO NO cambia
          (valor del jugador al cierre de la temporada = última etapa), coloreado con los cortes de su categoría. */}
      <KpiJugador comps={compsKpi} fallback={kpiFallback} portero={portero}
        elo={eloCierre != null ? Math.round(eloCierre) : null} eloColor={cElo(eloCierre)} />

      {/* SCOPE */}
      <div className="scope">
        <div className="scope-lbl">Temporada</div>
        <div className="track"><div className="rail">
          {temporadas.map((t) => (
            <Link key={t} href={`/madrid/jugador/${slug}/${tempLabel(t)}`} rel="nofollow" className={t === tempSel ? 'on' : ''}>{tempLabel(t)}</Link>
          ))}
        </div></div>
        {comps.length > 0 && <>
          <div className="scope-lbl" style={{ paddingTop: 11 }}>Competición</div>
          <div className="track"><div className="rail"><CompChips comps={compsOrd.map((c) => { const e = etapaPorGrupo.get(String(c.codgrupo)); return { label: c.nombre_comp, count: c.jornadas.length, sello: <Sello nombreComp={c.nombre_comp} size={18} />, fase: faseCompeticion(c.nombre_comp, e?.categoria_nivel), fechaOrden: e?.fecha_fin ?? null } })} /></div></div>
        </>}
        <div className="scope-note">Las secciones marcadas «Todas las temporadas» no dependen de esta selección.</div>
      </div>

      {/* NAV */}
      <NavSpy secciones={secciones} />

      <PageLayout>
        <PageLayout.Aside>
          {/* NIVEL */}
          <section id="s-nivel">
            {/* Rankings y etiqueta de categoría: de la fila rank_principal de la TEMPORADA seleccionada
                (rank_*_temp, no el snapshot de web_jugador) -> cambian con el selector. ELO: el de la ÚLTIMA
                etapa de la temporada (eloCierre; valor propio del jugador, mismo que la KpiBar), coloreado con
                los cortes de SU categoría (categoriaElo). El percentil, de esa MISMA etapa (elo_percentil_temp).
                El subtítulo indica la temporada. */}
            <SectionHeader title="Nivel" scope={tempTxt ? `en ${tempTxt}` : 'Situación actual'} />
            <div className="box">
              {/* ELO + percentil de la MISMA etapa (etapaUltima: cierre de la temporada); no cambian con el
                  selector. El techo histórico (máx) va entre el ELO y la batería. */}
              <NivelElo elo={eloBig != null ? Math.round(eloBig) : null} eloColor={cElo(eloBig)} comp={nivelPct}
                maxLbl={j.elo_max != null
                  ? <div className="elo-max">máx {fmtNum(Math.round(j.elo_max))}{j.temporada_elo_max ? ` · ${tempLabel(j.temporada_elo_max)}` : ''}</div>
                  : null} />
              {/* Evolución del ELO (cierre por temporada) — mismo sparkline que la ficha actual (Medidores). */}
              <EloSparkline serie={j.elo_serie || []} className="w-full h-9 mt-3" />
              {/* PRIME — dónde está dentro de SU horquilla histórica de ELO. Se deriva al pintar, nunca se
                  guarda (lib/prime.ts). Null → no se pinta nada, igual que el Rating.
                  USA eloBig (el ELO de la temporada SELECCIONADA), no elo_actual, para que el bloque entero
                  siga contando lo mismo: con una temporada vieja elegida, elo_actual mezclaría el ELO de hoy
                  con un gráfico de entonces — el bug que la ficha de EQUIPO ya documenta ("NUNCA elo_actual,
                  que es GLOBAL"). En la temporada viva, eloBig ES el ELO actual. La horquilla (mín/máx) sí es
                  de carrera siempre: es el recorrido completo contra el que se mide. */}
              {(() => {
                const pct = calcPrime(eloBig, j.elo_min, j.elo_max, j.elo_curva_n)
                if (pct == null) return null
                return (
                  <div className="prime-row">
                    <span className="prime-k">Prime</span>
                    <Prime pct={pct} px={9} decorativo />
                    <span style={{
                      marginLeft: 'auto', fontFamily: "var(--font-display), 'Barlow Condensed', sans-serif",
                      fontSize: 46, fontWeight: 700, lineHeight: 1, fontVariantNumeric: 'tabular-nums',
                    }}>{Math.round(pct)}%</span>
                  </div>
                )
              })()}
              {/* Rating F11S de la TEMPORADA seleccionada, REACTIVO como el resto de la ficha: sale de
                  rating_serie[tempSel], no del escalar estático rating_f11s. Percentil contra TODA la rama de
                  aficionados madrileña (escala única fijada por el pipeline a rama='aficionados', NO por categoría
                  ni "3ª RFEF"; ver memoria rating-apertura-copy-preparado). Se oculta si esa temporada no tiene
                  rating -> mismo criterio que ELO/rankings sin dato. Copy Opción C: nombre + tooltip, como el ELO. */}
              {ratingSel != null && (() => {
                const r = ratingSel
                const cR = r >= 66 ? 'var(--e3)' : r >= 40 ? 'var(--e2)' : 'var(--e1)'
                return (
                  <div className="rating-f11s">
                    <div className="rf-top">
                      <div className="cap" title="Compara jugadores del fútbol aficionado madrileño. 100 es el mejor.">Rating F11S <span className="rf-beta">beta</span></div>
                      <div className="rf-v" style={{ color: cR }}>{r}<span className="rf-100">/100</span></div>
                    </div>
                    <div className="batt">{Array.from({ length: 10 }).map((_, i) => <i key={i} style={i < Math.round(r / 10) ? { background: cR } : undefined} />)}</div>
                  </div>
                )
              })()}
              {/* Trayectoria SECUNDARIA del rating por temporada (bloque propio, bien rotulado). Se auto-oculta si
                  rating_serie es null/vacío. Eje cronológico con huecos visibles (ver RatingSerie). */}
              <RatingSerie serie={j.rating_serie} />
              <div style={{ marginTop: 13 }}>
                {/* Los rankings son de la fila rank_principal; si la cabecera sigue a otra etapa (0 PJ del equipo
                    actual), se dice con qué equipo es el ranking. */}
                {rankingCon && <div className="cap rank-con">Ranking con {nombreEquipo(rankingCon)}</div>}
                {/* Cada ranking con su icono: badge (11) F11S, Sello de competición, Pastilla de posición. */}
                {/* General: agregado sobre el total fantasy de la temporada (rank_general_season, fila
                    rank_principal). NO sigue la pastilla. Categoría/posición: SÍ la siguen (cliente). */}
                <RankFila insignia={badge11} label="Fútbol11Stats" sub="Madrid" rank={filaPrincipal?.rank_general_season ?? null} total={filaPrincipal?.rank_general_season_total ?? null} />
                {/* Categoría + posición (cliente, siguen la pastilla). Categoría sale casi siempre; posición ya
                    puede faltar. Van antes que las de edad. */}
                <NivelRankings comps={compsRank}
                  posInsignia={<Pastilla pos={j.posicion_pastilla} estimada={!!j.posicion_es_estimada} size="mini" />}
                  posLabel={j.posicion_pastilla ? (POS_LABEL[j.posicion_pastilla] || j.posicion_pastilla) : 'Posición'} />
                {/* Rankings por FRANJA DE EDAD al FINAL: son OPCIONALES (el jugador cae en SUB-23 (19-22) o en
                    JUVENIL (<=18), nunca en ambos; RankFila se oculta si el rank es null). Las opcionales van a la
                    cola para que el bloque tenga forma CONSTANTE entre fichas: arriba lo que sale siempre
                    (general + categoría), luego posición, y por último la de edad. Mismo badge 11: misma métrica. */}
                <RankFila insignia={badge11} label="Sub-23" sub="Madrid" rank={filaPrincipal?.rank_sub23_season ?? null} total={filaPrincipal?.rank_sub23_season_total ?? null} />
                <RankFila insignia={badge11} label="Juvenil" sub="Madrid" rank={filaPrincipal?.rank_juvenil_season ?? null} total={filaPrincipal?.rank_juvenil_season_total ?? null} />
              </div>
              {/* Aclara el criterio: rankings por PUNTOS FANTASY de la temporada seleccionada (rank_*_temp de la
                  fila principal), no de toda la carrera. Distinto del percentil de arriba, que mide ELO.
                  Segunda frase: general/Sub-23/Juvenil MEZCLAN categorías y el pipeline los ordena por puntos ×
                  factor de nivel (los puntos mostrados no cambian). Pie y no tooltip: en 390 px no hay hover. Solo
                  si se pinta alguno de los tres (RankFila se oculta con rank null). Categoría y posición no ponderan. */}
              <p className="rank-note">Por puntos fantasy de la temporada.{
                (filaPrincipal?.rank_general_season ?? filaPrincipal?.rank_sub23_season ?? filaPrincipal?.rank_juvenil_season) != null
                  && ' El puesto general, Sub-23 y Juvenil pondera el nivel de cada categoría.'}</p>
            </div>
          </section>

          {/* TOTALES — todas las competiciones, desde las etapas de carrera (lib/totalesCarrera). Sale también en
              las fichas solo-copa: ya no son ceros. */}
          <section id="s-totales">
            <SectionHeader title="Totales" scope="Todas las temporadas" />
            <div className="totales">
              {totales.map(([ic, v, k], i) => (
                <div className="tot" key={i}><div className="t-i">{ic}</div><div className="t-v">{v}</div><div className="t-k">{k}</div></div>
              ))}
            </div>
            {/* #3 Temporadas + #5 (portero) Goles enc./GC por partido: segunda parrilla ajustada al nº de fichas. */}
            {extras.length > 0 && (
              <div className="totales tot-extra" style={{ gridTemplateColumns: `repeat(${extras.length}, 1fr)` }}>
                {extras.map(([ic, v, k], i) => (
                  <div className="tot" key={i}><div className="t-i">{ic}</div><div className="t-v">{v}</div><div className="t-k">{k}</div></div>
                ))}
              </div>
            )}
            {/* De campo con algún partido de portero: se anota cuántos. */}
            {!portero && por.pjPortero > 0 && <p className="tot-badge">{notaPartidosPortero(por.pjPortero)}</p>}
            {/* #4 Cobertura de la trayectoria: completa (todo su historial) o desde 2021-22 (inicio del dato). */}
            {j.trayectoria_completa != null && (
              j.trayectoria_completa
                ? <p className="tot-badge ok"><Estrella size={13} /> Trayectoria completa</p>
                : <p className="tot-badge">Datos desde 2021-22</p>
            )}
            {/* #12 Dorsal: último / habitual / otros como tiles (antes era una línea de texto comprimida). */}
            {(j.dorsal_ultimo != null || j.dorsal_comun != null || dorsalesOtros.length > 0) && (
              <div className="dorsal-blk">
                <div className="cap dorsal-cap">Dorsal</div>
                <div className="dorsal-tiles">
                  {j.dorsal_ultimo != null && (
                    <div className="dt"><div className="dt-v">{j.dorsal_ultimo}</div><div className="dt-k">Último</div></div>
                  )}
                  {j.dorsal_comun != null && j.dorsal_comun !== j.dorsal_ultimo && (
                    <div className="dt"><div className="dt-v mut">{j.dorsal_comun}</div><div className="dt-k">Habitual</div></div>
                  )}
                  {dorsalesOtros.length > 0 && (
                    <div className="dt otros"><div className="dt-v sm">{dorsalesOtros.join(', ')}</div><div className="dt-k">Otros</div></div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* COMPAÑEROS */}
          {companeros.length > 0 && (
            <section id="s-mates">
              {/* slice(0,6) preparado para dos filas de tres, pero web_jugador.companeros_top viene con
                  exactamente 5 desde el pipeline: el subtítulo refleja el nº real y saldrá 6 solo.
                  El orden por ELO lo pone companerosActivos() (el payload llega en orden estable por
                  codjugador y sin ELO, para que no se re-suba la ficha cada noche). */}
              <SectionHeader title="Ha jugado con" sub={`top ${companeros.length} por ELO`} />
              <div className="track"><div className="rail">
                {companeros.map((c: CompaneroTop) => {
                  const nm = nombreCompleto(c.nombre)
                  const mi = nm.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
                  return (
                    <Link key={c.codjugador} href={jugadorHref(c.codjugador, c.nombre)} className="mate">
                      {/* El escudo representa al COMPAÑERO (persona): alt/title = "{jugador} en {equipo}". */}
                      {escudoUrl(c.escudo_actual) ? <EscudoBox escudo={c.escudo_actual} nombre={c.equipo_actual ?? undefined} altText={`${nm}${c.equipo_actual ? ` en ${c.equipo_actual}` : ''}`} size={46} radius={9} /> : <div className="m-av">{mi}</div>}
                      <div className="m-n">{nm}</div>
                      <div className="m-e" style={{ color: cElo(c.elo ?? null) }}>ELO {c.elo != null ? fmtNum(Math.round(c.elo)) : '—'}</div>
                    </Link>
                  )
                })}
              </div></div>
            </section>
          )}
        </PageLayout.Aside>

        <PageLayout.Main>
          {/* JORNADAS */}
          <section id="s-jornadas">
            <SectionHeader title="Puntos y ELO por jornada" sub={<Echo temporada={tempTxt} comps={compNames} />} />
            {comps.length > 0
              ? <Jornadas comps={compsOrd} cortes={CORTES_FIJOS.puntosPartido} />
              : <p style={{ padding: '0 var(--pad)', color: 'var(--ink-3)', fontSize: 'var(--t-sm)' }}>Sin partidos en esta temporada.</p>}
          </section>

          {/* RENDIMIENTO — media de puntos por partido (ventanas) + FORMA (últimos 5). Nomenclatura única:
              "Forma" = últimos 5 (G/E/P); "Racha" = hito de continuidad. */}
          <section id="s-forma">
            <SectionHeader title="Rendimiento" sub="media de puntos por partido" />
            <div className="windows">
              {ventanas.map((v) => {
                const d = v.delta
                const ds = d == null ? '—' : `${d > 0 ? '+' : ''}${med1(d)}`
                return (
                  <div className="win" key={v.label}>
                    <div className="w-k">{v.label}</div>
                    <div className="w-v" style={{ color: cMed(v.media) }}>{v.media != null ? med1(v.media) : '—'}</div>
                    <div className="w-s">{ds}</div>
                  </div>
                )
              })}
            </div>
            <div style={{ padding: '12px var(--pad) 2px', display: 'flex', gap: 5, alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ fontSize: 'var(--t-cap)', color: 'var(--ink-3)', marginRight: 5 }}>Forma</span>
              <FormaStrip
                items={racha.map((r) => r.signo)}
                titles={racha.map((r) => `${r.jornada != null ? `J${r.jornada} · ` : ''}${r.marcador ?? ''}${r.rival ? ` vs ${r.rival}` : ''}`.trim() || undefined)}
                size={22}
              />
            </div>
          </section>

          {/* ANÁLISIS */}
          <section id="s-analisis">
            <SectionHeader title="Análisis" sub={<Echo temporada={tempTxt} comps={compNames} />} />
            <div className="box">
              <div className="cap" style={{ marginBottom: 5 }}>Balance del equipo</div>
              {/* Línea base (Global) + con él, y sin él cuando hay contraparte suficiente (>=8 por lado).
                  Comparar con la global dice si el equipo va mejor o peor con el jugador. */}
              {filaBalance('Global', `${glob.pj} partidos`, glob, false)}
              {filaBalance('Con él', `${balance.con.pj} partidos`, balance.con, true)}
              {balance.suficiente && filaBalance('Sin él', `${balance.sin.pj} partidos`, balance.sin, false)}
              <div className="bal-note">
                {balance.suficiente
                  ? <><b>{pcWin(balance.con)} %</b> de victorias con él y <b>{pcWin(balance.sin)} %</b> sin él · media del equipo <b>{pcWin(glob)} %</b>.</>
                  : <><b>{pcWin(balance.con)} %</b> de victorias con él · media del equipo <b>{pcWin(glob)} %</b>.</>}
              </div>
            </div>
            {split.hayLocal && (
              <div className="windows" style={{ gridTemplateColumns: '1fr 1fr' }}>
                {([['Casa', split.casa], ['Fuera', split.fuera]] as const).map(([k, s]) => (
                  <div className="win" key={k}>
                    <div className="w-k" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                      <IndicadorLocal esLocal={k === 'Casa'} />{k}
                    </div>
                    <div className="w-v" style={{ color: cMed(s.media) }}>{s.media != null ? med1(s.media) : '—'}</div>
                    <div className="w-s">{s.pj} PJ · {s.goles} goles</div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* TEMPORADAS */}
          <section id="s-temporadas">
            <SectionHeader title="Temporadas" scope="Todas las temporadas" />
            <div className="track"><div className="rail" id="seasons">
              {carreraOrd.map((c, i) => {
                const compartida = (cuentaTemp.get(c.codtemporada) ?? 0) > 1
                const conv = rotuloConvocado(c)   // etapa de 0 PJ: sin media (aunque el pipeline publique 0), rótulo de convocatoria
                const mediaC = conv ? null : c.media_fantasy
                // Portero de ESA temporada (mayoría de sus partidos de esa temporada): goles encajados; si no, goles y,
                // si en esta etapa tuvo alguno de portero, la nota «N partidos de portero».
                const porteroT = por.porteroTemporada(c.codtemporada)
                const cifra3 = terceraCifraTemporada(c, porteroT)
                const nPorEtapa = porteroT ? 0 : por.pjPorteroEtapa(c.codtemporada, c.codgrupo, c.codequipo)
                return (
                  <div className="season" key={`${c.codtemporada}-${c.codequipo}-${i}`}>
                    <div className="accent" style={{ background: cMed(mediaC) || 'var(--line)' }} />
                    {compartida && <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, background: 'var(--amber)', opacity: .7 }} />}
                    <div className="s-top">
                      <EscudoBox escudo={c.escudo} nombre={c.equipo_nombre ?? undefined} size={22} radius={3} />
                      <div className="s-yr">{tempLabel(c.codtemporada)}</div>
                    </div>
                    <div className="s-cat">
                      <span className="pill n" style={{ maxWidth: '100%', overflow: 'hidden' }}>
                        {c.nombre_comp ? <Sello nombreComp={c.nombre_comp} size={14} /> : null}
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.nombre_comp}{c.grupo_nombre ? ` · ${c.grupo_nombre}` : ''}</span>
                      </span>
                    </div>
                    <div className="s-duo">
                      <div><div className="d-v" style={{ color: cMed(mediaC) }}>{mediaC != null ? med1(mediaC) : '—'}</div><div className="d-k">MEDIA PF</div></div>
                      <div><div className="d-v" style={{ color: cElo(c.elo_final) }}>{c.elo_final != null ? fmtNum(Math.round(c.elo_final)) : '—'}</div><div className="d-k">ELO</div></div>
                    </div>
                    <div className="s-stats">
                      <div><b>{fmtNum(c.pj)}</b>PJ</div><div><b>{fmtNum(c.minutos)}</b>MIN</div>
                      <div>
                        <b style={cifra3.enContra ? { display: 'flex', alignItems: 'center', gap: 3 } : undefined}>
                          {cifra3.enContra && <span style={{ color: 'var(--e0)', display: 'inline-flex' }}><Balon size={12} /></span>}
                          {fmtNum(cifra3.valor)}
                        </b>{cifra3.etiqueta}
                      </div>
                    </div>
                    {conv && <div className="s-conv">{conv}</div>}
                    {nPorEtapa > 0 && <div className="s-conv">{notaPartidosPortero(nPorEtapa)}</div>}
                  </div>
                )
              })}
            </div></div>
          </section>

          {/* TRAYECTORIA (todas las temporadas) — componente real del sitio (acordeón por etapa; al desplegar
              muestra TODOS los partidos de esa etapa, liga y copa, no solo liga) */}
          {carrera.length > 0 && (
            <section id="s-trayectoria">
              <SectionHeader title="Trayectoria" scope="Todas las temporadas" />
              <div style={{ padding: '0 var(--pad)' }}>
                <Trayectoria carrera={carreraOrd} portero={portero} codjugador={j.codjugador} railWrap />
                {/* #7 Reparto titular/suplente y minutos de la carrera, todas las competiciones (mismos totales que Totales). */}
                {tot.pj > 0 && (
                  <p className="tray-note">
                    <b>{fmtNum(tot.titular + tot.suplente)}</b> PJ · <b>{fmtNum(tot.titular)}</b> como titular · <b>{fmtNum(tot.suplente)}</b> como suplente
                    {portero ? '' : <> · <b>{fmtNum(tot.minutos)}</b> minutos</>}
                  </p>
                )}
              </div>
            </section>
          )}

          {/* MEJORES ACTUACIONES */}
          <section id="s-partidos">
            <SectionHeader title="Mejores actuaciones" scope="Todas las temporadas" />
            <div>
              {actuaciones.slice(0, 3).map((a: any, i: number) => {
                const { marcador, signo } = marcadorLocalVisitante(a.resultado, a.es_local)
                // Enlace a la ficha del PARTIDO (antes iba al equipo rival). local/visitante según de qué lado jugó.
                const local = a.es_local ? a.equipo_nombre : a.rival_nombre
                const visitante = a.es_local ? a.rival_nombre : a.equipo_nombre
                // Referencia: fecha con AÑO · jornada ("21 sep 2025 · J2"). El año de la fecha ya ubica la
                // temporada, así que NO se repite el rótulo de temporada (era redundante con el año).
                const jlbl = a.ronda_label || (a.jornada != null ? `J${a.jornada}` : '')
                return (
                  <MatchRow key={i}
                    marcador={marcador} signo={(signo || null) as 'G' | 'E' | 'P' | null}
                    propioNombre={a.equipo_nombre} propioEscudo={a.escudo} propioCod={a.codequipo}
                    rivalEscudo={a.rival_escudo} rivalNombre={a.rival_nombre} rivalCod={a.rival_cod} esLocal={a.es_local}
                    fecha={a.fecha}
                    etiqueta={jlbl || undefined}
                    goles={a.goles ?? 0}
                    pts={a.pts != null ? Math.round(a.pts) : null} ptsBg={a.pts != null ? cPts(Math.round(a.pts)) : undefined}
                    provisional={!!a.provisional}
                    href={a.codacta ? `/madrid/partido/${partidoSlug(a.codacta, local, visitante)}` : null}
                  />
                )
              })}
            </div>
          </section>

          {/* HITOS */}
          <section id="s-hitos" style={{ borderBottom: 0 }}>
            <SectionHeader title="Hitos" scope="Todas las temporadas" />
            <div>
              {curados.slice(0, 8).map((h: HitoRow, i: number) => {
                const cfg = HITO_CONFIG[h.tipo_hito]
                const texto = cfg ? cfg.label(h) : h.tipo_hito
                const anio = (h.fecha || '').match(/(\d{4})$/)?.[1]
                const edad = anio && j.anio_nacimiento ? Number(anio) - j.anio_nacimiento : null
                return (
                  <div className="hito" key={i}>
                    <div className="h-dot" />
                    <div>
                      <div className="h-t">{texto}{h.rival_cod != null && <HitoRival cod={h.rival_cod} nombre={h.rival_nombre} escudo={h.rival_escudo} resultado={h.resultado} />}{h.contexto_nombre ? <span style={{ color: 'var(--ink-3)' }}> · {nombreEquipo(h.contexto_nombre)}</span> : ''}</div>
                      <div className="h-m">{fechaCorta(h.fecha)}{edad != null && edad > 0 ? <> · <span className="h-age">{edad} años</span></> : ''}</div>
                    </div>
                  </div>
                )
              })}
            </div>
            {/* Posición estimada: el aviso de colaboración baja al pie, junto a «Corregir datos». */}
            {!sinPosicion && avisoNode && <div style={{ padding: '14px var(--pad) 0' }}>{avisoNode}</div>}
            <div className="foot" style={{ paddingTop: 18 }}>
              <CompartirBtn titulo={`${nombre} · Fútbol11Stats`} variant="btn" />
              <a className="btn" href={`mailto:futbol11stats@gmail.com?subject=${encodeURIComponent(`Corrección en la ficha de ${nombre}`)}&body=${encodeURIComponent(`Jugador: ${nombre} (código ${j.codjugador})\nFicha: ${SITE_URL}/madrid/jugador/${slug}\n\nQué está mal:\n`)}`}>Corregir datos</a>
            </div>
            {/* Solo guardamos el AÑO de nacimiento (no la fecha completa, por protección de menores): la edad
                es año actual − año de nacimiento, así que puede ir 1 arriba para quien aún no ha cumplido este año. */}
            {j.anio_nacimiento != null && <p className="nota-edad">Edad calculada desde el año de nacimiento; puede variar ±1 según el mes.</p>}
          </section>
        </PageLayout.Main>
      </PageLayout>
      </>)}
    </div>
  )
}

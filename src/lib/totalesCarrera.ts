// Totales de la ficha de jugador: TODAS las competiciones (liga, copa y playoff) sumando las etapas de carrera
// (web_jugador_carrera), no los agregados de web_jugador, que el pipeline calcula solo con liga (su regla D2).
// Así cuadran por construcción con las tarjetas de «Temporadas» y con la trayectoria (Fernando, 22/12). PURA.
// - Temporadas: temporadas distintas con algún partido jugado (una etapa de 0 PJ, solo convocado, no cuenta).
// - Goles encajados: suma de las etapas con dato. Una etapa con goles_encajados nulo NO es un dato que falte: es
//   una etapa en la que el portero jugó solo de campo (medido en el pipeline: 169 etapas, ningún error).
// - GC/partido = goles encajados / PJ de esas mismas etapas con dato (null si no hay ninguna con PJ).
// Las tarjetas NO salen de aquí: siguen viniendo de web_jugador_partidos (getTarjetasTotales).
export type EtapaTotales = {
  codtemporada: string | number; pj: number | null; minutos: number | null; titular: number | null
  suplente: number | null; goles: number | null; porterias_cero: number | null; goles_encajados: number | null
}
export type TotalesCarrera = {
  pj: number; minutos: number; titular: number; suplente: number; goles: number; porteriasCero: number
  golesEncajados: number | null; gcPorPartido: number | null; temporadas: number
}

export function totalesCarrera(etapas: EtapaTotales[]): TotalesCarrera {
  const s = (f: (e: EtapaTotales) => number | null) => etapas.reduce((a, e) => a + (f(e) ?? 0), 0)
  const conDato = etapas.filter((e) => e.goles_encajados != null)
  const pj = s((e) => e.pj)
  const golesEncajados = conDato.length ? conDato.reduce((a, e) => a + (e.goles_encajados ?? 0), 0) : null
  const pjConDato = conDato.reduce((a, e) => a + (e.pj ?? 0), 0)
  return {
    pj, minutos: s((e) => e.minutos), titular: s((e) => e.titular), suplente: s((e) => e.suplente),
    goles: s((e) => e.goles), porteriasCero: s((e) => e.porterias_cero),
    golesEncajados,
    gcPorPartido: golesEncajados != null && pjConDato > 0 ? golesEncajados / pjConDato : null,
    temporadas: new Set(etapas.filter((e) => (e.pj ?? 0) > 0).map((e) => String(e.codtemporada))).size,
  }
}

// Descripción para buscadores de la ficha (generateMetadata), con los totales de todas las competiciones.
export const descripcionJugador = (nombre: string, equipo: string, cat: string, t: Pick<TotalesCarrera, 'pj' | 'goles'>, fmt: (n: number) => string) =>
  `Estadísticas de ${nombre}${equipo}${cat}: ${fmt(t.pj)} partidos, ${fmt(t.goles)} goles, ` +
  `ELO, ranking F11S y trayectoria completa en el fútbol aficionado de Madrid.`

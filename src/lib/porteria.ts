// ¿Portero? Regla única de la ficha de jugador (Fernando, 22/12). PURA.
// Partido de portero = partido JUGADO con goles_encajados no nulo en web_jugador_partidos (todas las
// competiciones: liga, copa y playoff). Es portero quien ha jugado de portero la MAYORÍA de sus partidos
// (más de la mitad; la mitad justa no basta):
// - en la ficha, sobre toda la carrera;
// - en cada tarjeta de temporada, sobre esa temporada.
// Si es portero, sus goles encajados y su GC/partido salen SOLO de sus partidos de portero. Si no lo es pero
// tiene alguno, se le trata como de campo y se anota «N partidos de portero».
// Respaldo: sin ninguna fila de partidos (hueco de ingesta por jugador), se usa web_jugador.es_portero.
export type PartidoPorteria = {
  codtemporada: string | number; codgrupo: string | number | null; codequipo: string | number | null
  jugado: boolean | null; goles_encajados: number | null
}
export type Porteria = {
  portero: boolean; pj: number; pjPortero: number; encajados: number; gcPorPartido: number | null
  porteroTemporada: (codtemporada: string | number) => boolean
  pjPorteroEtapa: (codtemporada: string | number, codgrupo: string | number | null, codequipo: string | number | null) => number
}

const mayoria = (pjPortero: number, pj: number) => pj > 0 && pjPortero * 2 > pj
const claveEtapa = (t: string | number, g: string | number | null, e: string | number | null) => `${t}|${g ?? ''}|${e ?? ''}`

export function porteria(partidos: PartidoPorteria[], esPorteroRespaldo: boolean): Porteria {
  const jugados = partidos.filter((p) => p.jugado === true)
  const dePortero = jugados.filter((p) => p.goles_encajados != null)
  const pj = jugados.length, pjPortero = dePortero.length
  const encajados = dePortero.reduce((a, p) => a + (p.goles_encajados ?? 0), 0)
  const porTemp = new Map<string, [number, number]>()   // codtemporada -> [pj, pj de portero]
  const porEtapa = new Map<string, number>()
  for (const p of jugados) {
    const t = String(p.codtemporada), v = porTemp.get(t) ?? [0, 0]
    v[0]++
    if (p.goles_encajados != null) {
      v[1]++
      const k = claveEtapa(t, p.codgrupo, p.codequipo)
      porEtapa.set(k, (porEtapa.get(k) ?? 0) + 1)
    }
    porTemp.set(t, v)
  }
  const sinDatos = pj === 0
  const portero = sinDatos ? esPorteroRespaldo : mayoria(pjPortero, pj)
  return {
    portero, pj, pjPortero, encajados,
    gcPorPartido: pjPortero > 0 ? encajados / pjPortero : null,
    porteroTemporada: (t) => {
      if (sinDatos) return esPorteroRespaldo
      const v = porTemp.get(String(t))
      return v ? mayoria(v[1], v[0]) : false
    },
    pjPorteroEtapa: (t, g, e) => porEtapa.get(claveEtapa(String(t), g, e)) ?? 0,
  }
}

export const notaPartidosPortero = (n: number) => `${n} partido${n === 1 ? '' : 's'} de portero`

// Digest de la HOME. El pipeline lo publica precalculado (ver PETICION_PIPELINE_HOME_DIGEST.md), así que la
// home hace pocas lecturas diminutas — nada de agregar ~100 grupos en cada regeneración (la operación que
// tumbó la BD). Dos bloques en la MISMA tabla `web_home_lideres` (columna `bloque`) + cifras en `web_home_cifras`.
// El enlace de cada competición (a su ficha grupo) se arma web-side con un lookup acotado a los ~13 codgrupos
// del digest en `web_grupos` (slug_comp/slug_grupo/categoria/jornada) — barato.
import { supabase } from '@/lib/supabase'
import { codToSlug } from '@/lib/temporadaSlug'
import { cacheTagged } from '@/lib/cacheComp'

// El "líder" en la forma que espera Panorama (LidCard lee nombre_equipo/escudo/codjugador/nombre + la métrica),
// más la competición enlazada (nombre_comp/grupo_nombre/href) para pintarla bajo el líder.
type LidJ = {
  codjugador: string; nombre: string; nombre_equipo: string | null; escudo: string | null
  nombre_comp: string | null; grupo_nombre: string | null; href: string | null; [k: string]: unknown
} | null

export type HomeCatLider = {
  tipo: string; orden: number | null; categoria_rama: string | null; nombre_comp: string | null
  grupo_nombre: string | null; codgrupo: string | null; href: string | null
  codjugador: string; nombre: string; equipo_nombre: string | null; escudo: string | null; valor: number | null
}
export type HomeMetricas = { goleador: LidJ; portero: LidJ; pf: LidJ; mediaPf: LidJ; elo: LidJ; tarjetas: LidJ }
export type HomeCifras = {
  partidos_disputados: number; partidos_totales: number; goles: number; media_goles: number | null
  pct_local: number; pct_empate: number; pct_visitante: number; amarillas: number; dobles: number; rojas: number
  // Enganche: aparecen cuando el pipeline las publique en web_home_cifras (select('*') ya las trae). Hoy null.
  equipos?: number | null; elo_medio?: number | null; porterias_cero?: number | null
} | null

// Lecturas del digest, en crudo. Cuelgan de `home`, que el pipeline manda al republicarlo (y de `indices`, que la
// portada ya llevaba por otras lecturas: así sigue leyendo fresco cuando se regenera por ellas). Un error LANZA: no
// se cachea ni se sirve una portada sin líderes; la regeneración falla y queda la última buena.
const leerDigest = () => cacheTagged(async () => {
  const [lid, cif] = await Promise.all([
    // select('*') (tabla diminuta): resiliente a las columnas de DESGLOSE de tarjetas (amarillas/dobles/rojas)
    // que el pipeline publicará en el digest para la tarjeta "Más tarjetas" -> aparecen solas sin tocar esto.
    supabase.from('web_home_lideres').select('*'),
    supabase.from('web_home_cifras').select('*').limit(1).maybeSingle(),
  ])
  if (lid.error) throw lid.error
  if (cif.error) throw cif.error
  const rows = (lid.data || []) as any[]
  // Para el enlace de cada competición a su ficha de grupo. Lookup acotado a los codgrupos del digest.
  const codgrupos = Array.from(new Set(rows.map((r) => r.codgrupo).filter(Boolean))) as string[]
  if (!codgrupos.length) return { rows, cifras: cif.data, grupos: [] as any[] }
  const g = await supabase.from('web_grupos')
    .select('codgrupo, categoria, slug_comp, slug_grupo, jornada_actual').in('codgrupo', codgrupos)
  if (g.error) throw g.error
  return { rows, cifras: cif.data, grupos: (g.data || []) as any[] }
}, ['getHomeDigest', 'v1'], ['home', 'indices'])

export async function getHomeDigest(): Promise<{
  categorias: HomeCatLider[]; metricas: HomeMetricas; cifras: HomeCifras; codtemporada: number | null
}> {
  const { rows, cifras, grupos } = await leerDigest()
  const codtemporada = (rows[0]?.codtemporada ?? null) as number | null
  const tempSlug = codtemporada != null ? codToSlug(codtemporada) : null

  const hrefByGrupo = new Map<string, string>()
  if (tempSlug) {
    for (const x of grupos) {
      const rama = x.categoria === 'JUVENIL' ? 'juveniles' : 'aficionados'
      hrefByGrupo.set(String(x.codgrupo), `/madrid/${rama}/${x.slug_comp}/${x.slug_grupo}/${tempSlug}/jornada-${x.jornada_actual || 1}/clasificacion`)
    }
  }
  const hrefDe = (codgrupo: string | null) => (codgrupo ? hrefByGrupo.get(String(codgrupo)) ?? null : null)

  // Bloque de categorías: una por nivel, ordenada por `orden` (rama-relativo: afic 1-5, juvenil 101-105).
  // Solo se PINTA la categoría que ya tiene líder: una competición de la temporada activa que aún no ha
  // arrancado (0 jornadas) no aporta "Mejor PF" -> no se pinta, y su tarjeta aparece sola cuando el pipeline
  // publique su líder (con la primera jornada). No dejamos placeholder. Los 6 líderes por métrica (bloque B)
  // sí se completan con lo que haya. (Contrato documentado en PETICION_PIPELINE_HOME_DIGEST.md.)
  const categorias = rows
    .filter((r) => r.bloque === 'categoria' && r.codjugador)
    .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
    .map((r) => ({ ...r, href: hrefDe(r.codgrupo) })) as HomeCatLider[]

  // Bloque de métricas: 6 filas -> forma de Panorama (cada métrica en la propiedad que su LidCard lee) +
  // la competición enlazada.
  const m = new Map(rows.filter((r) => r.bloque === 'metrica').map((r) => [String(r.tipo), r]))
  const asJ = (r: any, key: string): LidJ =>
    r ? {
      codjugador: String(r.codjugador), nombre: r.nombre, nombre_equipo: r.equipo_nombre, escudo: r.escudo,
      nombre_comp: r.nombre_comp ?? null, grupo_nombre: r.grupo_nombre ?? null, href: hrefDe(r.codgrupo),
      [key]: r.valor,
    } : null
  // "Más tarjetas": el número es el RECUENTO (valor) y va con desglose (amarillas/dobles/rojas). El digest los
  // publicará (mismo criterio ponderado que la web/ficha, ver competicionV2.lidTarjetas); hasta entonces, null
  // en el desglose (la LidCard muestra el recuento sin desglose). El líder lo elige el pipeline por peso.
  const asJtar = (r: any): LidJ =>
    r ? {
      codjugador: String(r.codjugador), nombre: r.nombre, nombre_equipo: r.equipo_nombre, escudo: r.escudo,
      nombre_comp: r.nombre_comp ?? null, grupo_nombre: r.grupo_nombre ?? null, href: hrefDe(r.codgrupo),
      tarjetas: r.valor, amarillas: r.amarillas ?? null, dobles: r.dobles ?? null, rojas: r.rojas ?? null,
    } : null
  const asJpor = (r: any): LidJ => {
    const j = asJ(r, 'goles')
    return j ? { ...j, goles_pj: r.goles_pj ?? null, pj: r.pj ?? null } : null
  }
  const metricas: HomeMetricas = {
    goleador: asJ(m.get('goleador'), 'goles'),
    // Portero: el dato principal es goles_pj (como en grupo y global) y van pj de secundario, si la fila del digest
    // los trae (select('*')). Sin ellos, undefined -> Panorama deja la tarjeta como antes (Portero · P. A CERO).
    portero: asJpor(m.get('portero')),
    pf: asJ(m.get('pf'), 'pts_fantasy'),
    mediaPf: asJ(m.get('media_pf'), 'media_fantasy'),
    elo: asJ(m.get('elo'), 'elo'),
    tarjetas: asJtar(m.get('tarjetas')),
  }
  return { categorias, metricas, cifras: (cifras ?? null) as HomeCifras, codtemporada }
}

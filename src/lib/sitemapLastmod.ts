import { supabase } from '@/lib/supabase'

// Datos por grupo para los sitemaps (tabla web_sitemap_grupo, que rellena el pipeline): última fecha de partido JUGADO
// (lastmod real), nº de partidos jugados y nº de filas de ranking. De aquí sale:
//   - el LASTMOD (por grupo; equipos/jugadores usan el nivel-temporada = max por temporada),
//   - el GATE anti-thin (una pestaña entra al sitemap cuando su tabla tiene datos suficientes).
// ISO 'YYYY-MM-DD' -> comparación lexicográfica = cronológica. Todo es OPCIONAL y DEFENSIVO: si el RPC falla o
// viene vacío, el gate se DESACTIVA (se incluye todo, comportamiento anterior) y no hay lastmod. Nunca se
// vacía el sitemap por esta señal (su fiabilidad manda; está endurecido para GSC).
//
// TABLA Y NO RPC (14/12/2026). Antes se pedía la función web_sitemap_grupos(), que contaba 1,3 millones de filas de
// web_top_jugadores en cada llamada (10-12 s): con el límite de 3 s de las consultas anónimas fallaron TODAS las
// llamadas que hay en los logs (6 del 7 al 12/12), y el sitemap salía sin lastmod ni gate. La tabla tiene los mismos
// datos (comprobado en los 529 grupos), calculados una vez por export, salvo que n_ranking cuenta COMO MUCHO 10: aquí
// solo se pregunta si llega a RANKING_MIN. Si RANKING_MIN sube de 10, hay que subir el tope en el pipeline
// (refrescar_web_sitemap_grupo, _export_supabase.py).

export type GrupoStat = { iso?: string; jugados: number; ranking: number }
export type SitemapDatos = {
  grupo: Map<string, GrupoStat>       // codgrupo -> stats
  porTemporada: Map<number, string>   // codtemporada -> ISO (último partido de la temporada)
  maxIso?: string                     // fecha más reciente de todo el sitio (home/landings)
}

// Umbrales del gate = los mismos que se usaron para MEDIR el thin content:
//   - pestañas de ranking (top-10, XI): la tabla entra con >= RANKING_MIN filas de ranking,
//   - pestañas básicas (clasificación, resultados): con >= JUGADOS_MIN partidos jugados.
export const RANKING_MIN = 10   // no más de 10: es el tope de n_ranking en web_sitemap_grupo
export const JUGADOS_MIN = 1
const TABS_BASICAS = new Set(['clasificacion', 'resultados'])

// MEMO a nivel de módulo: cada partición de los sitemaps de jugadores y equipos pide el lastmod, y sin caché
// se repetiría el RPC web_sitemap_grupos una vez por partición durante el build (carga extra a la BD que ya va
// justa). Se cachea la promesa para que el build haga UNA sola llamada compartida.
let _datosCache: Promise<SitemapDatos> | null = null
const PAGINA = 1000
export function getSitemapDatos(): Promise<SitemapDatos> {
  return (_datosCache ??= cargarSitemapDatos())
}

async function cargarSitemapDatos(): Promise<SitemapDatos> {
  const grupo = new Map<string, GrupoStat>()
  const porTemporada = new Map<number, string>()
  let maxIso: string | undefined
  try {
    // Paginado por la clave (hoy son 529 filas; PostgREST corta en 1000). Una página fallida = sin gate, como antes.
    const filas: { codgrupo: string; codtemporada: number; jugados: number; n_ranking: number; last_iso: string | null }[] = []
    for (let off = 0; ; off += PAGINA) {
      const { data, error } = await supabase.from('web_sitemap_grupo')
        .select('codgrupo, codtemporada, jugados, n_ranking, last_iso')
        .order('codtemporada', { ascending: true }).order('codgrupo', { ascending: true })
        .range(off, off + PAGINA - 1)
      if (error || !Array.isArray(data)) return { grupo, porTemporada, maxIso }
      filas.push(...(data as typeof filas))
      if (data.length < PAGINA) break
    }
    for (const r of filas) {
      const iso = r.last_iso ?? undefined
      grupo.set(String(r.codgrupo), { iso, jugados: Number(r.jugados) || 0, ranking: Number(r.n_ranking) || 0 })
      if (iso) {
        const t = Number(r.codtemporada)
        const prev = porTemporada.get(t)
        if (!prev || iso > prev) porTemporada.set(t, iso)
        if (!maxIso || iso > maxIso) maxIso = iso
      }
    }
  } catch {
    /* opcional: no romper el sitemap */
  }
  return { grupo, porTemporada, maxIso }
}

// ¿Entra esta pestaña en el sitemap? Básicas -> >=1 jugado; ranking -> >=RANKING_MIN filas. Se resuelve solo
// sobre el dato (en septiembre y cada temporada). st = stats de UN grupo (o la SUMA de una competición, para
// las vistas globales). Si st es undefined (grupo sin datos) -> false.
export function tabTieneDatos(tab: string, st: GrupoStat | undefined): boolean {
  if (!st) return false
  return TABS_BASICAS.has(tab) ? st.jugados >= JUGADOS_MIN : st.ranking >= RANKING_MIN
}

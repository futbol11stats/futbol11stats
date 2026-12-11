// PRONÓSTICO DEL PARTIDO (pipeline, 11/12/2026). La web NO calcula probabilidades: lee el 1X2 que publica el pipeline en
// web_pronostico (modelo_goles.py: liga = goles esperados con el ELO y los goles a favor y en contra de la temporada; copa = ELO
// ajustado con copa), la MISMA fila que usan la previa de redes y el informe de rival. Sin fila = sin barra (jornada 1, División
// de Honor Juvenil, equipo sin ELO). Antes había aquí una fórmula propia (logística del ELO + pico de empate): retirada.

export type FilaPronostico = {
  p_local: number; p_empate: number; p_visitante: number
  pct_local: number; pct_empate: number; pct_visitante: number
  modelo: string | null; version: string | null
}

export type Pronostico = {
  l: number; e: number; v: number              // probabilidades (anchos de la barra)
  pct: [number, number, number]                // % enteros que suman 100 (lo que se lee), los publicados tal cual
  modelo: string | null; version: string | null
}

export const COLS_PRONOSTICO = 'p_local, p_empate, p_visitante, pct_local, pct_empate, pct_visitante, modelo, version'

export function pronosticoDeFila(f: FilaPronostico | null | undefined): Pronostico | null {
  if (!f || f.pct_local == null || f.pct_empate == null || f.pct_visitante == null) return null
  return {
    l: Number(f.p_local), e: Number(f.p_empate), v: Number(f.p_visitante),
    pct: [Number(f.pct_local), Number(f.pct_empate), Number(f.pct_visitante)],
    modelo: f.modelo ?? null, version: f.version ?? null,
  }
}

// FRASE DEL FAVORITO, SACADA DE LA BARRA (Fernando, 11/12): nunca la contradice. El favorito es el lado con MÁS % de victoria en la
// barra; el grado sale de la diferencia entre los dos % de victoria que se leen (puntos). Umbrales 5 / 10 / 20: reparten las cuatro
// frases casi como los de antes (15 / 25 / 60 de ELO): 6,7 / 7,6 / 14,5 / 71,2 % de los partidos de T21-T22 frente a
// 8,0 / 5,4 / 17,8 / 68,9 %. Con la frase de antes, del ELO solo, el favorito salía del lado contrario a la barra en hasta un 45 % de
// los partidos igualados.
export const UMBRAL_IGUALADOS = 5, UMBRAL_POR_DELANTE = 10, UMBRAL_CLARO = 20

export function favoritoPronostico(p: Pronostico | null): { texto: string; lado: 'local' | 'visitante' | 'igual' } | null {
  if (!p) return null
  const d = p.pct[0] - p.pct[2], ad = Math.abs(d)
  if (ad < UMBRAL_IGUALADOS) return { texto: 'Llegaban igualados', lado: 'igual' }
  const grado = ad >= UMBRAL_CLARO ? 'partía como claro favorito' : ad >= UMBRAL_POR_DELANTE ? 'partía por delante' : 'partía ligeramente por delante'
  return { texto: grado, lado: d > 0 ? 'local' : 'visitante' }
}

export const NOTA_PRONOSTICO = 'Según el nivel (ELO) de los dos equipos y los goles que marca y encaja cada uno esta temporada. No es un pronóstico de apuestas.'
export const ROTULO_PRONOSTICO = 'Pronóstico · probabilidad del resultado'

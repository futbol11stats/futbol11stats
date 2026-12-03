// Etiquetas de caché que la web USA (las que cuelgan de alguna lectura con unstable_cache). Next responde igual a una
// etiqueta que existe y a una que no, así que el pipeline mandaba `home`, recibía un 200 y la portada no se refrescaba.
// La usa /api/revalidate para decir qué etiquetas reconoce. `etiquetas.test.ts` comprueba dos cosas: que cada una de
// esta lista cuelga de verdad de una lectura, y que todas las que manda el pipeline están aquí.
// Las que acaban en ':' son familias: les sigue el código (comp:26737702).
export const ETIQUETAS = [
  'indices', 'home', 'alcance', 'temporada-activa',
  'comp:', 'equipo:', 'jugador:', 'club:', 'campo:', 'temporada:', 'cortes:elo_jugador:',
] as const

// Reconocer la familia no dice que el código exista: comp:999 se reconoce aunque no haya grupo 999.
export const etiquetaReconocida = (tag: string): boolean =>
  ETIQUETAS.some((e) => (e.endsWith(':') ? tag.startsWith(e) && tag.length > e.length : tag === e))

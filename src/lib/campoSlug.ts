// Slug de campo: codigo_campo + nombre (mismo patrón que club/equipo). PURO (sin imports de servidor) para
// poder usarse también en componentes cliente (el filtro por letra/localidad del índice, el buscador).
// `nombreCrudo` = el nombre tal como viene del dato, NO el de parseCampo: el slug solo quita el código cuando está al
// final y entre paréntesis, para que las URLs ya publicadas no cambien (DECISIONES-PENDIENTES.md, E-slug-campo).
export function campoSlug(codigo: string | number, nombreCrudo: string | null): string {
  const base = ((nombreCrudo || '').replace(/\s*\((HA|H\.A\.?|HB|HN|T)\)\s*$/, '') || 'campo')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
  return base ? `${codigo}-${base}` : String(codigo)
}
export function codigoCampoFromSlug(slug: string): string {
  const m = /^(\d+)/.exec(slug || '')   // codigo_campo es numérico ("450", "300501", "13187593")
  return m ? m[1] : ''
}

// --- Superficie del campo (código del acta RFFM en el nombre): HA/H.A. = hierba artificial, HB = hierba
// natural, T = tierra (no existe HN en el dato). PUROS (client-safe) para usarse en el buscador y en el marcado. ---
const SUPERFICIE: Record<string, string> = { HA: 'hierba artificial', HN: 'hierba natural', HB: 'hierba natural', T: 'tierra' }
// Dónde va el código: en CUALQUIER posición, entre paréntesis («(HA) CAMPO 2») o suelto («BOLITAS-1 H.A.)»). La T, solo
// entre paréntesis. Misma regla que nombre_campo (render_rival.py del pipeline): si cambia una, cambia la otra.
const ENTRE_PARENTESIS = /[\s-]*\(\s*(HA|H\.A\.?|HB|HN|T)\s*\)+/
const SUELTO = /(?:\s+-)?\s+(HA|H\.A\.|HB|HN)(?![\wÀ-ÿ.])/
// Separa el nombre del campo de su código de superficie. `nombre` sin el código; `superficie` legible o null.
export function parseCampo(campo: string | null): { nombre: string; superficie: string | null } {
  if (!campo) return { nombre: '', superficie: null }
  const m = ENTRE_PARENTESIS.exec(campo) ?? SUELTO.exec(campo)
  if (!m) return { nombre: campo.trim(), superficie: null }
  return {
    nombre: (campo.slice(0, m.index) + campo.slice(m.index + m[0].length)).trim(),
    superficie: SUPERFICIE[m[1].replace(/\./g, '')],
  }
}
// Texto para listas: "NOMBRE · superficie" (o solo nombre si no hay superficie conocida).
export function campoLabel(campo: string | null): string {
  const { nombre, superficie } = parseCampo(campo)
  return superficie ? `${nombre} · ${superficie}` : nombre
}

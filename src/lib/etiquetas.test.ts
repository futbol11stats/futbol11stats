import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ETIQUETAS, etiquetaReconocida } from './etiquetas'

function ficheros(dir: string, vale: (nombre: string) => boolean): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return /^(\.|__pycache__|node_modules|backups)/.test(e.name) ? [] : ficheros(p, vale)
    return vale(e.name) ? [p] : []
  })
}

// Etiquetas de un .py que las envía: literales de las líneas que construyen o mandan `tags`. El código va como '*'
// (f"comp:{cg}" -> comp:*).
function etiquetasDe(py: string): string[] {
  return py.split(/\r?\n/)
    .map((l) => l.replace(/^\s*#.*$/, ''))
    .filter((l) => /\btags\s*(\.(add|update)\(|\|?=(?!=))|\botros\s*=\s*\[|["']tags["']\s*:\s*\[|_post_chunks\(\s*[[{]/.test(l))
    .flatMap((l) => Array.from(
      l.replace(/\{[^{}"]*\}/g, '*').replace(/\w\[\s*["'][^"']*["']\s*\]/g, '').matchAll(/(["'])([a-z][\w-]*(?::[\w*-]+)*)\1/g),
      (m) => m[2]))
    .filter((t) => t !== 'tags')
}

describe('etiquetas de caché', () => {
  it('extrae las etiquetas de las formas en que las escribe el pipeline', () => {
    expect(etiquetasDe([
      'tags.add(f"comp:{r[\'codgrupo\']}")', 'tags = {f"campo:{cc}", "indices"}', 'post_tags_now(otros=["home"])',
      'tags.add(f"cortes:elo_jugador:{data[\'codtemporada_activa\']}")', '# tags.add("comentada")', 'tags = set()',
    ].join('\n'))).toEqual(['comp:*', 'campo:*', 'indices', 'home', 'cortes:elo_jugador:*'])
  })

  it('cada una de la lista cuelga de una lectura de la web', () => {
    const src = ficheros(join(process.cwd(), 'src'), (n) => /\.tsx?$/.test(n) && !/\.test\./.test(n))
      .map((f) => readFileSync(f, 'utf8')).filter((s) => /unstable_cache\(|cacheTagged\(/.test(s))
      .join('\n').replace(/^\s*\/\/.*$/gm, '')
    const usada = (e: string) => (e.endsWith(':')
      ? src.includes(`\`${e.split(':')[0]}:\${`)
      : new RegExp(`\\[[^\\[\\]]*'${e}'[^\\[\\]]*\\]\\s*\\)`).test(src))
    expect(ETIQUETAS.filter((e) => !usada(e)), 'etiquetas que no usa ninguna lectura').toEqual([])
  })

  // El repo del pipeline solo está en el equipo de Fernando; en otro sitio el test se salta.
  const PIPELINE = process.env.RFFM_PIPELINE_DIR || 'C:/rffm-pipeline'
  it.skipIf(!existsSync(join(PIPELINE, '_revalidar.py')))('todas las que manda el pipeline existen en la web', () => {
    const enviadas = new Map<string, Set<string>>()
    for (const f of ficheros(PIPELINE, (n) => n.endsWith('.py') && !n.startsWith('test_'))) {
      const py = readFileSync(f, 'utf8')
      if (!/_post_chunks\(|post_tags_now\(|api\/revalidate/.test(py)) continue
      for (const t of etiquetasDe(py)) enviadas.set(t, (enviadas.get(t) ?? new Set()).add(f.slice(PIPELINE.length + 1)))
    }
    // Si el extractor dejara de leer el pipeline, el test pasaría en falso.
    expect(Array.from(enviadas.keys())).toEqual(expect.arrayContaining(['comp:*', 'equipo:*', 'jugador:*', 'indices', 'home']))
    const huerfanas = Array.from(enviadas).filter(([t]) => !etiquetaReconocida(t)).map(([t, fs]) => `${t} (${Array.from(fs).join(', ')})`)
    expect(huerfanas, 'el pipeline manda etiquetas que la web no usa').toEqual([])
  }, 60_000)   // lee cientos de ficheros: con el disco ocupado pasa de los 5 s
})

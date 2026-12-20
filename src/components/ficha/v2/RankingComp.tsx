import type { ReactNode } from 'react'
import EscudoBox from '@/components/ficha/v2/EscudoBox'
import NombreEquipo from '@/components/NombreEquipo'
import { nombreEquipo } from '@/lib/nombre'
import FilaJugador from '@/components/ficha/v2/FilaJugador'

export type RankItem = {
  rank?: number | string
  rankColor?: string                // color del número/etiqueta de rango (p. ej. la posición en el XI)
  codjugador?: string | null        // presente -> fila de JUGADOR (avatar de iniciales + escudo en la línea extra)
  nombre: string
  pos?: string | null
  posEstimada?: boolean            // asterisco de posición estimada (como en las fichas)
  escudo?: string | null
  codequipo?: string | null
  nombreEquipo?: string | null
  valor: ReactNode
  valorColor?: string
  valorTinta?: string               // color del texto del valor (por defecto, el oscuro de .rv/.pl-val)
  extra?: ReactNode                 // línea de contexto bajo el nombre (PJ · ratio · …)
  pre?: ReactNode                   // a la izquierda del valor (Prime). Solo lo usa el top de ELO.
  barPct?: number | null            // barra de progreso (0-100) opcional
}

// Listas de jugadores -> FilaJugador (la MISMA fila de "Top de la plantilla" de la ficha de equipo, con
// escudo + equipo añadidos). Listas de equipos -> fila .rr con escudo real. Coherente con jugador/equipo v2.
export default function RankingComp({ items, fichas, barColor }: {
  items: RankItem[]; fichas?: { has(k: string): boolean } | null; barColor?: string
}) {
  const listaJugadores = items.length > 0 && items.every((r) => r.codjugador != null)
  if (listaJugadores) {
    // rk-pre: alguna fila trae `pre` (hoy, el Prime). Acota a estas listas el reflow de móvil,
    // que no debe tocar el resto de filas .pl del sitio.
    return (
      <div className={items.some((r) => r.pre != null) ? 'rk-pre' : undefined}>
        {items.map((r, i) => (
          <FilaJugador key={i} rank={r.rank} rankColor={r.rankColor} codjugador={r.codjugador} nombre={r.nombre}
            pos={r.pos} posEstimada={r.posEstimada} escudo={r.escudo} nombreEquipo={r.nombreEquipo} datos={r.extra} pre={r.pre} valor={r.valor} valorColor={r.valorColor} valorTinta={r.valorTinta} fichas={fichas} />
        ))}
      </div>
    )
  }
  return (
    <div className="rank">
      {items.map((r, i) => (
        <div className={`rr${i === 0 ? ' top' : ''}`} key={i}>
          <div className="rp" style={r.rankColor ? { color: r.rankColor, fontSize: 'var(--t-cap)' } : undefined}>{r.rank}</div>
          <EscudoBox escudo={r.escudo ?? null} nombre={r.nombreEquipo ?? r.nombre} size={34} radius={9} />
          <div className="rm">
            <div className="rn">{r.codequipo ? <NombreEquipo codequipo={r.codequipo} nombre={r.nombre} /> : nombreEquipo(r.nombre)}</div>
            {r.extra && <div className="re">{r.extra}</div>}
            {r.barPct != null && <div className="rbar"><span style={{ width: `${r.barPct}%`, background: barColor || 'var(--e3)' }} /></div>}
          </div>
          <div className="rv" style={{ background: r.valorColor || 'var(--e3)', color: r.valorTinta }}>{r.valor}</div>
        </div>
      ))}
    </div>
  )
}

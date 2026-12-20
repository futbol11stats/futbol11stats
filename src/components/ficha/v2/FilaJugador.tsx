import type { ReactNode } from 'react'
import PlayerRow from '@/components/ui/PlayerRow'

// Fila de jugador de rankings / top plantilla. Ahora es un wrapper fino sobre el componente ÚNICO PlayerRow
// (mantiene esta API por los sitios que ya la importan, p.ej. RankingComp). `datos` va envuelto en .pl-stats.
export type FilaJugadorProps = {
  rank?: ReactNode
  rankColor?: string
  codjugador?: string | null
  nombre: string
  pos?: string | null
  posEstimada?: boolean
  escudo?: string | null
  nombreEquipo?: string | null
  datos?: ReactNode
  pre?: ReactNode
  valor: ReactNode
  valorColor?: string
  valorTinta?: string               // color del texto de la cifra (por defecto, el oscuro de .pl-val)
  fichas?: { has(k: string): boolean } | null
}

export default function FilaJugador({ rank, rankColor, codjugador, nombre, pos, posEstimada, escudo, nombreEquipo, datos, pre, valor, valorColor, valorTinta, fichas }: FilaJugadorProps) {
  return (
    <PlayerRow
      rank={rank}
      rankColor={rankColor}
      cod={codjugador}
      nombre={nombre}
      pos={pos}
      posEstimada={posEstimada}
      escudo={escudo}
      equipo={nombreEquipo}
      meta={datos ? <span className="pl-stats">{datos}</span> : undefined}
      pre={pre}
      valor={valor}
      valorStyle={valorColor || valorTinta ? { background: valorColor, color: valorTinta } : undefined}
      fichas={fichas}
    />
  )
}

/**
 * Regras do jogo ao vivo: placar a partir dos lances, cronômetro e textos.
 */

export type LiveTeam = 'blue' | 'black'
export type LiveEventKind = 'goal' | 'own_goal' | 'save'

export type LiveEvent = {
  id: string
  kind: LiveEventKind
  /** Gol/gol contra: time que ganhou o ponto. Defesa: time do goleiro. */
  team: LiveTeam
  playerId: string | null
  assistPlayerId: string | null
  minute: number
  createdAt: string
}

export type LiveClock = {
  runningSince: string | null
  elapsedSeconds: number
  finishedAt: string | null
}

export const emptyClock: LiveClock = {
  runningSince: null,
  elapsedSeconds: 0,
  finishedAt: null,
}

export const teamNames: Record<LiveTeam, string> = {
  blue: 'Azul',
  black: 'Preto',
}

export function otherTeam(team: LiveTeam): LiveTeam {
  return team === 'blue' ? 'black' : 'blue'
}

export function liveScore(events: LiveEvent[]): Record<LiveTeam, number> {
  const score = { blue: 0, black: 0 }

  for (const event of events) {
    if (event.kind === 'goal' || event.kind === 'own_goal') {
      score[event.team] += 1
    }
  }

  return score
}

/** Segundos de jogo agora (somando o trecho que está rodando). */
export function clockSeconds(clock: LiveClock, now: Date = new Date()): number {
  if (!clock.runningSince) {
    return clock.elapsedSeconds
  }

  const running = Math.floor(
    (now.getTime() - new Date(clock.runningSince).getTime()) / 1000,
  )

  return clock.elapsedSeconds + Math.max(0, running)
}

/** 754 -> "12:34"; passa de 99 minutos sem quebrar. */
export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/** Minuto do lance, do jeito que se fala no futebol (aos 0s é 1'). */
export function eventMinute(totalSeconds: number): number {
  return Math.min(300, Math.floor(Math.max(0, totalSeconds) / 60) + 1)
}

export type PlayerLiveLine = {
  goals: number
  assists: number
  saves: number
}

export function livePlayerLines(
  events: LiveEvent[],
): Map<string, PlayerLiveLine> {
  const lines = new Map<string, PlayerLiveLine>()

  function line(playerId: string) {
    const existing = lines.get(playerId)

    if (existing) {
      return existing
    }

    const created = { goals: 0, assists: 0, saves: 0 }
    lines.set(playerId, created)
    return created
  }

  for (const event of events) {
    if (event.kind === 'goal' && event.playerId) {
      line(event.playerId).goals += 1
    }

    if (event.kind === 'goal' && event.assistPlayerId) {
      line(event.assistPlayerId).assists += 1
    }

    if (event.kind === 'save' && event.playerId) {
      line(event.playerId).saves += 1
    }
  }

  return lines
}

/** Frase do lance para a linha do tempo. */
export function describeEvent(
  event: LiveEvent,
  nameOf: (playerId: string | null) => string | null,
): string {
  const player = nameOf(event.playerId)

  if (event.kind === 'save') {
    return `Defesa de ${player ?? 'goleiro'}`
  }

  if (event.kind === 'own_goal') {
    return `Gol contra${player ? ` de ${player}` : ''} · ponto do ${teamNames[event.team]}`
  }

  const assist = nameOf(event.assistPlayerId)
  const scorer = player ?? `Gol do ${teamNames[event.team]}`
  const base = player ? `Gol de ${scorer}` : scorer

  return assist ? `${base} (assist. ${assist})` : base
}

/** Ordem da linha do tempo: lance mais recente primeiro. */
export function sortTimeline(events: LiveEvent[]): LiveEvent[] {
  return [...events].sort(
    (first, second) =>
      second.minute - first.minute ||
      second.createdAt.localeCompare(first.createdAt),
  )
}

export function buildLiveShareText(options: {
  groupName: string
  events: LiveEvent[]
  seconds: number
  isFinished: boolean
  nameOf: (playerId: string | null) => string | null
}): string {
  const { groupName, events, seconds, isFinished, nameOf } = options
  const score = liveScore(events)
  const header = isFinished
    ? `🏁 *Fim de jogo* · ${groupName}`
    : `🔴 *AO VIVO* · ${groupName} · ${eventMinute(seconds)}'`

  const lines = [
    header,
    `🔵 Azul ${score.blue} x ${score.black} Preto ⚫`,
  ]

  const goals = [...events]
    .filter((event) => event.kind !== 'save')
    .sort(
      (first, second) =>
        first.minute - second.minute ||
        first.createdAt.localeCompare(second.createdAt),
    )

  if (goals.length > 0) {
    lines.push('')
    goals.forEach((event) => {
      lines.push(`⚽ ${event.minute}' ${describeEvent(event, nameOf)}`)
    })
  }

  return lines.join('\n')
}

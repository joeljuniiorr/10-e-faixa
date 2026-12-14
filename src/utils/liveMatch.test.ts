import { describe, expect, it } from 'vitest'
import {
  buildLiveShareText,
  clockSeconds,
  describeEvent,
  eventMinute,
  formatClock,
  livePlayerLines,
  liveScore,
  sortTimeline,
  type LiveEvent,
} from './liveMatch'

const names: Record<string, string> = { a: 'Joel', b: 'Bruno', c: 'Caio', d: 'Davi' }
const nameOf = (id: string | null) => (id ? names[id] ?? null : null)

const events: LiveEvent[] = [
  { id: '1', kind: 'goal', team: 'blue', playerId: 'a', assistPlayerId: 'b', minute: 3, createdAt: '2026-12-14T23:03:00Z' },
  { id: '2', kind: 'own_goal', team: 'black', playerId: 'b', assistPlayerId: null, minute: 20, createdAt: '2026-12-14T23:20:00Z' },
  { id: '3', kind: 'save', team: 'black', playerId: 'd', assistPlayerId: null, minute: 25, createdAt: '2026-12-14T23:25:00Z' },
  { id: '4', kind: 'goal', team: 'black', playerId: null, assistPlayerId: null, minute: 30, createdAt: '2026-12-14T23:30:00Z' },
]

describe('placar ao vivo', () => {
  it('conta gols e gol contra para o time certo, defesa não vale ponto', () => {
    expect(liveScore(events)).toEqual({ blue: 1, black: 2 })
  })

  it('soma a linha de cada jogador (gol contra não é gol)', () => {
    const lines = livePlayerLines(events)
    expect(lines.get('a')).toEqual({ goals: 1, assists: 0, saves: 0 })
    expect(lines.get('b')).toEqual({ goals: 0, assists: 1, saves: 0 })
    expect(lines.get('d')).toEqual({ goals: 0, assists: 0, saves: 1 })
  })
})

describe('cronômetro', () => {
  it('soma o tempo parado com o trecho rodando', () => {
    const now = new Date('2026-12-14T23:10:30Z')
    expect(clockSeconds({ runningSince: '2026-12-14T23:10:00Z', elapsedSeconds: 600, finishedAt: null }, now)).toBe(630)
    expect(clockSeconds({ runningSince: null, elapsedSeconds: 600, finishedAt: null }, now)).toBe(600)
  })

  it('formata e calcula o minuto do lance', () => {
    expect(formatClock(754)).toBe('12:34')
    expect(formatClock(6000)).toBe('100:00')
    expect(eventMinute(0)).toBe(1)
    expect(eventMinute(754)).toBe(13)
  })
})

describe('textos', () => {
  it('descreve cada lance', () => {
    expect(describeEvent(events[0], nameOf)).toBe('Gol de Joel (assist. Bruno)')
    expect(describeEvent(events[1], nameOf)).toBe('Gol contra de Bruno · ponto do Preto')
    expect(describeEvent(events[2], nameOf)).toBe('Defesa de Davi')
    expect(describeEvent(events[3], nameOf)).toBe('Gol do Preto')
  })

  it('linha do tempo com o mais recente em cima', () => {
    expect(sortTimeline(events).map((event) => event.id)).toEqual(['4', '3', '2', '1'])
  })

  it('monta o texto para o WhatsApp', () => {
    const text = buildLiveShareText({ groupName: 'Raça', events, seconds: 1900, isFinished: false, nameOf })
    expect(text).toContain("🔴 *AO VIVO* · Raça · 32'")
    expect(text).toContain('Azul 1 x 2 Preto')
    expect(text).toContain("⚽ 3' Gol de Joel (assist. Bruno)")
    expect(text).not.toContain('Defesa')
    expect(buildLiveShareText({ groupName: 'Raça', events: [], seconds: 0, isFinished: true, nameOf })).toContain('Fim de jogo')
  })
})

import { describe, expect, it } from 'vitest'
import { buildWall, formatPostTime, toggleReaction } from './wall'

const post = (id: string, minute: number, pinned = false) => ({
  id,
  author_id: 'p1',
  body: `Recado ${id}`,
  pinned,
  created_at: `2026-12-14T15:${String(minute).padStart(2, '0')}:00Z`,
})

describe('mural', () => {
  it('fixados primeiro, depois do mais novo para o mais velho', () => {
    const wall = buildWall([post('a', 1), post('b', 2, true), post('c', 3)], [], 'p1')
    expect(wall.map((item) => item.id)).toEqual(['b', 'c', 'a'])
  })

  it('conta reações e marca as minhas', () => {
    const wall = buildWall(
      [post('a', 1)],
      [
        { post_id: 'a', player_id: 'p1', emoji: '⚽' },
        { post_id: 'a', player_id: 'p2', emoji: '⚽' },
        { post_id: 'a', player_id: 'p2', emoji: '🔥' },
        { post_id: 'a', player_id: 'p2', emoji: '💩' },
      ],
      'p1',
    )
    expect(wall[0].reactions['⚽']).toEqual({ count: 2, mine: true })
    expect(wall[0].reactions['🔥']).toEqual({ count: 1, mine: false })
    expect(wall[0].reactions['👍']).toEqual({ count: 0, mine: false })
  })

  it('reagir e desfazer', () => {
    const [item] = buildWall([post('a', 1)], [], 'p1')
    const on = toggleReaction(item, '🔥')
    expect(on.reactions['🔥']).toEqual({ count: 1, mine: true })
    expect(toggleReaction(on, '🔥').reactions['🔥']).toEqual({ count: 0, mine: false })
  })

  it('hora do recado em português', () => {
    const now = new Date('2026-12-14T18:00:00Z') // 15:00 em São Paulo
    expect(formatPostTime('2026-12-14T17:59:40Z', now)).toBe('agora')
    expect(formatPostTime('2026-12-14T17:45:00Z', now)).toBe('há 15 min')
    expect(formatPostTime('2026-12-14T15:00:00Z', now)).toBe('há 3 h')
    expect(formatPostTime('2026-12-14T10:30:00Z', now)).toBe('hoje às 07:30')
    expect(formatPostTime('2026-12-13T23:10:00Z', now)).toBe('ontem às 20:10')
    expect(formatPostTime('2026-12-10T22:00:00Z', now)).toBe('10/12 às 19:00')
  })
})

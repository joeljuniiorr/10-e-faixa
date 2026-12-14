import { describe, expect, it } from 'vitest'
import {
  guestAsPlayer,
  guestsAddedBy,
  normalizeGuests,
  splitGuests,
  type RoundGuest,
} from './roundGuests'

const guest = (id: string, minute: number, addedBy = 'p1'): RoundGuest => ({
  playerId: id,
  name: `Avulso ${id}`,
  addedBy,
  createdAt: `2026-12-14T10:${String(minute).padStart(2, '0')}:00Z`,
})

describe('avulsos e lista de espera', () => {
  it('avulsos ocupam só as vagas que sobram, por ordem de chegada', () => {
    const split = splitGuests([guest('c', 3), guest('a', 1), guest('b', 2)], 16, 18)
    expect(split.playing.map((item) => item.playerId)).toEqual(['a', 'b'])
    expect(split.waitlist.map((item) => item.playerId)).toEqual(['c'])
    expect(split.openSpots).toBe(0)
    expect(split.filled).toBe(18)
  })

  it('mensalista que sai abre vaga para o primeiro da espera', () => {
    const guests = [guest('a', 1), guest('b', 2), guest('c', 3)]
    expect(splitGuests(guests, 16, 18).waitlist).toHaveLength(1)
    expect(splitGuests(guests, 15, 18).waitlist).toHaveLength(0)
  })

  it('com mensalistas lotando, todo avulso fica na espera', () => {
    const split = splitGuests([guest('a', 1)], 20, 18)
    expect(split.playing).toHaveLength(0)
    expect(split.waitlist).toHaveLength(1)
    expect(split.filled).toBe(18)
  })

  it('conta as vagas livres', () => {
    expect(splitGuests([guest('a', 1)], 10, 18).openSpots).toBe(7)
  })

  it('avulso vira jogador marcado como avulso', () => {
    const player = guestAsPlayer(guest('a', 1), true)
    expect(player.isGuest).toBe(true)
    expect(player.confirmation).toBe('inside')
    expect(guestAsPlayer(guest('a', 1), false).confirmation).toBe('outside')
  })

  it('normaliza o que vem do banco', () => {
    const guests = normalizeGuests([
      { player_id: 'b', added_by: 'p1', created_at: '2026-12-14T10:02:00Z', players: { name: 'Beto' } },
      { player_id: 'a', added_by: null, created_at: '2026-12-14T10:01:00Z', players: [{ name: 'Ari' }] },
      { player_id: 'c', added_by: null, created_at: '2026-12-14T10:03:00Z', players: null },
    ])
    expect(guests.map((item) => item.name)).toEqual(['Ari', 'Beto', 'Avulso'])
  })

  it('conta quantos cada um levou', () => {
    expect(guestsAddedBy([guest('a', 1, 'p1'), guest('b', 2, 'p2'), guest('c', 3, 'p1')], 'p1')).toBe(2)
    expect(guestsAddedBy([guest('a', 1)], null)).toBe(0)
  })
})

describe('pagamento do avulso', () => {
  it('marca como pago quem tem lançamento no caixa', () => {
    const guests = normalizeGuests([
      { player_id: 'a', added_by: null, created_at: '2026-12-14T10:00:00Z', paid_entry_id: 'e1', players: { name: 'Zé' } },
      { player_id: 'b', added_by: null, created_at: '2026-12-14T11:00:00Z', paid_entry_id: null, players: { name: 'Tico' } },
      { player_id: 'c', added_by: null, created_at: '2026-12-14T12:00:00Z', players: [{ name: 'Teco' }] },
    ])
    expect(guests.map((guest) => guest.paid)).toEqual([true, false, false])
  })
})

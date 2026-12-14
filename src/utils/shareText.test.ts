import { describe, expect, it } from 'vitest'
import type { Player } from '../data/players'
import type { RoundPlayerAssignment } from '../data/round'
import {
  buildAttendanceShareText,
  buildLineupShareText,
  whatsAppShareUrl,
} from './shareText'

const player = (
  id: string,
  name: string,
  confirmation: Player['confirmation'] = 'inside',
): Player => ({ id, name, role: 'member', confirmation, hasAccount: true })

const players = [
  player('a', 'Zeca'),
  player('b', 'Ana'),
  player('c', 'Caio', 'outside'),
  player('d', 'Davi', 'pending'),
  player('e', 'Édson'),
]

const assignments: RoundPlayerAssignment[] = [
  { playerId: 'a', team: 'blue', position: 'line' },
  { playerId: 'b', team: 'blue', position: 'line' },
  { playerId: 'e', team: 'blue', position: 'goalkeeper' },
  { playerId: 'd', team: 'black', position: 'reserve' },
  { playerId: 'sumiu', team: 'black', position: 'line' },
]

const context = {
  groupName: 'Futebol da Raça',
  roundDateLabel: 'Segunda-feira, 15 de dezembro',
}

describe('buildLineupShareText', () => {
  it('monta os dois times com goleiro primeiro e reservas no fim', () => {
    expect(buildLineupShareText(context, players, assignments)).toBe(
      [
        '*Futebol da Raça*',
        'Segunda-feira, 15 de dezembro · 20h',
        '',
        '🔵 *Azul* (3)',
        '🧤 Édson',
        '• Ana',
        '• Zeca',
        '',
        '⚫ *Preto* (1)',
        'Reservas: Davi',
      ].join('\n'),
    )
  })

  it('mostra o placar e o link do app quando existem', () => {
    const text = buildLineupShareText(
      { ...context, appUrl: 'https://app.test' },
      players,
      assignments,
      { blueScore: 4, blackScore: 3 },
    )

    expect(text).toContain('Placar: Azul 4 x 3 Preto')
    expect(text.endsWith('Veja no app: https://app.test')).toBe(true)
  })
})

describe('buildAttendanceShareText', () => {
  it('separa dentro, fora e sem resposta em ordem alfabética', () => {
    expect(buildAttendanceShareText(context, players)).toBe(
      [
        '*Futebol da Raça*',
        'Segunda-feira, 15 de dezembro · 20h',
        '',
        '✅ Dentro (3): Ana, Édson, Zeca',
        '❌ Fora (1): Caio',
        '⏳ Sem resposta (1): Davi',
      ].join('\n'),
    )
  })

  it('usa traço quando um grupo está vazio', () => {
    const text = buildAttendanceShareText(context, [player('a', 'Ana')])
    expect(text).toContain('❌ Fora (0): -')
  })
})

describe('whatsAppShareUrl', () => {
  it('codifica o texto no link do WhatsApp', () => {
    expect(whatsAppShareUrl('Oi *grupo*\nBora')).toBe(
      'https://wa.me/?text=Oi%20*grupo*%0ABora',
    )
  })
})

describe('lista com avulsos', () => {
  it('mostra avulsos, espera numerada e vagas', () => {
    const text = buildAttendanceShareText(
      { groupName: 'Futebol da Raça', roundDateLabel: 'Segunda, 21/12' },
      [],
      { playing: ['Zé'], waitlist: ['Tico', 'Teco'], filled: 18, maxPlayers: 18 },
    )
    expect(text).toContain('🎟️ Avulsos (1): Zé')
    expect(text).toContain('🕒 Lista de espera (2): 1º Tico, 2º Teco')
    expect(text).toContain('Vagas: 18/18')
  })
})

describe('valor do avulso', () => {
  it('avisa quanto o avulso paga e o horário real', () => {
    const text = buildAttendanceShareText(
      { groupName: 'Futebol da Raça', roundDateLabel: 'Quarta, 23/12', roundTimeLabel: '19h30' },
      [],
      { playing: ['Zé'], waitlist: [], filled: 10, maxPlayers: 18, feeLabel: 'R$ 20,00' },
    )
    expect(text).toContain('Quarta, 23/12 · 19h30')
    expect(text).toContain('Avulso paga R$ 20,00 por jogo')
  })
})

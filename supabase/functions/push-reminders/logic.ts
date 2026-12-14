// Regras dos lembretes no celular. Sem dependências: roda no Deno (Edge
// Function) e nos testes do app (Vitest).

export type ReminderKind = 'lista-aberta' | 'ultima-chamada' | 'cancelado'

export type ReminderRound = {
  id: string
  group_id: string
  scheduled_at: string
  confirmation_opens_at: string
  confirmation_closes_at: string
  status: string
  cancelled_at: string | null
  cancel_reason: string | null
}

export type DueReminder = { round: ReminderRound; kind: ReminderKind }

export type PushMessage = {
  title: string
  body: string
  url: string
  tag: string
}

const hour = 60 * 60 * 1000

/** Janela em que cada aviso ainda vale a pena sair (a função roda a cada 15 min). */
export const reminderWindows = {
  /** Lista abriu há pouco. */
  listaAberta: 3 * hour,
  /** Últimas horas para confirmar. */
  ultimaChamada: 6 * hour,
  /** Cancelamento recente de jogo que ainda não aconteceu. */
  cancelado: 6 * hour,
}

/** Quais avisos estão no momento de sair. Repetidos são barrados no banco. */
export function dueReminders(rounds: ReminderRound[], now: Date): DueReminder[] {
  const nowMs = now.getTime()
  const due: DueReminder[] = []

  for (const round of rounds) {
    const opens = Date.parse(round.confirmation_opens_at)
    const closes = Date.parse(round.confirmation_closes_at)
    const starts = Date.parse(round.scheduled_at)

    if (round.status === 'scheduled') {
      if (nowMs >= closes - reminderWindows.ultimaChamada && nowMs < closes) {
        due.push({ round, kind: 'ultima-chamada' })
      } else if (nowMs >= opens && nowMs < opens + reminderWindows.listaAberta && nowMs < closes) {
        due.push({ round, kind: 'lista-aberta' })
      }
    }

    if (
      round.status === 'cancelled' &&
      round.cancelled_at &&
      nowMs - Date.parse(round.cancelled_at) < reminderWindows.cancelado &&
      starts > nowMs
    ) {
      due.push({ round, kind: 'cancelado' })
    }
  }

  return due
}

/**
 * Quem recebe: "última chamada" só vai para quem ainda não respondeu; os
 * outros avisos vão para todos os mensalistas ativos.
 */
export function recipientsFor(
  kind: ReminderKind,
  memberIds: string[],
  answeredIds: Set<string>,
): string[] {
  if (kind === 'ultima-chamada') {
    return memberIds.filter((id) => !answeredIds.has(id))
  }
  return memberIds
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

/** "segunda, 21/12 às 20h" no fuso do grupo. */
export function formatMoment(iso: string, timeZone: string): string {
  const date = new Date(iso)
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone,
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  const weekday = get('weekday').replace('-feira', '')
  const minutes = get('minute')
  const hourLabel = minutes === '00' ? `${Number(get('hour'))}h` : `${Number(get('hour'))}h${minutes}`
  return `${weekday}, ${pad(Number(get('day')))}/${pad(Number(get('month')))} às ${hourLabel}`
}

function hoursLeft(untilIso: string, now: Date): string {
  const minutes = Math.max(0, Math.round((Date.parse(untilIso) - now.getTime()) / 60000))
  if (minutes < 60) {
    return `${minutes} min`
  }
  const hours = Math.round(minutes / 60)
  return `${hours} ${hours === 1 ? 'hora' : 'horas'}`
}

export function reminderMessage(
  due: DueReminder,
  groupName: string,
  timeZone: string,
  now: Date,
): PushMessage {
  const { round, kind } = due
  const moment = formatMoment(round.scheduled_at, timeZone)

  if (kind === 'lista-aberta') {
    return {
      title: `Lista aberta: ${groupName}`,
      body: `Jogo ${moment}. Toque para dizer se vai.`,
      url: '/',
      tag: `${round.id}:${kind}`,
    }
  }

  if (kind === 'ultima-chamada') {
    return {
      title: 'Vai jogar? Falta você responder',
      body: `A lista do jogo de ${moment} fecha em ${hoursLeft(round.confirmation_closes_at, now)}.`,
      url: '/',
      tag: `${round.id}:${kind}`,
    }
  }

  const reason = round.cancel_reason ? ` Motivo: ${round.cancel_reason}.` : ''
  return {
    title: `Sem jogo: ${groupName}`,
    body: `O jogo de ${moment} foi cancelado.${reason}`,
    url: '/',
    tag: `${round.id}:${kind}`,
  }
}

/**
 * Agenda do jogo: dia/horário semanal, remarcação e cancelamento.
 * Funções puras para formatar datas no fuso do grupo e montar textos.
 */

export const defaultTimeZone = 'America/Sao_Paulo'

/** Dias no padrão ISO usado pelo banco: 1 = segunda ... 7 = domingo. */
export const weekdayOptions = [
  { value: 1, label: 'Segunda' },
  { value: 2, label: 'Terça' },
  { value: 3, label: 'Quarta' },
  { value: 4, label: 'Quinta' },
  { value: 5, label: 'Sexta' },
  { value: 6, label: 'Sábado' },
  { value: 7, label: 'Domingo' },
] as const

export const durationOptions = [30, 45, 60, 75, 90, 120, 150, 180] as const

export const cancelReasonPresets = [
  'Feriado',
  'Chuva',
  'Quadra indisponível',
  'Poucos confirmados',
] as const

/** Remarcar: até 3 dias antes ou depois da data original. */
export const maxRescheduleShiftDays = 3

export type WeeklySchedule = {
  weekday: number
  /** "HH:MM" ou "HH:MM:SS", como vem do banco. */
  time: string
  durationMinutes: number
  timeZone: string
}

export type ScheduleRoundRow = {
  id: string
  scheduled_at: string
  ends_at: string
  status: string
  cancel_reason: string | null
  original_scheduled_at: string | null
}

export type ScheduleRound = {
  id: string
  scheduledAt: string
  endsAt: string
  status: 'scheduled' | 'finalized' | 'cancelled'
  cancelReason: string | null
  originalScheduledAt: string | null
}

export function normalizeScheduleRounds(rows: ScheduleRoundRow[]): ScheduleRound[] {
  return rows
    .filter((row) => row && typeof row.id === 'string' && typeof row.scheduled_at === 'string')
    .map((row) => ({
      id: row.id,
      scheduledAt: row.scheduled_at,
      endsAt: row.ends_at,
      status: (row.status === 'cancelled' || row.status === 'finalized'
        ? row.status
        : 'scheduled') as ScheduleRound['status'],
      cancelReason: row.cancel_reason ?? null,
      originalScheduledAt: row.original_scheduled_at ?? null,
    }))
    .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt))
}

/** Jogos cancelados que ainda não aconteceriam (o aviso some depois do horário). */
export function upcomingCancelledRounds(rounds: ScheduleRound[], now: Date = new Date()) {
  return rounds.filter(
    (round) => round.status === 'cancelled' && Date.parse(round.endsAt) > now.getTime(),
  )
}

/** "20:00:00" → "20h", "19:30" → "19h30". */
export function formatHourLabel(time: string): string {
  const [hoursText = '0', minutesText = '0'] = time.split(':')
  const hours = Number(hoursText)
  const minutes = Number(minutesText)

  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return time
  }

  return minutes === 0 ? `${hours}h` : `${hours}h${String(minutes).padStart(2, '0')}`
}

function addMinutesToTime(time: string, minutes: number): string {
  const [h = '0', m = '0'] = time.split(':')
  const total = (Number(h) * 60 + Number(m) + minutes) % (24 * 60)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** "Toda segunda, das 20h às 21h". */
export function formatWeeklySchedule(schedule: WeeklySchedule): string {
  const day = weekdayOptions.find((option) => option.value === schedule.weekday)
  const dayLabel = (day?.label ?? 'Segunda').toLowerCase()
  const prefix = schedule.weekday >= 6 ? 'Todo' : 'Toda'
  const start = formatHourLabel(schedule.time)
  const end = formatHourLabel(addMinutesToTime(schedule.time, schedule.durationMinutes))

  return `${prefix} ${dayLabel}, das ${start} às ${end}`
}

export function formatDurationLabel(minutes: number): string {
  if (minutes < 60) {
    return `${minutes} min`
  }

  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours}h` : `${hours}h${String(rest).padStart(2, '0')}`
}

type ZonedParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  weekday: string
}

function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  }).formatToParts(date)

  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? ''

  return {
    year: Number(pick('year')),
    month: Number(pick('month')),
    day: Number(pick('day')),
    hour: Number(pick('hour')),
    minute: Number(pick('minute')),
    weekday: pick('weekday'),
  }
}

const pad = (value: number) => String(value).padStart(2, '0')

/** Hora local do jogo, no fuso do grupo: "20h" ou "19h30". */
export function formatRoundHour(iso: string, timeZone: string = defaultTimeZone): string {
  const parts = zonedParts(new Date(iso), timeZone)
  return formatHourLabel(`${parts.hour}:${parts.minute}`)
}

/** "20h às 21h" a partir do início e do fim da rodada. */
export function formatRoundTimeRange(
  startIso: string,
  endIso: string,
  timeZone: string = defaultTimeZone,
): string {
  return `${formatRoundHour(startIso, timeZone)} às ${formatRoundHour(endIso, timeZone)}`
}

/** "segunda, 21/12 às 20h". */
export function formatRoundMoment(iso: string, timeZone: string = defaultTimeZone): string {
  const date = new Date(iso)
  const weekday = new Intl.DateTimeFormat('pt-BR', { timeZone, weekday: 'long' }).format(date)
  const parts = zonedParts(date, timeZone)

  return `${weekday}, ${pad(parts.day)}/${pad(parts.month)} às ${formatRoundHour(iso, timeZone)}`
}

/** Valor para <input type="datetime-local"> no fuso do grupo. */
export function toZonedInputValue(iso: string, timeZone: string = defaultTimeZone): string {
  const parts = zonedParts(new Date(iso), timeZone)
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`
}

/**
 * Converte o valor de <input type="datetime-local"> (hora do grupo) para
 * ISO em UTC. Ajusta pelo deslocamento do fuso naquele instante.
 */
export function zonedInputToIso(value: string, timeZone: string = defaultTimeZone): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)

  if (!match) {
    return null
  }

  const [, y, mo, d, h, mi] = match.map(Number)
  const asUtc = Date.UTC(y, mo - 1, d, h, mi)
  const offsetAt = (instant: number) => {
    const shown = zonedParts(new Date(instant), timeZone)
    return Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute) - instant
  }

  // Duas passadas acertam a virada de horário de verão, se houver.
  const guess = asUtc - offsetAt(asUtc)
  return new Date(asUtc - offsetAt(guess)).toISOString()
}

/** Limites do campo de remarcar: hoje até 3 dias depois da data original. */
export function rescheduleBounds(
  round: Pick<ScheduleRound, 'scheduledAt' | 'originalScheduledAt'>,
  now: Date = new Date(),
  timeZone: string = defaultTimeZone,
) {
  const base = Date.parse(round.originalScheduledAt ?? round.scheduledAt)
  const day = 24 * 60 * 60 * 1000
  const earliest = Math.max(base - maxRescheduleShiftDays * day, now.getTime() + 15 * 60 * 1000)
  const latest = base + maxRescheduleShiftDays * day

  return {
    min: toZonedInputValue(new Date(earliest).toISOString(), timeZone),
    max: toZonedInputValue(new Date(latest).toISOString(), timeZone),
  }
}

/** Mensagem pronta para avisar o grupo no WhatsApp. */
export function buildCancelShareText(input: {
  groupName: string
  roundAt: string
  reason: string | null
  nextRoundAt?: string | null
  timeZone?: string
}): string {
  const timeZone = input.timeZone ?? defaultTimeZone
  const lines = [
    `*${input.groupName}*`,
    `🚫 Sem jogo ${formatRoundMoment(input.roundAt, timeZone)}.`,
  ]

  if (input.reason) {
    lines.push(`Motivo: ${input.reason}`)
  }

  if (input.nextRoundAt) {
    lines.push('', `⚽ Próximo jogo: ${formatRoundMoment(input.nextRoundAt, timeZone)}.`)
  }

  return lines.join('\n')
}

/** Mensagem de jogo remarcado. */
export function buildRescheduleShareText(input: {
  groupName: string
  originalAt: string
  newAt: string
  timeZone?: string
}): string {
  const timeZone = input.timeZone ?? defaultTimeZone
  return [
    `*${input.groupName}*`,
    `📅 Jogo remarcado!`,
    `Era ${formatRoundMoment(input.originalAt, timeZone)}.`,
    `Agora é ${formatRoundMoment(input.newAt, timeZone)}.`,
  ].join('\n')
}

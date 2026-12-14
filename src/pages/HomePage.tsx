import { ConfirmationCard } from '../components/ConfirmationCard'
import type { ConfirmationStatus, Player } from '../data/players'
import { ShareActions } from '../components/ShareActions'
import { AttendanceList } from '../components/AttendanceList'
import { InstallAppCard } from '../components/InstallAppCard'
import { PushReminders } from '../components/PushReminders'
import { RoundMvpSpotlight } from '../components/RoundMvpSpotlight'
import { PlayerHero } from '../components/PlayerHero'
import { usePlayerHistory } from '../hooks/usePlayerHistory'
import type { AppNoticeKind } from '../hooks/useAppNotice'
import { buildAttendanceShareText } from '../utils/shareText'
import { RoundGuestsCard } from '../components/RoundGuestsCard'
import type { GuestActionResult } from '../hooks/useRoundGuests'
import type { GuestSplit, RoundGuest } from '../utils/roundGuests'
import { formatCents } from '../utils/finance'
import { RoundScheduleNotice } from '../components/RoundScheduleNotice'
import type { ScheduleRound } from '../utils/roundSchedule'

type ConfirmationChoice = Exclude<
  ConfirmationStatus,
  'pending'
>

type HomePageProps = {
  groupId: string | null
  currentPlayerId: string | null
  onNotice: (kind: AppNoticeKind, message: string) => void
  groupName: string
  formattedRoundDate: string
  currentConfirmation: ConfirmationStatus | undefined
  isConfirmationOpen: boolean
  confirmationStatusText: string
  confirmationDeadlineText: string
  insideCount: number
  outsideCount: number
  pendingCount: number
  playersCount: number
  players: Player[]
  onConfirm: (confirmation: ConfirmationChoice) => void
  guests: RoundGuest[]
  guestSplit: GuestSplit
  maxPlayers: number
  isAdmin: boolean
  isGuestListOpen: boolean
  onAddGuest: (name: string) => Promise<GuestActionResult>
  onRemoveGuest: (playerId: string) => Promise<GuestActionResult>
  guestFeeCents?: number
  pixKey?: string | null
  onSetGuestPaid?: (playerId: string, paid: boolean) => Promise<GuestActionResult>
  roundTimeRange?: string
  roundStartLabel?: string
  cancelledRounds?: ScheduleRound[]
  activeScheduleRound?: ScheduleRound | null
  scheduleTimeZone?: string
}

export function HomePage({
  groupId,
  currentPlayerId,
  onNotice,
  formattedRoundDate,
  currentConfirmation,
  isConfirmationOpen,
  confirmationStatusText,
  confirmationDeadlineText,
  insideCount,
  outsideCount,
  pendingCount,
  playersCount,
  players,
  groupName,
  onConfirm,
  guests,
  guestSplit,
  maxPlayers,
  isAdmin,
  isGuestListOpen,
  onAddGuest,
  onRemoveGuest,
  guestFeeCents = 0,
  pixKey = null,
  onSetGuestPaid,
  roundTimeRange = '20h às 21h',
  roundStartLabel = '20h',
  cancelledRounds = [],
  activeScheduleRound = null,
  scheduleTimeZone = 'America/Sao_Paulo',
}: HomePageProps) {
  const { history } = usePlayerHistory(groupId, currentPlayerId)
  const me = players.find((player) => player.id === currentPlayerId) ?? null

  return (
    <>
      <RoundScheduleNotice
        groupName={groupName}
        cancelledRounds={cancelledRounds}
        activeRound={activeScheduleRound}
        timeZone={scheduleTimeZone}
        canShare={isAdmin}
      />

      {me && (
        <PlayerHero
          player={me}
          groupName={groupName}
          history={history}
          isMe
          isCaptain={me.role === 'admin'}
          onNotice={onNotice}
        />
      )}

      <section className="welcome">
        <p className="eyebrow">Próxima rodada</p>
        <h1>{groupName}</h1>
        <p>{formattedRoundDate} · {roundTimeRange}</p>
      </section>

      <ConfirmationCard
        currentConfirmation={currentConfirmation}
        isOpen={isConfirmationOpen}
        statusText={confirmationStatusText}
        deadlineText={confirmationDeadlineText}
        startLabel={roundStartLabel}
        onConfirm={onConfirm}
      />

      <RoundMvpSpotlight
        groupId={groupId}
        groupName={groupName}
        players={players}
      />

      <InstallAppCard />

      <PushReminders variant="card" />

      <section className="summary-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Mensalistas</p>
            <h2>Confirmações</h2>
          </div>

          <span>
            {playersCount}{' '}
            {playersCount === 1 ? 'jogador' : 'jogadores'}
          </span>
        </div>

        <div className="summary-list">
          <div className="summary-item">
            <strong>{insideCount}</strong>
            <span>Dentro</span>
          </div>

          <div className="summary-item">
            <strong>{outsideCount}</strong>
            <span>Fora</span>
          </div>

          <div className="summary-item">
            <strong>{pendingCount}</strong>
            <span>Pendentes</span>
          </div>
        </div>

        {players.length > 0 && <AttendanceList players={players} />}

        {players.length > 0 && (
          <ShareActions
            label="Enviar no WhatsApp"
            text={buildAttendanceShareText(
              {
                groupName,
                roundDateLabel: formattedRoundDate,
                roundTimeLabel: roundStartLabel,
                appUrl: window.location.origin,
              },
              players,
              {
                playing: guestSplit.playing.map((guest) => guest.name),
                waitlist: guestSplit.waitlist.map((guest) => guest.name),
                filled: guestSplit.filled,
                maxPlayers,
                feeLabel: guestFeeCents > 0 ? formatCents(guestFeeCents) : undefined,
              },
            )}
          />
        )}
      </section>

      <RoundGuestsCard
        split={guestSplit}
        maxPlayers={maxPlayers}
        insideCount={insideCount}
        guests={guests}
        players={players}
        currentPlayerId={currentPlayerId}
        isAdmin={isAdmin}
        isOpen={isGuestListOpen}
        onAdd={onAddGuest}
        onRemove={onRemoveGuest}
        guestFeeCents={guestFeeCents}
        pixKey={pixKey}
        onSetPaid={onSetGuestPaid}
        onNotice={onNotice}
      />
    </>
  )
}
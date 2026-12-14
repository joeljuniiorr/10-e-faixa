import { ConfirmationCard } from '../components/ConfirmationCard'
import type { ConfirmationStatus, Player } from '../data/players'
import { ShareActions } from '../components/ShareActions'
import { AttendanceList } from '../components/AttendanceList'
import { InstallAppCard } from '../components/InstallAppCard'
import { RoundMvpSpotlight } from '../components/RoundMvpSpotlight'
import { buildAttendanceShareText } from '../utils/shareText'

type ConfirmationChoice = Exclude<
  ConfirmationStatus,
  'pending'
>

type HomePageProps = {
  groupId: string | null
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
}

export function HomePage({
  groupId,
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
}: HomePageProps) {
  return (
    <>
      <section className="welcome">
        <p className="eyebrow">Próxima rodada</p>
        <h1>{groupName}</h1>
        <p>{formattedRoundDate} · 20h às 21h</p>
      </section>

      <ConfirmationCard
        currentConfirmation={currentConfirmation}
        isOpen={isConfirmationOpen}
        statusText={confirmationStatusText}
        deadlineText={confirmationDeadlineText}
        onConfirm={onConfirm}
      />

      <RoundMvpSpotlight
        groupId={groupId}
        groupName={groupName}
        players={players}
      />

      <InstallAppCard />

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
                appUrl: window.location.origin,
              },
              players,
            )}
          />
        )}
      </section>
    </>
  )
}
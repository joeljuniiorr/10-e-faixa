import { Suspense, useCallback, useMemo, useState } from 'react'
import { Route, Routes, Navigate, useLocation } from 'react-router'
import type { ReactElement } from 'react'
import { BottomNavigation } from './components/BottomNavigation'
import { LoginPage } from './pages/LoginPage'
import { HomePage } from './pages/HomePage'
import { useRoundGuests } from './hooks/useRoundGuests'
import { useWallUnread } from './hooks/useWall'
import { useRoundSchedule } from './hooks/useRoundSchedule'
import { useRoundClosing } from './hooks/useRoundClosing'
import { useAuthSession } from './hooks/useAuthSession'
import { useGroupRoster } from './hooks/useGroupRoster'
import { useActiveRound } from './hooks/useActiveRound'
import { useRoundConfirmations, type AnsweredStatus } from './hooks/useRoundConfirmations'
import { useRoundLineup } from './hooks/useRoundLineup'
import { useRoundResult } from './hooks/useRoundResult'
import { RoundCloseCard } from './components/RoundCloseCard'
import {
  defaultTimeZone,
  formatRoundHour,
  formatRoundMoment,
  formatRoundTimeRange,
  upcomingCancelledRounds,
} from './utils/roundSchedule'
import { guestAsPlayer, splitGuests } from './utils/roundGuests'
import { AppNoticeBanner } from './components/AppNoticeBanner'
import { AppHeader } from './components/AppHeader'
import { useAppNotice } from './hooks/useAppNotice'
import { invitePathPattern, loginPath, passwordResetPath, privacyPath, welcomePath } from './lib/authRoutes'
import { PageSkeleton, SplashScreen } from './components/LoadingStates'
import { lazyPage, preloadWhenIdle } from './lib/lazyPage'
import { computeRoundWindow } from './utils/roundWindow'
import type { Player } from './data/players'
import {
  formatRoundDate,
  getNextRoundDate,
} from './utils/roundDate'
import './App.css'
import './styles/brand.css'
import './styles/experience.css'
import './styles/stadium.css'

// Telas fora do Início e do login: ficam fora do primeiro download e
// são baixadas em segundo plano depois que o app abre.
const WallPage = lazyPage(() => import('./pages/WallPage').then((module) => module.WallPage))
const PlayerPage = lazyPage(() => import('./pages/PlayerPage').then((module) => module.PlayerPage))
const GamesPage = lazyPage(() => import('./pages/GamesPage').then((module) => module.GamesPage))
const EvaluationPage = lazyPage(() => import('./pages/EvaluationPage').then((module) => module.EvaluationPage))
const HistoryPage = lazyPage(() => import('./pages/HistoryPage').then((module) => module.HistoryPage))
const RoundStatsPage = lazyPage(() => import('./pages/RoundStatsPage').then((module) => module.RoundStatsPage))
const ResetPasswordPage = lazyPage(() => import('./pages/ResetPasswordPage').then((module) => module.ResetPasswordPage))
const InvitePage = lazyPage(() => import('./pages/InvitePage').then((module) => module.InvitePage))
const RankingsPage = lazyPage(() => import('./pages/RankingsPage').then((module) => module.RankingsPage))
const LineupBuilderPage = lazyPage(() => import('./pages/LineupBuilderPage').then((module) => module.LineupBuilderPage))
const FinancePage = lazyPage(() => import('./pages/FinancePage').then((module) => module.FinancePage))
const LiveMatchPage = lazyPage(() => import('./pages/LiveMatchPage').then((module) => module.LiveMatchPage))
const GroupPage = lazyPage(() => import('./pages/GroupPage').then((module) => module.GroupPage))
const WelcomePage = lazyPage(() => import('./pages/WelcomePage').then((module) => module.WelcomePage))
const MorePage = lazyPage(() => import('./pages/MorePage').then((module) => module.MorePage))
const PrivacyPage = lazyPage(() => import('./pages/PrivacyPage').then((module) => module.PrivacyPage))

preloadWhenIdle([GamesPage, RankingsPage, WallPage, PlayerPage, GroupPage, FinancePage, HistoryPage, EvaluationPage, RoundStatsPage, LineupBuilderPage, LiveMatchPage])

function App() {
  const { notice, showNotice, dismissNotice } = useAppNotice()
  const [roundVersion, setRoundVersion] = useState(0)
  const reloadRound = useCallback(() => setRoundVersion((version) => version + 1), [])

  // Quem está logado e em qual grupo.
  const session = useAuthSession()
  const authStatus = session.status
  const authenticatedPlayer = session.player
  const authenticatedGroupMemberships = session.memberships
  const activeGroup = session.activeGroup
  const activeGroupId = activeGroup?.id ?? null
  const viewerId = authenticatedPlayer?.id ?? null

  // Mensalistas, rodada da semana e presença de cada um.
  const roster = useGroupRoster(activeGroupId, viewerId, showNotice)
  const { round: activeRound, markEvaluationClosed } = useActiveRound(
    activeGroupId,
    roundVersion,
    showNotice,
  )
  const activeRoundId = activeRound?.id ?? null
  const confirmations = useRoundConfirmations(activeRoundId, roster.members.length, showNotice)

  const players = useMemo<Player[]>(
    () =>
      roster.members.map((member) => ({
        ...member,
        confirmation: confirmations.byPlayerId.get(member.id) ?? 'pending',
      })),
    [roster.members, confirmations.byPlayerId],
  )

  const currentPlayer = players.find((player) => player.id === viewerId)
  const isAdmin = currentPlayer?.role === 'admin'

  // Times e placar da rodada.
  const lineup = useRoundLineup({
    groupId: activeGroupId,
    roundId: activeRoundId,
    roundScheduledAt: activeRound?.scheduledAt ?? null,
    members: roster.members,
    isAdmin,
    onNotice: showNotice,
  })
  const roundAssignments = lineup.assignments
  const { result: roundResult, setResult: setRoundResult, saveResult } = useRoundResult(
    activeRoundId,
    showNotice,
  )

  const referenceDate = new Date()
  const roundDate = activeRound ? new Date(activeRound.scheduledAt) : getNextRoundDate(referenceDate)
  const formattedRoundDate = formatRoundDate(roundDate)
  const currentPlayerConfirmation = currentPlayer?.confirmation

  const insideCount = players.filter((player) => player.confirmation === 'inside').length

  const {
    guests: roundGuests,
    maxPlayers,
    addGuest,
    removeGuest,
    setMaxPlayers,
    guestFeeCents,
    pixKey: groupPixKey,
    setGuestPaid,
  } = useRoundGuests(activeRoundId, activeGroupId)
  const guestSplit = splitGuests(roundGuests, insideCount, maxPlayers)
  const playingGuestIds = new Set(guestSplit.playing.map((guest) => guest.playerId))
  // Mensalistas + avulsos da rodada: quem pode aparecer nos times e no jogo.
  const rosterPlayers = roundGuests.length === 0
    ? players
    : [
        ...players,
        ...roundGuests.map((guest) =>
          guestAsPlayer(guest, playingGuestIds.has(guest.playerId)),
        ),
      ]
  const roundSchedule = useRoundSchedule(activeGroupId, roundVersion, reloadRound)
  const scheduleTimeZone = roundSchedule.schedule?.timeZone ?? defaultTimeZone
  const {
    isConfirmationOpen,
    canBuildLineup,
    isResultsOpen,
    isEvaluationClosed,
    isEvaluationOpen,
    evaluationStatusText,
    confirmationStatusText,
    confirmationDeadlineText,
  } = computeRoundWindow(activeRound, referenceDate, scheduleTimeZone)
  const activeScheduleRound =
    roundSchedule.rounds.find((round) => round.id === activeRoundId) ?? null
  const cancelledUpcoming = upcomingCancelledRounds(roundSchedule.rounds, referenceDate)
  const roundTimeRange = activeRound
    ? formatRoundTimeRange(activeRound.scheduledAt, activeRound.endsAt, scheduleTimeZone)
    : '20h às 21h'
  const roundStartLabel = activeRound
    ? formatRoundHour(activeRound.scheduledAt, scheduleTimeZone)
    : '20h'
  const resultsOpenLabel = activeRound
    ? formatRoundMoment(activeRound.resultsOpenAt, scheduleTimeZone)
    : null
  const roundClosing = useRoundClosing(activeGroupId, isAdmin, roundVersion, reloadRound)
  const isRoundOver = Boolean(
    activeRound &&
      activeRound.status === 'scheduled' &&
      referenceDate >= new Date(activeRound.resultsOpenAt),
  )
  const location = useLocation()
  const wallUnread = useWallUnread(
    activeGroupId,
    viewerId,
    location.pathname === '/mural',
  )
  const isGuestListOpen = Boolean(
    activeRound &&
      activeRound.status === 'scheduled' &&
      referenceDate < new Date(activeRound.endsAt),
  )

  function handleConfirmation(newConfirmation: AnsweredStatus) {
    if (!isConfirmationOpen || !viewerId || !activeRound) {
      return
    }

    void confirmations.confirm(viewerId, newConfirmation)
  }

  function handleNicknameChanged(nickname: string | null) {
    if (!authenticatedPlayer) {
      return
    }

    session.updatePlayer({ nickname })
    roster.patchMember(authenticatedPlayer.id, { name: nickname ?? authenticatedPlayer.name })
  }

  function handleAvatarChanged(avatarPath: string | null) {
    if (!authenticatedPlayer) {
      return
    }

    session.updatePlayer({ avatar_url: avatarPath })
    roster.patchMember(authenticatedPlayer.id, { avatarUrl: avatarPath })
  }

  async function handleSaveRoundResult(blueScore: number, blackScore: number) {
    if (!isResultsOpen || !isAdmin || !activeRound || !authenticatedPlayer) {
      return
    }

    if (
      blueScore < 0 ||
      blackScore < 0 ||
      !Number.isInteger(blueScore) ||
      !Number.isInteger(blackScore)
    ) {
      return
    }

    await saveResult(blueScore, blackScore, authenticatedPlayer.id)
  }

if (authStatus === 'loading') {
  return <SplashScreen />
}

const profileInitials =
  (authenticatedPlayer?.nickname ?? authenticatedPlayer?.name ?? '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((namePart) => namePart.charAt(0).toUpperCase())
    .join('')

function protect(element: ReactElement) {
  if (authStatus === 'loading') {
    return <PageSkeleton />
  }

  if (authStatus !== 'authenticated') {
    return <Navigate to={loginPath} replace />
  }

  return element
}

return (
  <main className="app">
    <AppHeader
      profileInitials={profileInitials}
      avatarPath={authenticatedPlayer?.avatar_url ?? null}
      showProfile={Boolean(authenticatedPlayer)}
    />

    <Suspense
      fallback={<PageSkeleton />}
    >
    <Routes>
      <Route
        path="/"
        element={protect(
          <HomePage
          groupId={activeGroup?.id ?? null}
          currentPlayerId={authenticatedPlayer?.id ?? null}
          onNotice={showNotice}
          groupName={
            activeGroup?.name ?? '10 e Faixa'
          }
            formattedRoundDate={formattedRoundDate}
            currentConfirmation={
              currentPlayerConfirmation
            }
            isConfirmationOpen={isConfirmationOpen}
            confirmationStatusText={
              confirmationStatusText
            }
            confirmationDeadlineText={
              confirmationDeadlineText
            }
            insideCount={insideCount}
            playersCount={players.length}
            players={players}
            onConfirm={handleConfirmation}
            guests={roundGuests}
            guestSplit={guestSplit}
            maxPlayers={maxPlayers}
            isAdmin={currentPlayer?.role === 'admin'}
            isGuestListOpen={isGuestListOpen}
            onAddGuest={addGuest}
            onRemoveGuest={removeGuest}
            guestFeeCents={guestFeeCents}
            pixKey={groupPixKey}
            onSetGuestPaid={setGuestPaid}
            roundTimeRange={roundTimeRange}
            roundStartLabel={roundStartLabel}
            cancelledRounds={cancelledUpcoming}
            activeScheduleRound={activeScheduleRound}
            scheduleTimeZone={scheduleTimeZone}
          />
          )}
      />

      <Route
  path="/entrar"
  element={
    <LoginPage
      authenticatedPlayer={authenticatedPlayer}
      groupMemberships={authenticatedGroupMemberships}
      onAuthenticated={session.signIn}
      onSignedOut={session.signOut}
      onNicknameChanged={handleNicknameChanged}
      onAvatarChanged={handleAvatarChanged}
    />
  }
/>

      <Route
        path={passwordResetPath}
        element={<ResetPasswordPage />}
      />

      <Route
        path={welcomePath}
        element={protect(
          <WelcomePage
            groupName={activeGroup?.name ?? '10 e Faixa'}
            player={authenticatedPlayer}
            rosterPlayer={currentPlayer ?? null}
            onNicknameChanged={handleNicknameChanged}
            onAvatarChanged={handleAvatarChanged}
            onNotice={showNotice}
          />,
        )}
      />

      <Route
        path={privacyPath}
        element={<PrivacyPage />}
      />

      <Route
        path={invitePathPattern}
        element={<InvitePage />}
      />

      <Route
        path="/jogos"
        element={protect(
          <GamesPage
            groupName={activeGroup?.name ?? '10 e Faixa'}
            formattedRoundDate={formattedRoundDate}
            roundTimeRange={roundTimeRange}
            roundStartLabel={roundStartLabel}
            isResultsOpen={isResultsOpen}
            isEvaluationOpen={isEvaluationOpen}
            evaluationStatusText={
              evaluationStatusText
            }
            isAdmin={currentPlayer?.role === 'admin'}
            canBuildLineup={canBuildLineup}
            players={rosterPlayers}
            assignments={roundAssignments}
            roundResult={roundResult}
            onSwapPlayers={lineup.swapPlayers}
            onSaveRoundResult={handleSaveRoundResult}
            resultsOpenLabel={resultsOpenLabel}
            roundCloseSlot={
              isAdmin ? (
                <RoundCloseCard
                  closableRoundId={
                    isRoundOver && roundResult ? activeRound?.id ?? null : null
                  }
                  isMissingResult={isRoundOver && !roundResult}
                  lastClosed={roundClosing.lastClosed}
                  timeZone={scheduleTimeZone}
                  onFinalize={roundClosing.finalizeRound}
                  onReopen={roundClosing.reopenRound}
                  onDone={(message) => showNotice('success', message)}
                />
              ) : null
            }
          />
          )}
      />

      <Route
        path="/jogos/montar"
        element={protect(
          <LineupBuilderPage
            key={`${activeRoundId ?? 'sem-rodada'}-${rosterPlayers.length}-${roundAssignments.length}`}
            roundId={activeRoundId}
            groupId={activeGroupId}
            isReady={Boolean(currentPlayer)}
            isAdmin={currentPlayer?.role === 'admin'}
            canBuildLineup={canBuildLineup}
            formattedRoundDate={formattedRoundDate}
            players={rosterPlayers}
            assignments={roundAssignments}
            onSaved={(savedLineup) => {
              lineup.setAssignments(savedLineup)
              showNotice('success', 'Times salvos.')
            }}
          />
          )}
      />

      <Route
        path="/jogos/ao-vivo"
        element={protect(
          <LiveMatchPage
            roundId={activeRoundId}
            groupName={activeGroup?.name ?? '10 e Faixa'}
            isReady={Boolean(currentPlayer)}
            isAdmin={currentPlayer?.role === 'admin'}
            players={rosterPlayers}
            assignments={roundAssignments}
            matchMinutes={
              activeRound
                ? Math.max(
                    1,
                    Math.round(
                      (new Date(activeRound.endsAt).getTime() -
                        new Date(activeRound.scheduledAt).getTime()) /
                        60000,
                    ),
                  )
                : 60
            }
            onFinished={setRoundResult}
            onNotice={showNotice}
          />
          )}
      />

      <Route
        path="/jogos/estatisticas"
        element={protect(
            <RoundStatsPage
              roundId={activeRoundId}
              currentPlayerId={
                authenticatedPlayer?.id ?? null
              }
              players={rosterPlayers}
              assignments={roundAssignments}
              isAdmin={currentPlayer?.role === 'admin'}
              isResultsOpen={isResultsOpen}
            />
          )}
      />

      <Route
        path="/avaliacoes"
        element={protect(
            <EvaluationPage
              roundId={activeRoundId}
              currentPlayerId={
                authenticatedPlayer?.id ?? null
              }
              players={players}
              assignments={roundAssignments}
              isEvaluationOpen={isEvaluationOpen}
              isEvaluationClosed={isEvaluationClosed}
              isAdmin={currentPlayer?.role === 'admin'}
              evaluationStatusText={
                evaluationStatusText
              }
              onEvaluationClosed={markEvaluationClosed}
            />
          )}
      />

      <Route
        path="/historico"
        element={protect(
            <HistoryPage
              groupId={activeGroup?.id ?? null}
              groupName={
                activeGroup?.name ?? '10 e Faixa'
              }
            />
          )}
      />

      <Route
        path="/rankings"
        element={protect(
          <RankingsPage
            groupId={activeGroup?.id ?? null}
            groupName={
              activeGroup?.name ?? '10 e Faixa'
            }
            currentPlayerId={authenticatedPlayer?.id ?? null}
            members={players}
          />
          )}
      />

      <Route
        path="/caixa"
        element={protect(
          <FinancePage
            groupId={activeGroup?.id ?? null}
            groupName={activeGroup?.name ?? '10 e Faixa'}
            isAdmin={currentPlayer?.role === 'admin'}
            players={players}
            currentPlayerId={authenticatedPlayer?.id ?? null}
            onNotice={showNotice}
          />
          )}
      />

      <Route
        path="/grupo"
        element={protect(
          <GroupPage
            groupId={activeGroup?.id ?? null}
            groupName={
              activeGroup?.name ?? '10 e Faixa'
            }
            isAdmin={currentPlayer?.role === 'admin'}
            players={players}
            currentPlayerId={authenticatedPlayer?.id ?? null}
            onRosterChanged={roster.reload}
            maxPlayers={maxPlayers}
            onSetMaxPlayers={setMaxPlayers}
            onNotice={showNotice}
            agenda={{
              schedule: roundSchedule.schedule,
              nextRound:
                roundSchedule.rounds.find(
                  (round) =>
                    round.status !== 'cancelled' &&
                    Date.parse(round.endsAt) > referenceDate.getTime(),
                ) ?? null,
              cancelledRounds: cancelledUpcoming,
              timeZone: scheduleTimeZone,
              onSaveSchedule: roundSchedule.saveSchedule,
              onReschedule: roundSchedule.rescheduleRound,
              onCancel: roundSchedule.cancelRound,
              onRestore: roundSchedule.restoreRound,
            }}
          />
          )}
      />

      <Route
        path="/mural"
        element={protect(
          <WallPage
            groupId={activeGroup?.id ?? null}
            groupName={activeGroup?.name ?? '10 e Faixa'}
            players={players}
            currentPlayerId={authenticatedPlayer?.id ?? null}
            isAdmin={currentPlayer?.role === 'admin'}
            onNotice={showNotice}
          />
          )}
      />

      <Route
        path="/mais"
        element={protect(
          <MorePage
            groupName={activeGroup?.name ?? '10 e Faixa'}
            isAdmin={currentPlayer?.role === 'admin'}
          />
          )}
      />

      <Route
        path="/jogadores/:playerId"
        element={protect(
          <PlayerPage
            groupId={activeGroup?.id ?? null}
            groupName={activeGroup?.name ?? '10 e Faixa'}
            currentPlayerId={authenticatedPlayer?.id ?? null}
            players={players}
            assignments={roundAssignments}
            roundResult={roundResult}
          />
          )}
      />
    </Routes>
    </Suspense>

    <AppNoticeBanner
      notice={notice}
      onDismiss={dismissNotice}
    />

    {authStatus === 'authenticated' && location.pathname !== welcomePath && (
      <BottomNavigation wallUnread={wallUnread} />
    )}
  </main>
)
}

export default App

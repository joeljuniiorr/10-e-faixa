import {
  createInitialRoundAssignments,
  type RoundPlayerAssignment,
  type RoundResult,
  type Round,
} from './data/round'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Link, Route, Routes, Navigate, useLocation } from 'react-router'
import type { ReactElement } from 'react'
import { BottomNavigation } from './components/BottomNavigation'
import { LoginPage } from './pages/LoginPage'
import { HomePage } from './pages/HomePage'
import { useRoundGuests } from './hooks/useRoundGuests'
import { useWallUnread } from './hooks/useWall'
import { useRoundSchedule } from './hooks/useRoundSchedule'
import { useRoundClosing } from './hooks/useRoundClosing'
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
import { BrandLogo } from './components/BrandLogo'
import { AvatarContent } from './components/AvatarContent'
import { useAppNotice } from './hooks/useAppNotice'
import { supabaseErrorMessage } from './utils/supabaseErrorMessage'
import { lineupFromPreviousRound } from './utils/lineupDraft'
import { invitePathPattern, loginPath, passwordResetPath } from './lib/authRoutes'
import { supabase } from './lib/supabase'
import { lazyPage, preloadWhenIdle } from './lib/lazyPage'
import type {
  ConfirmationStatus,
  Player,
} from './data/players'
import {
  formatRoundDate,
  getNextRoundDate,
} from './utils/roundDate'
import './App.css'
import './styles/brand.css'
import type {
  AuthenticatedGroupMembership,
  AuthenticatedPlayer,
} from './types/auth'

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

preloadWhenIdle([GamesPage, RankingsPage, WallPage, PlayerPage, GroupPage, FinancePage, HistoryPage, EvaluationPage, RoundStatsPage, LineupBuilderPage, LiveMatchPage])

type GroupRosterRow = {
  role: 'admin' | 'member'
  players: {
    id: string
    name: string
    nickname: string | null
    auth_user_id: string | null
    avatar_url: string | null
  } | null
}

type RoundConfirmationRow = {
  player_id: string
  status: 'inside' | 'outside'
}

type RoundAssignmentRow = {
  player_id: string
  team: RoundPlayerAssignment['team']
  position: RoundPlayerAssignment['position']
}

type RoundResultRow = {
  blue_score: number
  black_score: number
}

/**
 * Formação da rodada anterior do grupo, para servir de ponto de partida
 * quando uma rodada nova ainda não tem times. Falhas viram lista vazia.
 */
async function loadPreviousRoundAssignments(
  groupId: string,
  beforeScheduledAt: string,
): Promise<RoundPlayerAssignment[]> {
  const { data: previousRound, error: roundError } = await supabase
    .from('rounds')
    .select('id')
    .eq('group_id', groupId)
    .lt('scheduled_at', beforeScheduledAt)
    .neq('status', 'cancelled')
    .order('scheduled_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (roundError || !previousRound) {
    if (roundError) {
      console.error('Erro ao buscar a rodada anterior:', roundError)
    }
    return []
  }

  const { data, error } = await supabase
    .from('round_assignments')
    .select('player_id, team, position')
    .eq('round_id', previousRound.id)
    .overrideTypes<RoundAssignmentRow[], { merge: false }>()

  if (error) {
    console.error('Erro ao buscar a formação da rodada anterior:', error)
    return []
  }

  return data.map((assignment) => ({
    playerId: assignment.player_id,
    team: assignment.team,
    position: assignment.position,
  }))
}

function App() {
  const { notice, showNotice, dismissNotice } = useAppNotice()
  const isSavingConfirmationRef = useRef(false)
  const [rosterVersion, setRosterVersion] = useState(0)
  const [roundVersion, setRoundVersion] = useState(0)
  const reloadRound = useCallback(() => setRoundVersion((version) => version + 1), [])

  const [players, setPlayers] =
  useState<Player[]>([])

  const [
  authenticatedGroupMemberships,
  setAuthenticatedGroupMemberships,
] = useState<AuthenticatedGroupMembership[]>([])

const [
  authenticatedPlayer,
  setAuthenticatedPlayer,
] = useState<AuthenticatedPlayer | null>(null)

const [authStatus, setAuthStatus] =
  useState<
    'loading' | 'authenticated' | 'anonymous'
  >('loading')

const [
  roundAssignments,
  setRoundAssignments,
] = useState<RoundPlayerAssignment[]>([])

  const [roundResult, setRoundResult] =
  useState<RoundResult | null>(null)

  const [activeRound, setActiveRound] =
  useState<Round | null>(null)

const activeRoundIdRef =
  useRef<string | undefined>(undefined)

const assignmentMaterializationAttemptsRef =
  useRef<Set<string>>(new Set())

const activeRoundId = activeRound?.id
const activeRoundScheduledAt = activeRound?.scheduledAt

const activeGroup =
    authenticatedGroupMemberships.find(
      (membership) =>
        membership.active &&
        membership.groups,
    )?.groups ?? null

const activeGroupId = activeGroup?.id

  const currentPlayer = players.find(
    (player) =>
      player.id === authenticatedPlayer?.id,
  )

const referenceDate = new Date()

const roundDate = activeRound
  ? new Date(activeRound.scheduledAt)
  : getNextRoundDate(referenceDate)

const formattedRoundDate =
  formatRoundDate(roundDate)

const confirmationWindowStatus =
  !activeRound || activeRound.status !== 'scheduled'
    ? 'closed'
    : referenceDate <
        new Date(activeRound.confirmationOpensAt)
      ? 'not-started'
      : referenceDate <=
          new Date(activeRound.confirmationClosesAt)
        ? 'open'
        : 'closed'

const isConfirmationOpen =
  confirmationWindowStatus === 'open'

const canBuildLineup = Boolean(
  activeRound &&
    activeRound.status === 'scheduled' &&
    referenceDate < new Date(activeRound.resultsOpenAt),
)

const isResultsOpen = Boolean(
  activeRound &&
    activeRound.status !== 'cancelled' &&
    referenceDate >=
      new Date(activeRound.resultsOpenAt),
)

const isEvaluationClosed = Boolean(
  activeRound &&
    (activeRound.evaluationClosedAt !== null ||
      referenceDate >=
        new Date(activeRound.evaluationClosesAt)),
)

const isEvaluationOpen = Boolean(
  activeRound &&
    activeRound.status === 'scheduled' &&
    referenceDate >=
      new Date(activeRound.resultsOpenAt) &&
    !isEvaluationClosed,
)

let evaluationStatusText =
  'Não há uma rodada ativa para avaliação.'

if (
  activeRound &&
  activeRound.status === 'scheduled' &&
  !isEvaluationClosed &&
  referenceDate < new Date(activeRound.resultsOpenAt)
) {
  evaluationStatusText =
    'As avaliações estarão disponíveis após o jogo.'
}

if (isEvaluationOpen) {
  evaluationStatusText =
    'Avalie os demais participantes antes do encerramento da janela.'
}

if (activeRound && !isEvaluationOpen) {
  const evaluationHasNotStarted =
    activeRound.status === 'scheduled' &&
    !isEvaluationClosed &&
    referenceDate < new Date(activeRound.resultsOpenAt)

  if (!evaluationHasNotStarted) {
    evaluationStatusText =
      'A janela de avaliação está encerrada.'
  }
}

let confirmationStatusText = 'Confirmações abertas'

let confirmationDeadlineText =
  'Você pode responder ou alterar sua escolha até segunda-feira, às 16h.'

if (confirmationWindowStatus === 'not-started') {
  confirmationStatusText =
    'Confirmações ainda não abertas'

  confirmationDeadlineText =
    'As confirmações abrem na terça-feira, às 21h.'
}

if (confirmationWindowStatus === 'closed') {
  confirmationStatusText =
    'Confirmações encerradas'

  confirmationDeadlineText =
    'O prazo de confirmação encerrou na segunda-feira, às 16h.'
}

  const currentPlayerConfirmation =
  currentPlayer?.confirmation

  useEffect(() => {
  async function restoreAuthenticatedGroup() {
    const { data: sessionData } =
      await supabase.auth.getSession()

    const user = sessionData.session?.user

if (!user) {
  setAuthStatus('anonymous')
  return
}

setAuthStatus('authenticated')

    const {
      data: player,
      error: playerError,
    } = await supabase
      .from('players')
      .select('id, name, nickname, avatar_url')
      .eq('auth_user_id', user.id)
      .maybeSingle()

    if (playerError || !player) {
      return
    }

    setAuthenticatedPlayer(player)

    const {
      data: memberships,
      error: membershipsError,
    } = await supabase
      .from('group_members')
      .select(`
        role,
        active,
        groups (
          id,
          name
        )
      `)
      .eq('player_id', player.id)
      .eq('active', true)
      .overrideTypes<
        AuthenticatedGroupMembership[],
        { merge: false }
      >()

    if (
      membershipsError ||
      !memberships
    ) {
      return
    }

    setAuthenticatedGroupMemberships(
      memberships,
    )
  }

  restoreAuthenticatedGroup()
}, [])

useEffect(() => {
  async function loadGroupPlayers() {
    if (!activeGroup || !authenticatedPlayer) {
      setPlayers([])
      setRoundAssignments([])
      return
    }

    const { data, error } = await supabase
      .from('group_members')
      .select(`
        role,
        players (
          id,
          name,
          nickname,
          auth_user_id,
          avatar_url
        )
      `)
      .eq('group_id', activeGroup.id)
      .eq('active', true)
      .overrideTypes<
        GroupRosterRow[],
        { merge: false }
      >()

    if (error) {
      console.error(
        'Erro ao carregar jogadores:',
        error,
      )
      showNotice(
        'error',
        supabaseErrorMessage('carregar os jogadores do grupo', error),
      )
      return
    }

    const loadedPlayers: Player[] =
      data.flatMap((membership) => {
        const player = membership.players

        if (!player) {
          return []
        }

        return [
          {
            id: player.id,
            name:
              player.nickname ??
              player.name,
            role: membership.role,
            confirmation: 'pending',
            hasAccount: player.auth_user_id !== null,
            avatarUrl: player.avatar_url,
          },
        ]
      })

    setPlayers(loadedPlayers)
  }

  void loadGroupPlayers()
}, [activeGroup?.id, authenticatedPlayer?.id, showNotice, rosterVersion])

useEffect(() => {
  let ignoreResult = false

  async function loadActiveRound() {
    activeRoundIdRef.current = undefined
    setActiveRound(null)
    setRoundAssignments([])
    setRoundResult(null)

    if (!activeGroup) {
      return
    }

    const { error: ensureRoundError } =
      await supabase.rpc(
        'ensure_group_active_round',
        {
          target_group_id: activeGroup.id,
        },
      )

    if (ignoreResult) {
      return
    }

    if (ensureRoundError) {
      console.error(
        'Erro ao garantir rodada ativa do grupo:',
        ensureRoundError,
      )
    }

    const now = new Date().toISOString()

    const { data, error } = await supabase
      .from('rounds')
      .select(`
        id,
        group_id,
        scheduled_at,
        ends_at,
        confirmation_opens_at,
        confirmation_closes_at,
        results_open_at,
        evaluation_closes_at,
        evaluation_closed_at,
        status
      `)
      .eq('group_id', activeGroup.id)
      .gte('evaluation_closes_at', now)
      .eq('status', 'scheduled')
      .order('scheduled_at', {
        ascending: true,
      })
      .limit(1)
      .maybeSingle()

    if (ignoreResult) {
      return
    }

    if (error) {
      console.error(
        'Erro ao carregar rodada:',
        error,
      )
      showNotice(
        'error',
        supabaseErrorMessage('carregar a rodada', error),
      )

      setActiveRound(null)
      return
    }

    if (!data) {
      setActiveRound(null)
      return
    }

    activeRoundIdRef.current = data.id

    setActiveRound({
      id: data.id,
      groupId: data.group_id,
      scheduledAt: data.scheduled_at,
      endsAt: data.ends_at,
      confirmationOpensAt:
        data.confirmation_opens_at,
      confirmationClosesAt:
        data.confirmation_closes_at,
      resultsOpenAt: data.results_open_at,
      evaluationClosesAt:
        data.evaluation_closes_at,
      evaluationClosedAt:
        data.evaluation_closed_at,
      status: data.status,
    })
  }

  void loadActiveRound()

  return () => {
    ignoreResult = true
    activeRoundIdRef.current = undefined
  }
}, [activeGroup?.id, showNotice, roundVersion])

useEffect(() => {
  async function loadRoundConfirmations() {
    if (!activeRoundId || players.length === 0) {
      return
    }

    const { data, error } = await supabase
      .from('round_confirmations')
      .select('player_id, status')
      .eq('round_id', activeRoundId)
      .overrideTypes<
        RoundConfirmationRow[],
        { merge: false }
      >()

    if (error) {
      console.error(
        'Erro ao carregar confirmações da rodada:',
        error,
      )
      showNotice(
        'error',
        supabaseErrorMessage('carregar as confirmações', error),
      )
      return
    }

    const confirmationsByPlayerId = new Map(
      data.map((confirmation) => [
        confirmation.player_id,
        confirmation.status,
      ]),
    )

    setPlayers((currentPlayers) =>
      currentPlayers.map((player) => ({
        ...player,
        confirmation:
          confirmationsByPlayerId.get(player.id) ??
          'pending',
      })),
    )
  }

  void loadRoundConfirmations()
}, [activeRoundId, players.length, showNotice])

useEffect(() => {
  let ignoreResult = false

  async function loadRoundAssignments() {
    if (!activeRoundId || players.length === 0) {
      return
    }

    const { data, error } = await supabase
      .from('round_assignments')
      .select('player_id, team, position')
      .eq('round_id', activeRoundId)
      .overrideTypes<
        RoundAssignmentRow[],
        { merge: false }
      >()

    if (ignoreResult) {
      return
    }

    if (error) {
      console.error(
        'Erro ao carregar formação da rodada:',
        error,
      )
      showNotice(
        'error',
        supabaseErrorMessage('carregar a formação dos times', error),
      )
      return
    }

    if (data.length === 0) {
      const previousAssignments =
        activeGroupId && activeRoundScheduledAt
          ? await loadPreviousRoundAssignments(
              activeGroupId,
              activeRoundScheduledAt,
            )
          : []

      if (ignoreResult) {
        return
      }

      const repeatedAssignments = lineupFromPreviousRound(
        previousAssignments,
        players,
      )
      const initialAssignments =
        repeatedAssignments.length > 0
          ? repeatedAssignments
          : createInitialRoundAssignments(players)

      setRoundAssignments(initialAssignments)

      if (
        currentPlayer?.role !== 'admin' ||
        initialAssignments.length === 0 ||
        assignmentMaterializationAttemptsRef.current.has(
          activeRoundId,
        )
      ) {
        return
      }

      assignmentMaterializationAttemptsRef.current.add(
        activeRoundId,
      )

      const updatedAt = new Date().toISOString()
      const { error: materializationError } = await supabase
        .from('round_assignments')
        .upsert(
          initialAssignments.map((assignment) => ({
            round_id: activeRoundId,
            player_id: assignment.playerId,
            team: assignment.team,
            position: assignment.position,
            updated_at: updatedAt,
          })),
          {
            onConflict: 'round_id,player_id',
            ignoreDuplicates: true,
          },
        )

      if (materializationError) {
        console.error(
          'Erro ao materializar formação inicial da rodada:',
          materializationError,
        )
        return
      }

      if (ignoreResult) {
        return
      }

      const {
        data: persistedAssignments,
        error: persistedAssignmentsError,
      } = await supabase
        .from('round_assignments')
        .select('player_id, team, position')
        .eq('round_id', activeRoundId)
        .overrideTypes<
          RoundAssignmentRow[],
          { merge: false }
        >()

      if (ignoreResult) {
        return
      }

      if (persistedAssignmentsError) {
        console.error(
          'Erro ao confirmar materialização da formação da rodada:',
          persistedAssignmentsError,
        )
        return
      }

      if (persistedAssignments.length === 0) {
        console.error(
          'A materialização da formação da rodada não retornou registros persistidos.',
        )
        return
      }

      if (activeRoundIdRef.current !== activeRoundId) {
        return
      }

      setRoundAssignments(
        persistedAssignments.map((assignment) => ({
          playerId: assignment.player_id,
          team: assignment.team,
          position: assignment.position,
        })),
      )
      return
    }

    setRoundAssignments(
      data.map((assignment) => ({
        playerId: assignment.player_id,
        team: assignment.team,
        position: assignment.position,
      })),
    )
  }

  void loadRoundAssignments()

  return () => {
    ignoreResult = true
  }
}, [
  activeGroupId,
  activeRoundId,
  activeRoundScheduledAt,
  currentPlayer?.role,
  players,
  showNotice,
])

useEffect(() => {
  let ignoreResult = false

  async function loadRoundResult() {
    if (!activeRoundId) {
      return
    }

    const { data, error } = await supabase
      .from('round_results')
      .select('blue_score, black_score')
      .eq('round_id', activeRoundId)
      .maybeSingle()
      .overrideTypes<
        RoundResultRow | null,
        { merge: false }
      >()

    if (ignoreResult) {
      return
    }

    if (error) {
      console.error(
        'Erro ao carregar resultado da rodada:',
        error,
      )
      showNotice(
        'error',
        supabaseErrorMessage('carregar o placar', error),
      )
      return
    }

    if (!data) {
      setRoundResult(null)
      return
    }

    setRoundResult({
      blueScore: data.blue_score,
      blackScore: data.black_score,
    })
  }

  void loadRoundResult()

  return () => {
    ignoreResult = true
  }
}, [activeRoundId, showNotice])

useEffect(() => {
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange(
    (event) => {
      if (event === 'SIGNED_IN') {
        setAuthStatus('authenticated')
      }

      if (event === 'SIGNED_OUT') {
        activeRoundIdRef.current = undefined
        assignmentMaterializationAttemptsRef.current.clear()
        setActiveRound(null)
        setAuthenticatedPlayer(null)
        setAuthenticatedGroupMemberships([])
        setPlayers([])
        setRoundAssignments([])
        setRoundResult(null)
        setAuthStatus('anonymous')
      }
    },
  )

  return () => {
    subscription.unsubscribe()
  }
}, [])

  const insideCount = players.filter(
    (player) => player.confirmation === 'inside',
  ).length

  const outsideCount = players.filter(
    (player) => player.confirmation === 'outside',
  ).length

  const pendingCount = players.filter(
    (player) => player.confirmation === 'pending',
  ).length

  const {
    guests: roundGuests,
    maxPlayers,
    addGuest,
    removeGuest,
    setMaxPlayers,
    guestFeeCents,
    pixKey: groupPixKey,
    setGuestPaid,
  } = useRoundGuests(activeRoundId ?? null, activeGroupId ?? null)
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
  const roundSchedule = useRoundSchedule(activeGroupId ?? null, roundVersion, reloadRound)
  const scheduleTimeZone = roundSchedule.schedule?.timeZone ?? defaultTimeZone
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
  const isAdmin = currentPlayer?.role === 'admin'
  const roundClosing = useRoundClosing(activeGroupId ?? null, isAdmin, roundVersion, reloadRound)
  const isRoundOver = Boolean(
    activeRound &&
      activeRound.status === 'scheduled' &&
      referenceDate >= new Date(activeRound.resultsOpenAt),
  )
  const location = useLocation()
  const wallUnread = useWallUnread(
    activeGroupId ?? null,
    authenticatedPlayer?.id ?? null,
    location.pathname === '/mural',
  )
  const isGuestListOpen = Boolean(
    activeRound &&
      activeRound.status === 'scheduled' &&
      referenceDate < new Date(activeRound.endsAt),
  )

  async function handleConfirmation(
  newConfirmation: Exclude<
    ConfirmationStatus,
    'pending'
  >,
) {
  if (
    !isConfirmationOpen ||
    !authenticatedPlayer ||
    !activeRound ||
    isSavingConfirmationRef.current
  ) {
    return
  }

  isSavingConfirmationRef.current = true

  const { error } = await supabase
    .from('round_confirmations')
    .upsert(
      {
        round_id: activeRound.id,
        player_id: authenticatedPlayer.id,
        status: newConfirmation,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: 'round_id,player_id',
      },
    )

  isSavingConfirmationRef.current = false

  if (error) {
    console.error(
      'Erro ao salvar confirmação da rodada:',
      error,
    )
    showNotice(
      'error',
      supabaseErrorMessage('salvar sua presença', error),
    )
    return
  }

  setPlayers((currentPlayers) =>
    currentPlayers.map((player) => {
      if (
        player.id === authenticatedPlayer.id
      ) {
        return {
          ...player,
          confirmation: newConfirmation,
        }
      }

      return player
    }),
  )
}

function handleAuthenticated(
  player: AuthenticatedPlayer,
  memberships: AuthenticatedGroupMembership[],
) {
  setAuthenticatedPlayer(player)
  setAuthenticatedGroupMemberships(memberships)
  setAuthStatus('authenticated')
}

function handleNicknameChanged(nickname: string | null) {
  if (!authenticatedPlayer) {
    return
  }

  const playerId = authenticatedPlayer.id
  const displayName = nickname ?? authenticatedPlayer.name

  setAuthenticatedPlayer((currentPlayer) =>
    currentPlayer ? { ...currentPlayer, nickname } : currentPlayer,
  )
  setPlayers((currentPlayers) =>
    currentPlayers.map((player) =>
      player.id === playerId
        ? { ...player, name: displayName }
        : player,
    ),
  )
}

function handleAvatarChanged(avatarPath: string | null) {
  if (!authenticatedPlayer) {
    return
  }

  const playerId = authenticatedPlayer.id

  setAuthenticatedPlayer((currentPlayer) =>
    currentPlayer
      ? { ...currentPlayer, avatar_url: avatarPath }
      : currentPlayer,
  )
  setPlayers((currentPlayers) =>
    currentPlayers.map((player) =>
      player.id === playerId
        ? { ...player, avatarUrl: avatarPath }
        : player,
    ),
  )
}

function handleSignedOut() {
  activeRoundIdRef.current = undefined
  assignmentMaterializationAttemptsRef.current.clear()
  setAuthenticatedPlayer(null)
  setAuthenticatedGroupMemberships([])
  setPlayers([])
  setRoundAssignments([])
  setRoundResult(null)
  setAuthStatus('anonymous')
  setActiveRound(null)
}

function handleEvaluationClosed(
  roundId: string,
  closedAt: string,
) {
  setActiveRound((currentRound) => {
    if (
      !currentRound ||
      currentRound.id !== roundId
    ) {
      return currentRound
    }

    return {
      ...currentRound,
      evaluationClosedAt: closedAt,
    }
  })
}

async function handleSwapPlayers(
  firstPlayerId: string,
  secondPlayerId: string,
) {
  if (
    currentPlayer?.role !== 'admin' ||
    !activeRound
  ) {
    return
  }

  if (firstPlayerId === secondPlayerId) {
    return
  }

  const roundId = activeRound.id

  const nextAssignments = roundAssignments.map(
    (assignment) => {
      if (assignment.playerId === firstPlayerId) {
        return {
          ...assignment,
          playerId: secondPlayerId,
        }
      }

      if (assignment.playerId === secondPlayerId) {
        return {
          ...assignment,
          playerId: firstPlayerId,
        }
      }

      return assignment
    },
  )

  const updatedAt = new Date().toISOString()

  const { error } = await supabase
    .from('round_assignments')
    .upsert(
      nextAssignments.map((assignment) => ({
        round_id: roundId,
        player_id: assignment.playerId,
        team: assignment.team,
        position: assignment.position,
        updated_at: updatedAt,
      })),
      {
        onConflict: 'round_id,player_id',
      },
    )

  if (error) {
    console.error(
      'Erro ao salvar formação da rodada:',
      error,
    )
    showNotice(
      'error',
      supabaseErrorMessage('trocar os jogadores de time', error),
    )
    return
  }

  if (activeRoundIdRef.current !== roundId) {
    return
  }

  setRoundAssignments(nextAssignments)
}

async function handleSaveRoundResult(
  blueScore: number,
  blackScore: number,
) {
  if (
    !isResultsOpen ||
    currentPlayer?.role !== 'admin' ||
    !activeRound ||
    !authenticatedPlayer
  ) {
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

  const roundId = activeRound.id

  const { error } = await supabase
    .from('round_results')
    .upsert(
      {
        round_id: roundId,
        blue_score: blueScore,
        black_score: blackScore,
        updated_by: authenticatedPlayer.id,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: 'round_id',
      },
    )

  if (error) {
    console.error(
      'Erro ao salvar resultado da rodada:',
      error,
    )
    showNotice(
      'error',
      supabaseErrorMessage('salvar o placar', error),
    )
    return
  }

  if (activeRoundIdRef.current !== roundId) {
    return
  }

  setRoundResult({
    blueScore,
    blackScore,
  })
  showNotice('success', 'Placar salvo.')
}

if (authStatus === 'loading') {
  return (
    <main>
      <p>Carregando 10 e Faixa...</p>
    </main>
  )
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
    return (
      <p className="app-loading" role="status">
        Carregando...
      </p>
    )
  }

  if (authStatus !== 'authenticated') {
    return <Navigate to={loginPath} replace />
  }

  return element
}

return (
  <main className="app">
    <header className="app-header">
      <Link className="brand" to="/" aria-label="10 e Faixa, início">
        <BrandLogo size={40} />
        <span className="brand__name">
          10 <span className="brand__e">e</span> Faixa
        </span>
      </Link>

      {authenticatedPlayer && (
        <Link
          className="profile-button"
          to={loginPath}
          aria-label="Sua conta"
        >
          {authenticatedPlayer.avatar_url ? (
            <AvatarContent
              name={profileInitials}
              avatarPath={authenticatedPlayer.avatar_url}
            />
          ) : (
            profileInitials
          )}
        </Link>
      )}
    </header>

    <Suspense
      fallback={
        <p className="app-loading" role="status">
          Carregando...
        </p>
      }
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
            outsideCount={outsideCount}
            pendingCount={pendingCount}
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
      onAuthenticated={handleAuthenticated}
      onSignedOut={handleSignedOut}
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
            onSwapPlayers={handleSwapPlayers}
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
            roundId={activeRoundId ?? null}
            groupId={activeGroupId ?? null}
            isReady={Boolean(currentPlayer)}
            isAdmin={currentPlayer?.role === 'admin'}
            canBuildLineup={canBuildLineup}
            formattedRoundDate={formattedRoundDate}
            players={rosterPlayers}
            assignments={roundAssignments}
            onSaved={(lineup) => {
              setRoundAssignments(lineup)
              showNotice('success', 'Times salvos.')
            }}
          />
          )}
      />

      <Route
        path="/jogos/ao-vivo"
        element={protect(
          <LiveMatchPage
            roundId={activeRoundId ?? null}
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
              roundId={activeRoundId ?? null}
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
              roundId={activeRoundId ?? null}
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
              onEvaluationClosed={
                handleEvaluationClosed
              }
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
            onRosterChanged={() =>
              setRosterVersion((version) => version + 1)
            }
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

    {authStatus === 'authenticated' && <BottomNavigation wallUnread={wallUnread} />}
  </main>
)
}

export default App

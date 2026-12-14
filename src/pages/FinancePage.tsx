import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { AvatarContent } from '../components/AvatarContent'
import { ShareActions } from '../components/ShareActions'
import type { Player } from '../data/players'
import type { AppNoticeKind } from '../hooks/useAppNotice'
import { PixKey } from '../components/PixKey'
import { supabase } from '../lib/supabase'
import {
  buildChargeShareText,
  cashBalance,
  centsToInput,
  defaultFinanceSettings,
  formatCents,
  formatMonthLabel,
  formatShortDate,
  memberSituation,
  monthKeyFromDate,
  parseBrlToCents,
  shiftMonth,
  situationLabels,
  summarizeMonth,
  todayIso,
  type CashEntry,
  type FinanceSettings,
  type MemberMonthSituation,
  type MonthlyPayment,
  type PaymentStatus,
} from '../utils/finance'
import { supabaseErrorMessage } from '../utils/supabaseErrorMessage'

type FinancePageProps = {
  groupId: string | null
  groupName: string
  isAdmin: boolean
  players: Player[]
  currentPlayerId: string | null
  onNotice: (kind: AppNoticeKind, message: string) => void
}

type FinanceData = {
  settings: FinanceSettings
  payments: MonthlyPayment[]
  entries: CashEntry[]
}

type SettingsRow = {
  monthly_fee_cents: number
  due_day: number
  pix_key: string | null
  guest_fee_cents: number | null
}

type PaymentRow = {
  player_id: string
  reference_month: string
  status: PaymentStatus
  amount_cents: number
}

type EntryRow = {
  id: string
  kind: 'in' | 'out'
  amount_cents: number
  description: string
  occurred_on: string
}

const situationOrder: Record<MemberMonthSituation, number> = {
  late: 0,
  pending: 1,
  paid: 2,
  exempt: 3,
}

export function FinancePage({
  groupId,
  groupName,
  isAdmin,
  players,
  currentPlayerId,
  onNotice,
}: FinancePageProps) {
  const [monthKey, setMonthKey] = useState(() =>
    monthKeyFromDate(new Date()),
  )
  const [data, setData] = useState<FinanceData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [openMenuPlayerId, setOpenMenuPlayerId] = useState<string | null>(
    null,
  )
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [isEntryFormOpen, setIsEntryFormOpen] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  useEffect(() => {
    if (!groupId) {
      return
    }

    let ignoreResult = false

    async function loadFinance() {
      const [settingsResult, paymentsResult, entriesResult] =
        await Promise.all([
          supabase
            .from('group_finance_settings')
            .select('monthly_fee_cents, due_day, pix_key, guest_fee_cents')
            .eq('group_id', groupId)
            .maybeSingle(),
          supabase
            .from('member_monthly_payments')
            .select('player_id, reference_month, status, amount_cents')
            .eq('group_id', groupId),
          supabase
            .from('group_cash_entries')
            .select('id, kind, amount_cents, description, occurred_on')
            .eq('group_id', groupId)
            .order('occurred_on', { ascending: false })
            .order('created_at', { ascending: false }),
        ])

      if (ignoreResult) {
        return
      }

      const failure =
        settingsResult.error ?? paymentsResult.error ?? entriesResult.error

      if (failure) {
        console.error('Erro ao carregar o financeiro:', failure)
        setLoadError(
          supabaseErrorMessage('carregar o caixa', failure),
        )
        return
      }

      const settingsRow = settingsResult.data as SettingsRow | null

      setLoadError(null)
      setData({
        settings: settingsRow
          ? {
              monthlyFeeCents: settingsRow.monthly_fee_cents,
              dueDay: settingsRow.due_day,
              pixKey: settingsRow.pix_key,
              guestFeeCents: Number(settingsRow.guest_fee_cents ?? 0) || 0,
            }
          : defaultFinanceSettings,
        payments: ((paymentsResult.data ?? []) as PaymentRow[]).map(
          (row) => ({
            playerId: row.player_id,
            referenceMonth: row.reference_month,
            status: row.status,
            amountCents: row.amount_cents,
          }),
        ),
        entries: ((entriesResult.data ?? []) as EntryRow[]).map((row) => ({
          id: row.id,
          kind: row.kind,
          amountCents: row.amount_cents,
          description: row.description,
          occurredOn: row.occurred_on,
        })),
      })
    }

    void loadFinance()

    return () => {
      ignoreResult = true
    }
  }, [groupId, version])

  const settings = data?.settings ?? defaultFinanceSettings
  const payments = useMemo(() => data?.payments ?? [], [data])
  const entries = useMemo(() => data?.entries ?? [], [data])

  const monthPayments = useMemo(
    () =>
      new Map(
        payments
          .filter((payment) => payment.referenceMonth === monthKey)
          .map((payment) => [payment.playerId, payment]),
      ),
    [payments, monthKey],
  )

  const memberRows = useMemo(
    () =>
      players
        .map((player) => ({
          player,
          situation: memberSituation(
            monthPayments.get(player.id),
            monthKey,
            settings.dueDay,
          ),
        }))
        .sort(
          (first, second) =>
            situationOrder[first.situation] -
              situationOrder[second.situation] ||
            first.player.name.localeCompare(second.player.name, 'pt-BR'),
        ),
    [players, monthPayments, monthKey, settings.dueDay],
  )

  const summary = summarizeMonth(
    players.map((player) => player.id),
    payments,
    entries,
    monthKey,
    settings.monthlyFeeCents,
  )
  const balance = cashBalance(payments, entries)
  const monthEntries = entries.filter((entry) =>
    entry.occurredOn.startsWith(monthKey.slice(0, 7)),
  )
  const settledCount = summary.paidCount + summary.exemptCount
  const progress =
    players.length > 0 ? Math.round((settledCount / players.length) * 100) : 0
  const myRow = memberRows.find((row) => row.player.id === currentPlayerId)
  const openNames = memberRows
    .filter((row) => row.situation === 'late' || row.situation === 'pending')
    .map((row) => row.player.name)
  const monthLabel = formatMonthLabel(monthKey)
  const monthTitle = monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1)
  const isCurrentMonth = monthKey === monthKeyFromDate(new Date())

  async function handleSetPayment(
    playerId: string,
    status: PaymentStatus | null,
  ) {
    if (!groupId) {
      return
    }

    setBusyKey(`payment-${playerId}`)
    const { error } = await supabase.rpc('admin_set_monthly_payment', {
      target_group_id: groupId,
      target_player_id: playerId,
      target_month: monthKey,
      new_status: status,
    })
    setBusyKey(null)
    setOpenMenuPlayerId(null)

    if (error) {
      console.error('Erro ao marcar pagamento:', error)
      onNotice(
        'error',
        supabaseErrorMessage('salvar o pagamento', error),
      )
      return
    }

    setVersion((current) => current + 1)
  }

  async function handleDeleteEntry(entryId: string) {
    setBusyKey(`entry-${entryId}`)
    const { error } = await supabase.rpc('admin_delete_cash_entry', {
      target_entry_id: entryId,
    })
    setBusyKey(null)
    setConfirmDeleteId(null)

    if (error) {
      console.error('Erro ao apagar lançamento:', error)
      onNotice(
        'error',
        supabaseErrorMessage('apagar o lançamento', error),
      )
      return
    }

    onNotice('success', 'Lançamento apagado.')
    setVersion((current) => current + 1)
  }

  if (!groupId) {
    return (
      <section className="finance-page">
        <p className="app-loading" role="status">
          Carregando...
        </p>
      </section>
    )
  }

  return (
    <section className="finance-page">
      <div className="page-heading">
        <p className="eyebrow">{groupName}</p>
        <h1>Caixa</h1>
        <p>Mensalidades e o dinheiro do grupo, tudo às claras.</p>
      </div>

      {loadError && (
        <p className="login-message login-message--error" role="alert">
          {loadError}
        </p>
      )}

      <section className="finance-hero" aria-label="Resumo do caixa">
        <p className="finance-hero__label">Saldo do caixa</p>
        <p
          className={`finance-hero__balance ${
            balance < 0 ? 'finance-hero__balance--negative' : ''
          }`}
          data-testid="finance-balance"
        >
          {data ? formatCents(balance) : '...'}
        </p>

        <div className="finance-month-switch">
          <button
            type="button"
            aria-label="Mês anterior"
            onClick={() => setMonthKey((current) => shiftMonth(current, -1))}
          >
            ‹
          </button>
          <span aria-live="polite">{monthTitle}</span>
          <button
            type="button"
            aria-label="Próximo mês"
            onClick={() => setMonthKey((current) => shiftMonth(current, 1))}
          >
            ›
          </button>
        </div>

        <dl className="finance-hero__stats">
          <div>
            <dt>Mensalidades</dt>
            <dd className="is-in">+{formatCents(summary.receivedCents)}</dd>
          </div>
          <div>
            <dt>Entradas</dt>
            <dd className="is-in">+{formatCents(summary.cashInCents)}</dd>
          </div>
          <div>
            <dt>Saídas</dt>
            <dd className="is-out">−{formatCents(summary.cashOutCents)}</dd>
          </div>
        </dl>
      </section>

      {myRow && (
        <section
          className={`players-card finance-me finance-me--${myRow.situation}`}
          aria-label="Sua mensalidade"
        >
          <div className="finance-me__top">
            <div>
              <p className="eyebrow">Sua mensalidade · {monthLabel}</p>
              <h2>
                {myRow.situation === 'paid' && 'Tudo certo, está paga ✅'}
                {myRow.situation === 'exempt' && 'Você está isento este mês'}
                {myRow.situation === 'pending' &&
                  (settings.monthlyFeeCents > 0
                    ? `${formatCents(settings.monthlyFeeCents)} até o dia ${settings.dueDay}`
                    : `Vence dia ${settings.dueDay}`)}
                {myRow.situation === 'late' && 'Está atrasada'}
              </h2>
            </div>
            <span className={`finance-chip finance-chip--${myRow.situation}`}>
              {situationLabels[myRow.situation]}
            </span>
          </div>

          {(myRow.situation === 'pending' || myRow.situation === 'late') &&
            settings.pixKey && <PixKey pixKey={settings.pixKey} />}
        </section>
      )}

      <section className="players-card finance-members">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Mensalidades</p>
            <h2>
              {settledCount} de {players.length} em dia
            </h2>
          </div>
          {settings.monthlyFeeCents > 0 && (
            <span className="finance-fee-tag">
              {formatCents(settings.monthlyFeeCents)} · dia {settings.dueDay}
            </span>
          )}
        </div>

        <div
          className="finance-progress"
          role="progressbar"
          aria-label="Mensalidades em dia"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
        >
          <span style={{ width: `${progress}%` }} />
        </div>

        {summary.missingCents > 0 && (
          <p className="finance-missing">
            Falta receber {formatCents(summary.missingCents)}
          </p>
        )}

        <ul className="finance-member-list">
          {memberRows.map(({ player, situation }) => {
            const isMenuOpen = openMenuPlayerId === player.id
            const isBusy = busyKey === `payment-${player.id}`

            return (
              <li key={player.id} className="finance-member">
                <div className="finance-member__row">
                  <Link
                    className="finance-member__identity"
                    to={`/jogadores/${player.id}`}
                  >
                    <span className="player-avatar">
                      <AvatarContent
                        name={player.name}
                        avatarPath={player.avatarUrl}
                      />
                    </span>
                    <span>
                      {player.name}
                      {player.id === currentPlayerId && (
                        <span className="ranking-me-tag">você</span>
                      )}
                    </span>
                  </Link>

                  {isAdmin ? (
                    <button
                      type="button"
                      className={`finance-chip finance-chip--${situation} finance-chip--button`}
                      aria-expanded={isMenuOpen}
                      aria-label={`${player.name}: ${situationLabels[situation]}. Mudar`}
                      disabled={isBusy}
                      onClick={() =>
                        setOpenMenuPlayerId(isMenuOpen ? null : player.id)
                      }
                    >
                      {isBusy ? 'Salvando...' : situationLabels[situation]}
                    </button>
                  ) : (
                    <span className={`finance-chip finance-chip--${situation}`}>
                      {situationLabels[situation]}
                    </span>
                  )}
                </div>

                {isAdmin && isMenuOpen && (
                  <div
                    className="finance-member__menu"
                    role="group"
                    aria-label={`Situação de ${player.name}`}
                  >
                    <button
                      type="button"
                      className="finance-option finance-option--paid"
                      onClick={() => void handleSetPayment(player.id, 'paid')}
                    >
                      Pagou
                    </button>
                    <button
                      type="button"
                      className="finance-option"
                      onClick={() => void handleSetPayment(player.id, 'exempt')}
                    >
                      Isento
                    </button>
                    <button
                      type="button"
                      className="finance-option"
                      onClick={() => void handleSetPayment(player.id, null)}
                    >
                      Em aberto
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>

        {isAdmin && players.length > 0 && (
          <div className="finance-charge">
            <p className="eyebrow">Cobrar no grupo</p>
            <ShareActions
              label="Cobrar no WhatsApp"
              text={buildChargeShareText({
                groupName,
                monthKey,
                monthlyFeeCents: settings.monthlyFeeCents,
                dueDay: settings.dueDay,
                pixKey: settings.pixKey,
                openPlayerNames: openNames,
              })}
            />
          </div>
        )}
      </section>

      <section className="players-card finance-entries">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Movimentações</p>
            <h2>{monthTitle}</h2>
          </div>
          {isAdmin && !isEntryFormOpen && (
            <button
              type="button"
              className="manage-button"
              onClick={() => setIsEntryFormOpen(true)}
            >
              + Lançar
            </button>
          )}
        </div>

        {isAdmin && isEntryFormOpen && (
          <CashEntryForm
            groupId={groupId}
            defaultDate={
              isCurrentMonth ? todayIso() : `${monthKey.slice(0, 7)}-01`
            }
            onCancel={() => setIsEntryFormOpen(false)}
            onSaved={(kind) => {
              setIsEntryFormOpen(false)
              onNotice(
                'success',
                kind === 'in' ? 'Entrada lançada.' : 'Saída lançada.',
              )
              setVersion((current) => current + 1)
            }}
          />
        )}

        <ul className="finance-entry-list">
          {summary.receivedCents > 0 && (
            <li className="finance-entry">
              <span className="finance-entry__icon is-in" aria-hidden="true">
                ⚽
              </span>
              <span className="finance-entry__text">
                <strong>Mensalidades</strong>
                <small>
                  {summary.paidCount === 1
                    ? '1 pagamento'
                    : `${summary.paidCount} pagamentos`}
                </small>
              </span>
              <span className="finance-entry__amount is-in">
                +{formatCents(summary.receivedCents)}
              </span>
            </li>
          )}

          {monthEntries.map((entry) => (
            <li key={entry.id} className="finance-entry">
              <span
                className={`finance-entry__icon ${
                  entry.kind === 'in' ? 'is-in' : 'is-out'
                }`}
                aria-hidden="true"
              >
                {entry.kind === 'in' ? '↓' : '↑'}
              </span>
              <span className="finance-entry__text">
                <strong>{entry.description}</strong>
                <small>{formatShortDate(entry.occurredOn)}</small>
              </span>
              <span
                className={`finance-entry__amount ${
                  entry.kind === 'in' ? 'is-in' : 'is-out'
                }`}
              >
                {entry.kind === 'in' ? '+' : '−'}
                {formatCents(entry.amountCents)}
              </span>
              {isAdmin &&
                (confirmDeleteId === entry.id ? (
                  <span className="finance-entry__confirm">
                    <button
                      type="button"
                      className="danger-button"
                      disabled={busyKey === `entry-${entry.id}`}
                      onClick={() => void handleDeleteEntry(entry.id)}
                    >
                      Apagar mesmo
                    </button>
                    <button
                      type="button"
                      className="manage-button"
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Não
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="finance-entry__delete"
                    aria-label={`Apagar ${entry.description}`}
                    onClick={() => setConfirmDeleteId(entry.id)}
                  >
                    ×
                  </button>
                ))}
            </li>
          ))}
        </ul>

        {summary.receivedCents === 0 && monthEntries.length === 0 && (
          <p className="empty-state">Nada lançado neste mês.</p>
        )}
      </section>

      {isAdmin && data && (
        <FinanceSettingsForm
          key={`${settings.monthlyFeeCents}-${settings.dueDay}-${settings.pixKey ?? ''}-${settings.guestFeeCents}`}
          groupId={groupId}
          settings={settings}
          onSaved={() => {
            onNotice('success', 'Configuração do caixa salva.')
            setVersion((current) => current + 1)
          }}
        />
      )}
    </section>
  )
}

function CashEntryForm({
  groupId,
  defaultDate,
  onCancel,
  onSaved,
}: {
  groupId: string
  defaultDate: string
  onCancel: () => void
  onSaved: (kind: 'in' | 'out') => void
}) {
  const [kind, setKind] = useState<'in' | 'out'>('out')
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [occurredOn, setOccurredOn] = useState(defaultDate)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const cents = parseBrlToCents(amount)

    if (!cents || cents <= 0) {
      setError('Digite um valor maior que zero. Ex.: 250,00')
      return
    }

    if (description.trim().length < 2) {
      setError('Escreva o que foi. Ex.: Aluguel da quadra')
      return
    }

    setError(null)
    setIsSaving(true)
    const { error: rpcError } = await supabase.rpc('admin_add_cash_entry', {
      target_group_id: groupId,
      entry_kind: kind,
      entry_amount_cents: cents,
      entry_description: description,
      entry_date: occurredOn || null,
    })
    setIsSaving(false)

    if (rpcError) {
      console.error('Erro ao lançar no caixa:', rpcError)
      setError(
        supabaseErrorMessage('salvar o lançamento', rpcError),
      )
      return
    }

    onSaved(kind)
  }

  return (
    <form className="add-player-form finance-form" onSubmit={handleSubmit}>
      <div
        className="finance-kind"
        role="radiogroup"
        aria-label="Tipo de lançamento"
      >
        <button
          type="button"
          role="radio"
          aria-checked={kind === 'in'}
          className={kind === 'in' ? 'is-selected is-in' : ''}
          onClick={() => setKind('in')}
        >
          Entrada
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={kind === 'out'}
          className={kind === 'out' ? 'is-selected is-out' : ''}
          onClick={() => setKind('out')}
        >
          Saída
        </button>
      </div>

      <label>
        Valor (R$)
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="Ex.: 250,00"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
      </label>

      <label>
        Descrição
        <input
          type="text"
          maxLength={80}
          autoComplete="off"
          placeholder={
            kind === 'out' ? 'Ex.: Aluguel da quadra' : 'Ex.: Avulso do Pedro'
          }
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </label>

      <label>
        Data
        <input
          type="date"
          value={occurredOn}
          onChange={(event) => setOccurredOn(event.target.value)}
        />
      </label>

      {error && (
        <p className="login-message login-message--error" role="alert">
          {error}
        </p>
      )}

      <div className="add-player-form__actions">
        <button
          className="secondary-action-button"
          type="button"
          onClick={onCancel}
        >
          Cancelar
        </button>
        <button
          className="primary-action-button"
          type="submit"
          disabled={isSaving}
        >
          {isSaving ? 'Salvando...' : 'Lançar'}
        </button>
      </div>
    </form>
  )
}

function FinanceSettingsForm({
  groupId,
  settings,
  onSaved,
}: {
  groupId: string
  settings: FinanceSettings
  onSaved: () => void
}) {
  const [fee, setFee] = useState(
    settings.monthlyFeeCents > 0 ? centsToInput(settings.monthlyFeeCents) : '',
  )
  const [dueDay, setDueDay] = useState(String(settings.dueDay))
  const [pixKey, setPixKey] = useState(settings.pixKey ?? '')
  const [guestFee, setGuestFee] = useState(
    settings.guestFeeCents > 0 ? centsToInput(settings.guestFeeCents) : '',
  )
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const cents = fee.trim() ? parseBrlToCents(fee) : 0
    const day = Number(dueDay)

    if (cents === null) {
      setError('Valor da mensalidade inválido. Ex.: 90,00')
      return
    }

    const guestCents = guestFee.trim() ? parseBrlToCents(guestFee) : 0

    if (guestCents === null) {
      setError('Valor do avulso inválido. Ex.: 20,00')
      return
    }

    if (!Number.isInteger(day) || day < 1 || day > 28) {
      setError('O vencimento precisa ser entre o dia 1 e o dia 28.')
      return
    }

    setError(null)
    setIsSaving(true)
    const { error: rpcError } = await supabase.rpc(
      'admin_save_finance_settings',
      {
        target_group_id: groupId,
        new_monthly_fee_cents: cents,
        new_due_day: day,
        new_pix_key: pixKey.trim() || null,
      },
    )
    setIsSaving(false)

    if (rpcError) {
      console.error('Erro ao salvar configuração do caixa:', rpcError)
      setError(
        supabaseErrorMessage('salvar a configuração', rpcError),
      )
      return
    }

    if (guestCents !== settings.guestFeeCents) {
      const { error: guestError } = await supabase.rpc('admin_set_guest_fee', {
        target_group_id: groupId,
        new_guest_fee_cents: guestCents,
      })

      if (guestError) {
        console.error('Erro ao salvar o valor do avulso:', guestError)
        setError(supabaseErrorMessage('salvar o valor do avulso', guestError))
        return
      }
    }

    onSaved()
  }

  return (
    <details
      className="players-card finance-settings"
      open={settings.monthlyFeeCents === 0}
    >
      <summary>
        <span className="eyebrow">Administração</span>
        <strong>Valor, vencimento e Pix</strong>
      </summary>

      <form className="add-player-form finance-form" onSubmit={handleSubmit}>
        <label>
          Mensalidade (R$)
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Ex.: 90,00"
            value={fee}
            onChange={(event) => setFee(event.target.value)}
          />
        </label>

        <label>
          Avulso por jogo (R$) <span className="optional-label">(vazio = não cobra)</span>
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Ex.: 20,00"
            value={guestFee}
            onChange={(event) => setGuestFee(event.target.value)}
          />
        </label>

        <label>
          Vence todo dia
          <input
            type="number"
            min={1}
            max={28}
            inputMode="numeric"
            value={dueDay}
            onChange={(event) => setDueDay(event.target.value)}
          />
        </label>

        <label>
          Chave Pix <span className="optional-label">(aparece para quem deve)</span>
          <input
            type="text"
            maxLength={120}
            autoComplete="off"
            placeholder="E-mail, celular, CPF ou chave aleatória"
            value={pixKey}
            onChange={(event) => setPixKey(event.target.value)}
          />
        </label>

        {error && (
          <p className="login-message login-message--error" role="alert">
            {error}
          </p>
        )}

        <button
          className="primary-action-button"
          type="submit"
          disabled={isSaving}
        >
          {isSaving ? 'Salvando...' : 'Salvar'}
        </button>
      </form>
    </details>
  )
}

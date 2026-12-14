// Edge Function push-reminders: manda os lembretes no celular.
//
// Roda a cada 15 minutos (pg_cron, ver supabase/manual/push_cron.sql).
// Para cada grupo: garante a rodada da semana, vê quais avisos estão no
// momento (logic.ts), marca o aviso como enviado (nunca sai duas vezes) e
// manda para os aparelhos inscritos. Inscrição que o navegador recusou
// (404/410) é apagada.
//
// Segredos (Supabase > Edge Functions > Secrets):
//   VAPID_PRIVATE_KEY  chave privada em JWK (o Joel gera e cola)
//   SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já vêm prontos no Supabase.
//
// Sem verificação de JWT de propósito: chamar à toa só adianta avisos que
// já iam sair, e cada aviso é marcado no banco antes de enviar.

import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { buildPushHTTPRequest } from 'npm:@pushforge/builder@2.0.5'
import { dueReminders, recipientsFor, reminderMessage, type ReminderRound } from './logic.ts'

const adminContact = 'https://10-e-faixa.vercel.app'

type Subscription = { id: string; player_id: string; endpoint: string; p256dh: string; auth: string }

Deno.serve(async () => {
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')

  if (!privateKey) {
    return Response.json({ error: 'VAPID_PRIVATE_KEY não configurada' }, { status: 500 })
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  )
  const now = new Date()
  const report: Record<string, number> = { avisos: 0, enviados: 0, falhas: 0, removidos: 0 }

  const { data: groups, error: groupsError } = await supabase
    .from('groups')
    .select('id, name, timezone')

  if (groupsError) {
    return Response.json({ error: groupsError.message }, { status: 500 })
  }

  for (const group of groups ?? []) {
    // Cria a rodada da semana se ninguém abriu o app ainda.
    await supabase.rpc('ensure_group_active_round', { target_group_id: group.id })

    const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()
    const { data: rounds } = await supabase
      .from('rounds')
      .select('id, group_id, scheduled_at, confirmation_opens_at, confirmation_closes_at, status, cancelled_at, cancel_reason')
      .eq('group_id', group.id)
      .gte('scheduled_at', since)

    for (const due of dueReminders((rounds ?? []) as ReminderRound[], now)) {
      // Marca antes de mandar: se outra execução já marcou, pula.
      const { data: claimed } = await supabase
        .from('push_notifications_sent')
        .upsert({ round_id: due.round.id, kind: due.kind }, { onConflict: 'round_id,kind', ignoreDuplicates: true })
        .select('round_id')

      if (!claimed || claimed.length === 0) {
        continue
      }

      report.avisos += 1

      const { data: members } = await supabase
        .from('group_members')
        .select('player_id')
        .eq('group_id', group.id)
        .eq('active', true)
      const { data: answers } = await supabase
        .from('round_confirmations')
        .select('player_id')
        .eq('round_id', due.round.id)
      const recipients = recipientsFor(
        due.kind,
        (members ?? []).map((item) => item.player_id as string),
        new Set((answers ?? []).map((item) => item.player_id as string)),
      )

      if (recipients.length === 0) {
        continue
      }

      const { data: subscriptions } = await supabase
        .from('push_subscriptions')
        .select('id, player_id, endpoint, p256dh, auth')
        .in('player_id', recipients)
      const message = reminderMessage(due, group.name, group.timezone, now)
      let delivered = 0

      for (const subscription of (subscriptions ?? []) as Subscription[]) {
        try {
          const request = await buildPushHTTPRequest({
            privateJWK: privateKey,
            subscription: {
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh, auth: subscription.auth },
            },
            message: {
              payload: message,
              adminContact,
              options: { ttl: 6 * 60 * 60, urgency: due.kind === 'ultima-chamada' ? 'high' : 'normal' },
            },
          })
          const response = await fetch(request.endpoint, {
            method: 'POST',
            headers: request.headers,
            body: request.body,
          })

          if (response.status === 404 || response.status === 410) {
            await supabase.from('push_subscriptions').delete().eq('id', subscription.id)
            report.removidos += 1
          } else if (response.ok) {
            delivered += 1
            await supabase
              .from('push_subscriptions')
              .update({ last_success_at: now.toISOString() })
              .eq('id', subscription.id)
          } else {
            report.falhas += 1
            console.error('push recusado', response.status, await response.text())
          }
        } catch (error) {
          report.falhas += 1
          console.error('push falhou', error)
        }
      }

      report.enviados += delivered
      await supabase
        .from('push_notifications_sent')
        .update({ recipients: delivered })
        .eq('round_id', due.round.id)
        .eq('kind', due.kind)
    }
  }

  return Response.json(report)
})

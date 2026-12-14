# 10 e Faixa

Plataforma mobile-first para organizar o futebol semanal de um grupo de amigos: confirmação de presença, formação dos times Azul e Preto, placar, avaliações, estatísticas individuais e histórico.

Grupo piloto: **Futebol da Raça** (segundas, 20h às 21h, 18 mensalistas).

## Stack

- React 19 + TypeScript + Vite
- Supabase (Postgres, Auth e Row Level Security)
- React Router

## Como rodar localmente

1. Instale o Node.js 22 (LTS).
2. Instale as dependências:

   ```bash
   npm install
   ```

3. Copie `.env.example` para `.env.local` e preencha com a URL e a chave publishable do seu projeto Supabase (Supabase > Project Settings > API).

   > Nunca commite `.env` ou `.env.local`. Use somente a chave **publishable** (ou `anon`) no front-end. A chave `service_role`/`secret` jamais deve ir para o código do app.

4. Suba o servidor de desenvolvimento:

   ```bash
   npm run dev
   ```

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run lint` | Verifica o código com ESLint |
| `npm run test` | Roda os testes unitários (Vitest) |
| `npm run build` | Checa tipos e gera a versão de produção em `dist/` |
| `npm run preview` | Serve localmente a versão de produção |

O GitHub Actions roda `lint`, `test` e `build` em todo pull request, além do teste de RLS do banco.

## Deploy (Vercel)

1. Na Vercel, importe o repositório (Add New → Project). O framework Vite é detectado sozinho.
2. Em *Environment Variables*, cadastre `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. O `vercel.json` já redireciona todas as rotas para o `index.html`, então atualizar a página em `/jogos` ou `/redefinir-senha` funciona.
4. No Supabase, em *Authentication → URL Configuration*:
   - **Site URL**: a URL de produção (ex.: `https://10-e-faixa.vercel.app`).
   - **Redirect URLs**: `https://10-e-faixa.vercel.app/**` e `http://localhost:5173/**`.

   Sem isso, o link de recuperação de senha volta para o endereço errado.

## Autenticação

- Login por e-mail e senha, com mensagens de erro em português.
- **Esqueci minha senha**: envia um link para `/redefinir-senha`, onde a pessoa define a nova senha.
- A tela `/entrar` vira "Sua conta" quando a pessoa já está logada (trocar senha e sair).
- **Convites**: o admin gera em *Grupo* um link `/convite/<token>` para cada jogador sem conta (vale 14 dias, uso único) e manda no WhatsApp. Quem abre cria a conta ou entra, e a conta fica ligada àquele jogador. Não há cadastro aberto: sem convite, a conta não entra em nenhum grupo.

## Banco de dados

O modelo de dados está documentado em [`docs/modelo-de-dados.md`](docs/modelo-de-dados.md).

Funções (RPC) do Supabase usadas pelo app:

- `ensure_group_active_round`
- `get_player_group_stats`
- `get_group_round_history`
- `get_group_evaluation_ranking`
- `get_round_evaluation_summary`
- `close_round_evaluation`
- `create_group_invite`, `get_group_invite`, `accept_group_invite` (convites)
- `get_group_stats_ranking` (ranking geral no banco; a aba Rankings agora soma as rodadas no próprio app, lendo `rounds`, `round_results`, `round_assignments` e `round_player_stats`, para filtrar por período: geral, ano, mês e mês passado)
- `update_my_nickname` (cada jogador troca só o próprio apelido)
- `admin_add_group_player`, `admin_set_member_active`, `get_group_inactive_members` (admin adiciona, desativa e reativa mensalistas)
- `admin_save_round_lineup` (admin monta os times da rodada antes de os resultados serem liberados)
- `update_my_avatar` (cada jogador troca a própria foto; arquivos no bucket público `avatars`, cada conta só mexe na própria pasta)
- `update_my_avatar_look` (cada jogador personaliza o próprio boneco 3D: pele, cabelo, barba, uniforme, número e chuteira; só valores da lista)
- `add_round_guest` / `remove_round_guest` (mensalista leva até 3 avulsos por rodada; quem levou ou o admin tira até abrir os resultados) e `admin_set_max_players` (vagas por rodada; a lista de espera é calculada no app)
- `create_group_post`, `delete_group_post`, `admin_pin_group_post`, `toggle_post_reaction`, `mark_group_wall_read` (Mural: recados de até 500 letras, reações, até 3 fixados pelo admin; quem escreveu ou o admin apaga)
- `admin_update_game_schedule`, `admin_reschedule_round`, `admin_cancel_round`, `admin_restore_round` (Agenda: dia/horário fixo, remarcar até 3 dias da data original, cancelar com motivo e desfazer; `ensure_group_active_round` pula semanas canceladas e a data original de jogo remarcado)
- `admin_finalize_round`, `admin_reopen_round` (admin encerra a rodada depois do jogo com placar: trava placar, gols, escalação e notas e a próxima rodada já abre; reabre para corrigir até o fim do prazo das notas. `ensure_group_active_round` encerra sozinha a rodada com placar que passou do prazo)
- `admin_set_guest_fee`, `admin_set_guest_paid` (Avulso paga por jogo: valor no Caixa; "Recebi" lança a entrada no caixa e desmarcar apaga o lançamento; se o avulso sair depois de pagar, o dinheiro fica)
- `admin_save_finance_settings`, `admin_set_monthly_payment`, `admin_add_cash_entry`, `admin_delete_cash_entry` (Caixa: só o admin muda; todo o grupo enxerga mensalidades e movimentações)
- `admin_add_match_event`, `admin_remove_match_event`, `admin_control_live_clock`, `admin_finish_live_match` (jogo ao vivo: admin lança gols, assistências, gols contra e defesas; o apito final grava placar e estatísticas)
- `get_player_round_history` (evolução do jogador rodada a rodada; nota só depois que a avaliação fecha e com 3+ notas)

O schema completo (tabelas, constraints, funções, RLS e permissões) está versionado em [`supabase/migrations`](supabase/migrations). A migration `20261213000000_baseline.sql` reproduz o banco de produção exportado em 13/12/2026 e serve para recriar o banco do zero; **não rode ela de novo em produção**. Toda mudança nova no banco entra como uma nova migration.

O teste [`supabase/tests/rls_smoke_test.sql`](supabase/tests/rls_smoke_test.sql) confere as regras de segurança (quem pode confirmar presença, registrar placar, avaliar, ver votos etc.) e roda no CI contra um Postgres limpo. Ele roda dentro de uma transação desfeita no final, mas use só em banco local ou staging.

Para conferir se produção ainda bate com o repositório, rode [`supabase/scripts/exportar-schema.sql`](supabase/scripts/exportar-schema.sql) no SQL Editor do Supabase e compare.

## Desempenho e modo offline

- As telas (menos Início e login) são baixadas à parte (`src/lib/lazyPage.ts`) e pré-carregadas em segundo plano depois que o app abre. Se um arquivo de tela sumir porque saiu versão nova, a página recarrega uma vez sozinha.
- O boneco 3D só começa a baixar quando o navegador fica livre.
- `public/sw.js` (service worker, registrado só em produção): a tela vem da rede e, sem internet, da última versão guardada; `/assets/*` vem do cache. Pedidos ao Supabase não passam por ele.
- `vercel.json`: cache de 1 ano para `/assets/*` (os nomes têm hash), `sw.js` sem cache e cabeçalhos de segurança.

## Boneco 3D

O boneco usa modelos gratuitos da Quaternius (licença CC0): corpo, cabelos e
animações ficam em `public/models/player/` (gerados por
`scripts/player3d/build-assets.mjs`, que explica como refazer). O uniforme é
pintado pelo shader em `src/lib/player3d/kitMaterial.ts`; os lances de
futebol (`motion.ts`) são ligados ao esqueleto em `rig.ts`, com IK nas pernas
para o pé encostar na bola. Para trocar os arquivos 3D, aumente `?v=` em
`character.ts` se precisar furar o cache.

## Lembretes no celular (Web Push)

- Banco: migration `20261214140000_push_notifications.sql` (inscrições por
  aparelho e controle de aviso já enviado).
- Envio: Edge Function `supabase/functions/push-reminders` (regras em
  `logic.ts`, testadas no Vitest), publicada com "Verify JWT" desligado.
  Segredo `VAPID_PRIVATE_KEY` (JWK) em Edge Functions > Secrets.
- Agenda: `supabase/manual/push_cron.sql` (pg_cron a cada 15 min).
- App: chave pública em `src/lib/push.ts` (`configuredKey`) ou na variável
  `VITE_VAPID_PUBLIC_KEY`. Sem chave, o convite não aparece.
- Gerar as chaves: `npx @pushforge/builder vapid` (a privada nunca vai para
  o repositório).

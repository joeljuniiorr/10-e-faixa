import { Link, useNavigate } from 'react-router'

const updatedAt = '14 de dezembro de 2026'

/** Política de privacidade (pública: as lojas pedem um endereço aberto). */
export function PrivacyPage() {
  const navigate = useNavigate()

  return (
    <article className="legal-page">
      <button
        type="button"
        className="legal-page__back"
        onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
      >
        ← Voltar
      </button>

      <p className="eyebrow">10 e Faixa</p>
      <h1>Privacidade e dados</h1>
      <p className="legal-page__updated">Atualizado em {updatedAt}</p>

      <p>
        O 10 e Faixa organiza o futebol semanal de grupos fechados: presença,
        times, placar, estatísticas, caixa e mural. Aqui está, sem letra
        miúda, o que o app guarda e por quê.
      </p>

      <h2>O que guardamos</h2>
      <ul>
        <li><strong>Conta:</strong> e-mail e senha (a senha fica criptografada; ninguém do grupo vê).</li>
        <li><strong>Perfil:</strong> nome, apelido, foto de perfil e o visual do seu boneco, se você escolher.</li>
        <li><strong>Futebol:</strong> presença em cada rodada, time e posição, gols, assistências, defesas, notas das avaliações e placares.</li>
        <li><strong>Grupo:</strong> recados e reações no mural e lançamentos do caixa (mensalidades e avulsos).</li>
        <li><strong>Lembretes:</strong> se você ligar, o endereço de notificação do seu aparelho.</li>
      </ul>

      <h2>Para que usamos</h2>
      <p>
        Só para o app funcionar: mostrar quem vai jogar, montar os times,
        calcular rankings e a sua carta, avisar quando a lista abre e cuidar
        do caixa do grupo. Não vendemos dados, não mostramos anúncios e não
        usamos ferramentas de rastreamento de terceiros.
      </p>

      <h2>Quem vê</h2>
      <p>
        Os dados do grupo só aparecem para quem faz parte dele, depois de
        entrar com login. O cadastro é por convite do administrador.
      </p>

      <h2>Onde fica</h2>
      <p>
        Banco de dados, login e fotos ficam no Supabase. O app é servido pela
        Vercel. Os lembretes passam pelo serviço de notificações do seu
        navegador ou sistema (Google, Apple ou Mozilla). No aparelho, o app
        guarda a sessão e algumas preferências para abrir mais rápido.
      </p>

      <h2>Seus direitos (LGPD)</h2>
      <p>
        Você pode ver e corrigir seus dados no próprio app (Sua conta), pedir
        uma cópia ou pedir a exclusão.
      </p>

      <h2 id="excluir-conta">Como excluir sua conta</h2>
      <p>
        No app, abra <strong>Sua conta</strong> (sua foto no canto de cima) e
        toque em <strong>Excluir minha conta</strong>. Na hora apagamos seu
        login, foto, apelido e boneco, e você sai dos grupos. Os jogos que você
        já jogou continuam no histórico do grupo como "Ex-jogador", sem seu
        nome, para os placares e rankings dos outros não mudarem.
      </p>
      <p>
        Se não conseguir entrar no app, peça ao administrador do seu grupo
        para desativar seu cadastro e falar com a gente.
      </p>

      <h2>Mudanças</h2>
      <p>
        Se esta página mudar, a data lá em cima muda junto, e mudanças
        importantes são avisadas no app.
      </p>

      <p className="legal-page__footer">
        <Link to="/">Ir para o 10 e Faixa</Link>
      </p>
    </article>
  )
}

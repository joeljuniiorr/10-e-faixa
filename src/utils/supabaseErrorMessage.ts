type SupabaseLikeError = {
  code?: string | null
  message?: string | null
  status?: number | null
}

const networkErrorPattern =
  /failed to fetch|networkerror|load failed|network request failed/i

/**
 * Traduz um erro do Supabase (banco ou rede) em uma frase curta para o
 * jogador. `action` completa a frase "Não foi possível ...".
 */
export function supabaseErrorMessage(
  action: string,
  error: SupabaseLikeError | null | undefined,
): string {
  const message = error?.message ?? ''

  if (networkErrorPattern.test(message)) {
    return 'Sem conexão com o servidor. Confira sua internet e tente de novo.'
  }

  if (
    error?.code === 'PGRST301' ||
    error?.code === 'PGRST303' ||
    /jwt expired/i.test(message)
  ) {
    return 'Sua sessão expirou. Entre de novo na sua conta.'
  }

  if (error?.code === '42501') {
    return `Você não tem permissão para ${action}.`
  }

  return `Não foi possível ${action}. Tente de novo.`
}

type AuthErrorLike = {
  code?: string
  message?: string
  status?: number
}

const authErrorMessages: Record<string, string> = {
  invalid_credentials: 'E-mail ou senha incorretos.',
  email_not_confirmed:
    'Confirme seu e-mail antes de entrar. Procure a mensagem de confirmação na sua caixa de entrada.',
  user_already_exists: 'Já existe uma conta com este e-mail.',
  email_exists: 'Já existe uma conta com este e-mail.',
  weak_password:
    'Senha fraca. Use pelo menos 6 caracteres, misturando letras e números.',
  same_password: 'A nova senha precisa ser diferente da senha atual.',
  over_email_send_rate_limit:
    'Muitos e-mails enviados em pouco tempo. Aguarde alguns minutos e tente de novo.',
  over_request_rate_limit:
    'Muitas tentativas seguidas. Aguarde um pouco e tente de novo.',
  email_address_invalid: 'Este e-mail não é válido.',
  validation_failed: 'Confira o e-mail e a senha informados.',
  session_not_found:
    'Sua sessão expirou. Peça um novo link de recuperação.',
  otp_expired: 'Este link expirou. Peça um novo link de recuperação.',
}

export function getAuthErrorMessage(error: AuthErrorLike) {
  if (error.code && authErrorMessages[error.code]) {
    return authErrorMessages[error.code]
  }

  if (error.status === 429) {
    return authErrorMessages.over_request_rate_limit
  }

  // Erro não mapeado: registra no console e mostra o detalhe para facilitar o suporte.
  console.error('Erro de autenticação não mapeado:', error)

  const detail = [error.code, error.status, error.message]
    .filter(Boolean)
    .join(' · ')

  return detail
    ? `Não foi possível concluir agora. Detalhe: ${detail}`
    : 'Não foi possível concluir agora. Tente novamente em instantes.'
}

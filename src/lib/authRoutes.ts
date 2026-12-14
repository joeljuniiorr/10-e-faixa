export const loginPath = '/entrar'

export const passwordResetPath = '/redefinir-senha'

export const invitePathPattern = '/convite/:token'

export function getInviteUrl(token: string) {
  return `${window.location.origin}/convite/${token}`
}

export const privacyPath = '/privacidade'

export const welcomePath = '/boas-vindas'

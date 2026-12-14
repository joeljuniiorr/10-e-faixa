import { avatarBucket, isOwnAvatarPath } from './avatar'
import { supabase } from './supabase'
import { supabaseErrorMessage } from '../utils/supabaseErrorMessage'

/**
 * Exclui a conta de quem está logado: apaga a foto do Storage, chama a
 * função do banco (que tira a pessoa dos grupos e apaga o login) e sai
 * da sessão neste aparelho. Devolve a mensagem de erro, ou null.
 */
export async function deleteMyAccount(avatarPath: string | null): Promise<string | null> {
  const { data: userData } = await supabase.auth.getUser()
  const userId = userData.user?.id

  if (!userId) {
    return 'Sua sessão expirou. Entre de novo para excluir a conta.'
  }

  if (avatarPath && isOwnAvatarPath(avatarPath, userId)) {
    // Se falhar, segue: a foto fica sem dono e não aparece para ninguém.
    await supabase.storage.from(avatarBucket).remove([avatarPath])
  }

  const { error } = await supabase.rpc('delete_my_account')

  if (error) {
    if (error.code === '22023' && error.message) {
      return error.message
    }

    return supabaseErrorMessage('excluir a conta', error)
  }

  await supabase.auth.signOut({ scope: 'local' })
  return null
}

import { supabase } from './supabase'

export const avatarBucket = 'avatars'

/** Tamanho final da foto (quadrada), em pixels. */
const avatarSize = 512

/**
 * players.avatar_url guarda o caminho do arquivo no bucket (ex.:
 * "<uid>/1734190000000.jpg"). Links completos antigos continuam valendo.
 */
export function avatarPublicUrl(avatarPath: string | null | undefined) {
  if (!avatarPath) {
    return null
  }

  if (/^https?:\/\//.test(avatarPath)) {
    return avatarPath
  }

  return supabase.storage.from(avatarBucket).getPublicUrl(avatarPath).data
    .publicUrl
}

/** Arquivo antigo que pertence à pasta da conta e pode ser apagado. */
export function isOwnAvatarPath(
  avatarPath: string | null | undefined,
  authUserId: string,
) {
  return Boolean(avatarPath && avatarPath.startsWith(`${authUserId}/`))
}

/**
 * Corta a foto no centro (quadrado) e reduz para 512 px em JPEG.
 * Uma foto de celular de 4 MB vira algo perto de 60 KB.
 */
export async function prepareAvatarImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const side = Math.min(bitmap.width, bitmap.height)
  const sourceX = (bitmap.width - side) / 2
  const sourceY = (bitmap.height - side) / 2
  const targetSize = Math.min(avatarSize, side)

  const canvas = document.createElement('canvas')
  canvas.width = targetSize
  canvas.height = targetSize

  const context = canvas.getContext('2d')

  if (!context) {
    bitmap.close()
    throw new Error('Não foi possível preparar a foto.')
  }

  context.drawImage(
    bitmap,
    sourceX,
    sourceY,
    side,
    side,
    0,
    0,
    targetSize,
    targetSize,
  )
  bitmap.close()

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error('Não foi possível preparar a foto.')),
      'image/jpeg',
      0.85,
    )
  })
}

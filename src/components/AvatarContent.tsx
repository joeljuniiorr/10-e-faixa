import { useState } from 'react'
import { avatarPublicUrl } from '../lib/avatar'

type AvatarContentProps = {
  name: string
  avatarPath?: string | null
}

/**
 * Conteúdo de um avatar redondo: a foto, se o jogador tiver uma, ou a
 * inicial do nome. Fica dentro do <span> que já define tamanho e cor.
 */
export function AvatarContent({ name, avatarPath }: AvatarContentProps) {
  const url = avatarPublicUrl(avatarPath)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const initial = name.trim().charAt(0).toUpperCase()

  if (!url || failedUrl === url) {
    return <>{initial}</>
  }

  return (
    <img
      className="avatar-photo"
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailedUrl(url)}
    />
  )
}

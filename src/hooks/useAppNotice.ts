import { useCallback, useEffect, useRef, useState } from 'react'

export type AppNoticeKind = 'error' | 'success'

export type AppNotice = {
  id: number
  kind: AppNoticeKind
  message: string
}

const noticeDurationMs: Record<AppNoticeKind, number> = {
  error: 8000,
  success: 4000,
}

/**
 * Aviso flutuante único do app. Um aviso novo substitui o anterior e
 * some sozinho depois de alguns segundos.
 */
export function useAppNotice() {
  const [notice, setNotice] = useState<AppNotice | null>(null)
  const nextIdRef = useRef(0)

  useEffect(() => {
    if (!notice) {
      return
    }

    const timer = window.setTimeout(() => {
      setNotice((current) =>
        current?.id === notice.id ? null : current,
      )
    }, noticeDurationMs[notice.kind])

    return () => window.clearTimeout(timer)
  }, [notice])

  const showNotice = useCallback(
    (kind: AppNoticeKind, message: string) => {
      nextIdRef.current += 1
      setNotice({ id: nextIdRef.current, kind, message })
    },
    [],
  )

  const dismissNotice = useCallback(() => {
    setNotice(null)
  }, [])

  return { notice, showNotice, dismissNotice }
}

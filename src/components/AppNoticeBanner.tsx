import type { AppNotice } from '../hooks/useAppNotice'

type AppNoticeBannerProps = {
  notice: AppNotice | null
  onDismiss: () => void
}

export function AppNoticeBanner({
  notice,
  onDismiss,
}: AppNoticeBannerProps) {
  if (!notice) {
    return null
  }

  return (
    <div
      key={notice.id}
      className={`app-notice app-notice--${notice.kind}`}
      role={notice.kind === 'error' ? 'alert' : 'status'}
    >
      <p>{notice.message}</p>

      <button
        type="button"
        className="app-notice__close"
        onClick={onDismiss}
        aria-label="Fechar aviso"
      >
        ×
      </button>
    </div>
  )
}

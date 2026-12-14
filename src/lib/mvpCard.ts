/**
 * Gera a imagem (PNG 1080x1350, formato de status/feed) do card do
 * craque da rodada, desenhada num <canvas> no próprio aparelho.
 */

export type MvpCardData = {
  title: string
  playerName: string
  photoUrl: string | null
  dateLabel: string
  highlight: string
  highlightCaption: string
  statsText: string
  resultText: string
  groupName: string
  footer: string
}

export const cardWidth = 1080
export const cardHeight = 1350
const width = cardWidth
const height = cardHeight
const ink = '#0c2a1b'
const lime = '#d7ff3a'
const brand = '#13a150'
export const display = '"Barlow Condensed", "Inter Variable", system-ui, sans-serif'
export const body = '"Inter Variable", system-ui, sans-serif'

export const logoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 64 64"><defs><clipPath id="t"><rect width="64" height="64" rx="16"/></clipPath></defs><g clip-path="url(#t)"><rect width="64" height="64" fill="#0C2A1B"/><path d="M13 9H24.5V55H13V24.5L6 28.5V18.5Z" fill="#FFFFFF"/><rect x="32" y="14.5" width="21" height="35" rx="10.5" fill="none" stroke="#FFFFFF" stroke-width="11"/><g transform="rotate(-12 32 40.0)"><path d="M-8 32.4Q32 36.4 72 32.4V48.4Q32 52.4 -8 48.4Z" fill="#06170e" opacity=".6"/><path d="M-8 30Q32 34 72 30V46Q32 50 -8 46Z" fill="#D7FF3A"/><path d="M-8 30Q32 34 72 30V33Q32 37 -8 33Z" fill="#FFFFFF" opacity=".3"/><path d="M35.15 36.55A4.9 4.9 0 1 0 35.15 44.05" fill="none" stroke="#0C2A1B" stroke-width="3.8" stroke-linecap="round"/></g></g></svg>`

export function loadImage(src: string, crossOrigin = false): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image()

    if (crossOrigin) {
      image.crossOrigin = 'anonymous'
    }

    const timer = window.setTimeout(() => resolve(null), 6000)
    image.onload = () => {
      window.clearTimeout(timer)
      resolve(image)
    }
    image.onerror = () => {
      window.clearTimeout(timer)
      resolve(null)
    }
    image.src = src
  })
}

export function fitFont(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  weight: number,
  family: string,
) {
  let size = startSize

  do {
    context.font = `${weight} ${size}px ${family}`
    size -= 4
  } while (context.measureText(text).width > maxWidth && size > 24)
}

export function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

export async function renderMvpCard(data: MvpCardData): Promise<Blob> {
  if (document.fonts) {
    await Promise.all([
      document.fonts.load(`800 100px ${display}`),
      document.fonts.load(`700 40px ${body}`),
    ]).catch(() => undefined)
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')

  if (!context) {
    throw new Error('Canvas indisponível')
  }

  // Fundo: gramado escuro com faixas e brilho lima.
  const background = context.createLinearGradient(0, 0, 0, height)
  background.addColorStop(0, '#124a2d')
  background.addColorStop(1, ink)
  context.fillStyle = background
  context.fillRect(0, 0, width, height)

  context.fillStyle = 'rgba(255,255,255,0.03)'
  for (let x = 0; x < width; x += 120) {
    context.fillRect(x, 0, 60, height)
  }

  const glow = context.createRadialGradient(540, 560, 60, 540, 560, 620)
  glow.addColorStop(0, 'rgba(215,255,58,0.30)')
  glow.addColorStop(1, 'rgba(215,255,58,0)')
  context.fillStyle = glow
  context.fillRect(0, 0, width, height)

  // Faixa de capitão diagonal ao fundo.
  context.save()
  context.translate(540, 640)
  context.rotate(-0.21)
  context.fillStyle = 'rgba(215,255,58,0.12)'
  context.fillRect(-900, -70, 1800, 140)
  context.restore()

  // Marca
  const logo = await loadImage(
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSvg)}`,
  )
  if (logo) {
    context.drawImage(logo, 64, 56, 96, 96)
  }
  context.fillStyle = '#ffffff'
  context.font = `800 52px ${display}`
  context.textAlign = 'left'
  context.textBaseline = 'middle'
  context.fillText('10', 180, 106)
  const tenWidth = context.measureText('10 ').width
  context.fillStyle = lime
  context.fillText('e', 180 + tenWidth, 106)
  const eWidth = context.measureText('e ').width
  context.fillStyle = '#ffffff'
  context.fillText('FAIXA', 180 + tenWidth + eWidth, 106)

  context.textAlign = 'right'
  context.fillStyle = 'rgba(255,255,255,0.7)'
  fitFont(context, data.groupName, 420, 32, 700, body)
  context.fillText(data.groupName, width - 64, 106)

  // Título
  context.textAlign = 'center'
  context.fillStyle = lime
  fitFont(context, data.title.toUpperCase(), 940, 112, 800, display)
  context.fillText(data.title.toUpperCase(), 540, 250)
  context.fillStyle = 'rgba(255,255,255,0.8)'
  context.font = `600 38px ${body}`
  context.fillText(data.dateLabel, 540, 325)

  // Foto
  const centerX = 540
  const centerY = 620
  const radius = 220
  context.beginPath()
  context.arc(centerX, centerY, radius + 18, 0, Math.PI * 2)
  context.fillStyle = lime
  context.fill()

  context.save()
  context.beginPath()
  context.arc(centerX, centerY, radius, 0, Math.PI * 2)
  context.clip()
  const photo = data.photoUrl ? await loadImage(data.photoUrl, true) : null

  if (photo) {
    const side = Math.min(photo.width, photo.height)
    context.drawImage(
      photo,
      (photo.width - side) / 2,
      (photo.height - side) / 2,
      side,
      side,
      centerX - radius,
      centerY - radius,
      radius * 2,
      radius * 2,
    )
  } else {
    context.fillStyle = brand
    context.fillRect(centerX - radius, centerY - radius, radius * 2, radius * 2)
    context.fillStyle = '#ffffff'
    context.font = `800 200px ${display}`
    context.fillText(initials(data.playerName), centerX, centerY + 10)
  }
  context.restore()

  // Selo da nota
  context.beginPath()
  context.arc(centerX + 175, centerY + 165, 92, 0, Math.PI * 2)
  context.fillStyle = ink
  context.fill()
  context.lineWidth = 10
  context.strokeStyle = lime
  context.stroke()
  context.fillStyle = lime
  fitFont(context, data.highlight, 150, 84, 800, display)
  context.fillText(data.highlight, centerX + 175, centerY + 158)
  context.fillStyle = '#ffffff'
  context.font = `700 20px ${body}`
  context.fillText(data.highlightCaption.toUpperCase(), centerX + 175, centerY + 212)

  // Nome
  context.fillStyle = '#ffffff'
  fitFont(context, data.playerName.toUpperCase(), 960, 128, 800, display)
  context.fillText(data.playerName.toUpperCase(), 540, 955)

  // Estatísticas
  if (data.statsText) {
    context.fillStyle = lime
    fitFont(context, data.statsText, 940, 48, 700, body)
    context.fillText(data.statsText, 540, 1045)
  }

  // Resultado
  if (data.resultText) {
    context.fillStyle = 'rgba(255,255,255,0.12)'
    const pillWidth = 760
    if (typeof context.roundRect === 'function') {
      context.beginPath()
      context.roundRect(540 - pillWidth / 2, 1100, pillWidth, 84, 42)
      context.fill()
    } else {
      context.fillRect(540 - pillWidth / 2, 1100, pillWidth, 84)
    }
    context.fillStyle = '#ffffff'
    fitFont(context, data.resultText, pillWidth - 60, 40, 700, body)
    context.fillText(data.resultText, 540, 1143)
  }

  context.fillStyle = 'rgba(255,255,255,0.55)'
  context.font = `600 30px ${body}`
  context.fillText(data.footer, 540, 1270)

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Falha ao gerar imagem'))),
      'image/png',
    )
  })
}

/**
 * Manda a imagem pelo compartilhamento do celular (WhatsApp, Instagram...)
 * ou, se o aparelho não deixar, baixa o arquivo.
 */
export async function shareOrDownloadImage(
  blob: Blob,
  fileName: string,
  text: string,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], fileName, { type: 'image/png' })

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text })
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'cancelled'
      }
    }
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10000)
  return 'downloaded'
}

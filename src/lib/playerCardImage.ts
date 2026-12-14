import {
  body,
  cardHeight,
  cardWidth,
  display,
  fitFont,
  initials,
  loadImage,
  logoSvg,
} from './mvpCard'
import type { CardTier } from '../utils/playerRating'

export type PlayerCardImageData = {
  playerName: string
  photoUrl: string | null
  overall: number
  positionShort: string
  tierLabel: string
  tier: CardTier
  attributes: { label: string; value: number }[]
  groupName: string
  footer: string
}

const tierColors: Record<CardTier, { from: string; to: string; text: string; accent: string }> = {
  bronze: { from: '#b9773f', to: '#5a3216', text: '#fff7ef', accent: '#ffd3a8' },
  silver: { from: '#d6dde2', to: '#6f7c86', text: '#0c1a22', accent: '#0c2a1b' },
  gold: { from: '#f6d365', to: '#b8860b', text: '#1d1400', accent: '#0c2a1b' },
  legend: { from: '#d7ff3a', to: '#13a150', text: '#06170e', accent: '#0c2a1b' },
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  context.beginPath()
  context.moveTo(x + r, y)
  context.arcTo(x + w, y, x + w, y + h, r)
  context.arcTo(x + w, y + h, x, y + h, r)
  context.arcTo(x, y + h, x, y, r)
  context.arcTo(x, y, x + w, y, r)
  context.closePath()
}

/** Imagem 1080x1350 com a carta do jogador no centro. */
export async function renderPlayerCardImage(data: PlayerCardImageData): Promise<Blob> {
  if (document.fonts) {
    await Promise.all([
      document.fonts.load(`800 100px ${display}`),
      document.fonts.load(`700 40px ${body}`),
    ]).catch(() => undefined)
  }

  const canvas = document.createElement('canvas')
  canvas.width = cardWidth
  canvas.height = cardHeight
  const context = canvas.getContext('2d')

  if (!context) {
    throw new Error('Canvas indisponível')
  }

  const colors = tierColors[data.tier]

  // Fundo escuro com brilho
  const background = context.createLinearGradient(0, 0, 0, cardHeight)
  background.addColorStop(0, '#124a2d')
  background.addColorStop(1, '#0c2a1b')
  context.fillStyle = background
  context.fillRect(0, 0, cardWidth, cardHeight)
  const glow = context.createRadialGradient(540, 620, 80, 540, 620, 700)
  glow.addColorStop(0, 'rgba(215,255,58,0.25)')
  glow.addColorStop(1, 'rgba(215,255,58,0)')
  context.fillStyle = glow
  context.fillRect(0, 0, cardWidth, cardHeight)

  // Carta
  const cardX = 190
  const cardY = 120
  const cardW = 700
  const cardH = 1000
  context.save()
  context.shadowColor = 'rgba(0,0,0,0.45)'
  context.shadowBlur = 60
  context.shadowOffsetY = 24
  roundedRect(context, cardX, cardY, cardW, cardH, 56)
  const face = context.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH)
  face.addColorStop(0, colors.from)
  face.addColorStop(1, colors.to)
  context.fillStyle = face
  context.fill()
  context.restore()

  context.save()
  roundedRect(context, cardX, cardY, cardW, cardH, 56)
  context.clip()

  // Faixa de capitão diagonal
  context.save()
  context.translate(cardX + cardW / 2, cardY + 600)
  context.rotate(-0.21)
  context.fillStyle = 'rgba(12,42,27,0.16)'
  context.fillRect(-700, -48, 1400, 96)
  context.restore()

  // Overall e posição
  context.fillStyle = colors.text
  context.textAlign = 'center'
  context.textBaseline = 'alphabetic'
  context.font = `800 180px ${display}`
  context.fillText(String(data.overall), cardX + 140, cardY + 230)
  context.font = `800 56px ${display}`
  context.fillText(data.positionShort, cardX + 140, cardY + 295)
  context.font = `700 28px ${body}`
  context.fillText(data.tierLabel.toUpperCase(), cardX + 140, cardY + 345)

  // Foto
  const photoX = cardX + 470
  const photoY = cardY + 250
  const radius = 175
  context.beginPath()
  context.arc(photoX, photoY, radius + 10, 0, Math.PI * 2)
  context.fillStyle = colors.accent
  context.fill()
  context.save()
  context.beginPath()
  context.arc(photoX, photoY, radius, 0, Math.PI * 2)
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
      photoX - radius,
      photoY - radius,
      radius * 2,
      radius * 2,
    )
  } else {
    context.fillStyle = '#13a150'
    context.fillRect(photoX - radius, photoY - radius, radius * 2, radius * 2)
    context.fillStyle = '#ffffff'
    context.font = `800 150px ${display}`
    context.textBaseline = 'middle'
    context.fillText(initials(data.playerName), photoX, photoY + 8)
    context.textBaseline = 'alphabetic'
  }
  context.restore()

  // Nome
  context.fillStyle = colors.text
  fitFont(context, data.playerName.toUpperCase(), cardW - 100, 110, 800, display)
  context.fillText(data.playerName.toUpperCase(), cardX + cardW / 2, cardY + 560)

  context.fillStyle = colors.text
  context.globalAlpha = 0.35
  context.fillRect(cardX + 80, cardY + 600, cardW - 160, 4)
  context.globalAlpha = 1

  // Atributos (2 colunas x 3)
  data.attributes.forEach((attribute, index) => {
    const column = index < 3 ? 0 : 1
    const row = index % 3
    const x = cardX + (column === 0 ? 150 : 420)
    const y = cardY + 700 + row * 100
    context.textAlign = 'right'
    context.font = `800 76px ${display}`
    context.fillStyle = colors.text
    context.fillText(String(attribute.value), x + 60, y)
    context.textAlign = 'left'
    context.font = `700 40px ${body}`
    context.fillText(attribute.label, x + 80, y - 6)
  })

  context.restore()

  // Marca embaixo
  const logo = await loadImage(
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSvg)}`,
  )
  context.textAlign = 'left'
  context.textBaseline = 'middle'
  if (logo) {
    context.drawImage(logo, 330, 1170, 72, 72)
  }
  context.fillStyle = '#ffffff'
  context.font = `800 46px ${display}`
  context.fillText(`10 e FAIXA · ${data.groupName}`.slice(0, 36), 420, 1208)
  context.textAlign = 'center'
  context.fillStyle = 'rgba(255,255,255,0.55)'
  context.font = `600 28px ${body}`
  context.fillText(data.footer, 540, 1300)

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Falha ao gerar imagem'))),
      'image/png',
    )
  })
}

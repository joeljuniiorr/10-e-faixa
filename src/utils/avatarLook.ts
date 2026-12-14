/**
 * Visual do boneco 3D de cada jogador. Guardado no banco como um JSON
 * pequeno (players.avatar_look) e sempre passado por sanitizeLook antes
 * de ser usado, porque o que vem do banco ou do aparelho pode estar velho
 * ou incompleto.
 */

export type HairStyle = 'curto' | 'raspado' | 'longo' | 'coque' | 'careca'

export type BodyType = 'm' | 'f'

export type KitColor = 'blue' | 'black'

export type AvatarLook = {
  body: BodyType
  skin: string
  hairStyle: HairStyle
  hairColor: string
  beard: boolean
  kit: KitColor
  number: number
  boots: string
}

export const skinTones = [
  '#f3d2b8',
  '#e2b48f',
  '#c98e64',
  '#a8693f',
  '#7d4a2a',
  '#5a321b',
] as const

export const hairColors = [
  '#16110d',
  '#4a2f1c',
  '#8a5a2b',
  '#d6a65a',
  '#b2b2b2',
  '#c0392b',
] as const

export const bootColors = [
  '#d7ff3a',
  '#ffffff',
  '#14181b',
  '#ff5a36',
  '#1d5fd6',
  '#ff3fa4',
] as const

export const hairStyles: { value: HairStyle; label: string }[] = [
  { value: 'curto', label: 'Curto' },
  { value: 'raspado', label: 'Raspado' },
  { value: 'longo', label: 'Longo' },
  { value: 'coque', label: 'Coque' },
  { value: 'careca', label: 'Careca' },
]

/** Estilos da primeira versão do boneco que não existem mais. */
const legacyHair: Record<string, HairStyle> = { black: 'raspado', moicano: 'raspado' }

export const bodyLabels: Record<BodyType, string> = {
  m: 'Masculino',
  f: 'Feminino',
}

export const kitLabels: Record<KitColor, string> = {
  blue: 'Azul',
  black: 'Preto',
}

export const defaultLook: AvatarLook = {
  body: 'm',
  skin: skinTones[2],
  hairStyle: 'curto',
  hairColor: hairColors[0],
  beard: false,
  kit: 'blue',
  number: 10,
  boots: bootColors[0],
}

const hexColor = /^#[0-9a-f]{6}$/

function pickColor(value: unknown, allowed: readonly string[], fallback: string): string {
  if (typeof value !== 'string') {
    return fallback
  }

  const color = value.toLowerCase()
  return hexColor.test(color) && allowed.includes(color) ? color : fallback
}

/** Garante um visual válido a partir de qualquer coisa (banco, aparelho). */
export function sanitizeLook(raw: unknown): AvatarLook {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...defaultLook }
  }

  const value = raw as Record<string, unknown>
  const rawStyle = typeof value.hairStyle === 'string'
    ? legacyHair[value.hairStyle] ?? value.hairStyle
    : null
  const style = hairStyles.some((item) => item.value === rawStyle)
    ? (rawStyle as HairStyle)
    : defaultLook.hairStyle
  const numberValue = Number(value.number)
  const number = Number.isInteger(numberValue) && numberValue >= 0 && numberValue <= 99
    ? numberValue
    : defaultLook.number

  return {
    body: value.body === 'f' ? 'f' : 'm',
    skin: pickColor(value.skin, skinTones, defaultLook.skin),
    hairStyle: style,
    hairColor: pickColor(value.hairColor, hairColors, defaultLook.hairColor),
    beard: value.beard === true,
    kit: value.kit === 'black' ? 'black' : 'blue',
    number,
    boots: pickColor(value.boots, bootColors, defaultLook.boots),
  }
}

/** Mesmo visual? (para saber se há algo a salvar) */
export function sameLook(a: AvatarLook, b: AvatarLook): boolean {
  return (
    a.body === b.body &&
    a.skin === b.skin &&
    a.hairStyle === b.hairStyle &&
    a.hairColor === b.hairColor &&
    a.beard === b.beard &&
    a.kit === b.kit &&
    a.number === b.number &&
    a.boots === b.boots
  )
}

/**
 * Um visual inicial diferente para cada jogador (enquanto ele não
 * personaliza), para o grupo não virar um monte de clones.
 */
export function seededLook(seed: string): AvatarLook {
  // FNV-1a + embaralhada final: ids parecidos geram visuais bem diferentes.
  let hash = 0x811c9dc5

  for (const char of seed) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193)
  }

  hash ^= hash >>> 16
  hash = Math.imul(hash, 0x85ebca6b)
  hash ^= hash >>> 13
  hash = Math.imul(hash, 0xc2b2ae35)
  hash = (hash ^ (hash >>> 16)) >>> 0

  const pick = <T,>(list: readonly T[], shift: number) =>
    list[(hash >>> shift) % list.length]

  return {
    ...defaultLook,
    skin: pick(skinTones, 0),
    hairStyle: pick(
      hairStyles.map((item) => item.value).filter((item) => item !== 'longo' && item !== 'coque'),
      3,
    ),
    hairColor: pick(hairColors.slice(0, 3), 7),
    beard: ((hash >>> 11) & 3) === 0,
    number: (hash >>> 13) % 99 + 1,
    boots: pick(bootColors, 17),
  }
}

const storagePrefix = '10efaixa:look:'

/** Cópia local do visual: abre na hora, mesmo antes do banco responder. */
export function readCachedLook(playerId: string): AvatarLook | null {
  try {
    const raw = window.localStorage.getItem(storagePrefix + playerId)
    return raw ? sanitizeLook(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

export function writeCachedLook(playerId: string, look: AvatarLook) {
  try {
    window.localStorage.setItem(storagePrefix + playerId, JSON.stringify(look))
  } catch {
    // Sem espaço ou modo privado: só não guarda a cópia local.
  }
}

/**
 * Movimentos do boneco 3D, em matemática pura (sem three.js), para dar
 * para testar. Cada lance devolve, para um instante t, onde ficam o
 * quadril, os pés, os braços e a bola. Quem desenha resolve as pernas
 * com IK de dois ossos (solveLeg) a partir da posição dos pés.
 *
 * Eixos: y para cima, o jogador olha para +z (para a câmera), em metros.
 */

export type Vec3 = [number, number, number]

export type FootTarget = {
  /** Posição do tornozelo. */
  pos: Vec3
  /** Inclinação do pé (positivo = ponta para baixo). */
  pitch: number
}

export type ArmPose = {
  /** Abre o braço para o lado (radianos). */
  raise: number
  /** Balança para frente (+) ou para trás (-). */
  swing: number
  /** Dobra do cotovelo. */
  elbow: number
}

export type Pose = {
  /** Centro do quadril (x, altura, z). */
  hips: Vec3
  /** Tronco: inclina para frente (+x), gira (y), tomba de lado (z). */
  spine: Vec3
  arms: { l: ArmPose; r: ArmPose }
  feet: { l: FootTarget; r: FootTarget }
  ball: Vec3
  /** Giro acumulado da bola (radianos em x e z). */
  ballSpin: [number, number]
}

export type SkillId = 'peito' | 'embaixadinha' | 'drible' | 'comemorar'

export type Skill = {
  id: SkillId
  label: string
  duration: number
  pose: (t: number) => Pose
  /** Lance feito por uma animação pronta (o corpo todo), não pelos pés. */
  clip?: 'Dance_Loop'
}

export const ballRadius = 0.11
export const thighLength = 0.45
export const shinLength = 0.45
export const hipHeight = 0.98
export const hipHalfWidth = 0.11
const ankleHeight = 0.08
const gravity = 6.5

// ---------------------------------------------------------------- helpers

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

export function smooth(value: number): number {
  const x = clamp01(value)
  return x * x * (3 - 2 * x)
}

/** 0 antes de a, 1 depois de b, suave no meio. */
export function ramp(t: number, a: number, b: number): number {
  return smooth((t - a) / (b - a))
}

/** Sobe e desce em volta de center (largura total 2 * half). */
export function bump(t: number, center: number, half: number): number {
  const x = 1 - Math.abs(t - center) / half
  return x <= 0 ? 0 : smooth(x)
}

export function lerp(a: number, b: number, k: number): number {
  return a + (b - a) * k
}

export function lerp3(a: Vec3, b: Vec3, k: number): Vec3 {
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]
}

/** Lançamento entre dois pontos em `duration` segundos, com gravidade. */
export function flight(from: Vec3, to: Vec3, duration: number, elapsed: number): Vec3 {
  const k = Math.min(Math.max(elapsed, 0), duration) / duration
  const vy = (to[1] - from[1] + 0.5 * gravity * duration * duration) / duration
  const time = k * duration

  return [
    lerp(from[0], to[0], k),
    from[1] + vy * time - 0.5 * gravity * time * time,
    lerp(from[2], to[2], k),
  ]
}

/** Caminho suave por vários pontos (Catmull-Rom), k de 0 a 1. */
export function path(points: Vec3[], k: number): Vec3 {
  const segments = points.length - 1
  const scaled = clamp01(k) * segments
  const index = Math.min(segments - 1, Math.floor(scaled))
  const local = scaled - index
  const p0 = points[Math.max(0, index - 1)]
  const p1 = points[index]
  const p2 = points[index + 1]
  const p3 = points[Math.min(segments, index + 2)]
  const t2 = local * local
  const t3 = t2 * local
  const axis = (i: 0 | 1 | 2) =>
    0.5 *
    (2 * p1[i] +
      (-p0[i] + p2[i]) * local +
      (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 +
      (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3)

  return [axis(0), axis(1), axis(2)]
}

function restFoot(side: 'l' | 'r', hipsX = 0, spread = 0.13): FootTarget {
  return {
    pos: [hipsX + (side === 'l' ? -spread : spread), ankleHeight, 0.02],
    pitch: 0,
  }
}

function blendFoot(a: FootTarget, b: FootTarget, k: number): FootTarget {
  return { pos: lerp3(a.pos, b.pos, k), pitch: lerp(a.pitch, b.pitch, k) }
}

const relaxedArm: ArmPose = { raise: 0.18, swing: 0, elbow: 0.35 }

function arm(raise: number, swing: number, elbow: number): ArmPose {
  return { raise, swing, elbow }
}

/** Tempo dentro do ciclo, sempre entre 0 e duration. */
export function wrap(t: number, duration: number): number {
  const value = t % duration
  return value < 0 ? value + duration : value
}

/** Bola por cima do pé (sola): tornozelo um pouco atrás e acima do centro. */
function soleOnBall(ball: Vec3): FootTarget {
  return { pos: [ball[0], ball[1] + 0.15, ball[2] - 0.05], pitch: -0.25 }
}

// ------------------------------------------------- domínio no peito

const chestDuration = 4.4
const chestPoint: Vec3 = [0, 1.3, 0.22]
const chestDrop: Vec3 = [0.02, ballRadius, 0.42]
const trapPoint: Vec3 = [0.06, ballRadius, 0.42]
const flickPoint: Vec3 = [0.06, 0.2, 0.3]

function chestBall(t: number): Vec3 {
  if (t < 0.9) {
    return flight(flickPoint, chestPoint, chestDuration - 3.45 + 0.9, t + chestDuration - 3.45)
  }

  if (t < 1.08) {
    // Amortece no peito: a bola cola e escorrega para frente.
    const k = ramp(t, 0.9, 1.08)
    return [0, lerp(1.3, 1.22, k), lerp(0.22, 0.3, k)]
  }

  if (t < 1.55) {
    return flight([0, 1.22, 0.3], chestDrop, 0.47, t - 1.08)
  }

  if (t < 1.85) {
    return flight(chestDrop, trapPoint, 0.3, t - 1.55)
  }

  if (t < 3.2) {
    // Pisa e rola a bola para frente e para trás.
    const roll = Math.sin((t - 1.85) * 4.6) * 0.05 * ramp(t, 1.95, 2.2)
    return [trapPoint[0], ballRadius, trapPoint[2] + roll]
  }

  if (t < 3.45) {
    // Puxa com a sola e levanta.
    const k = ramp(t, 3.2, 3.45)
    return lerp3(trapPoint, flickPoint, k)
  }

  return flight(flickPoint, chestPoint, chestDuration - 3.45 + 0.9, t - 3.45)
}

function chestPose(time: number): Pose {
  const t = wrap(time, chestDuration)
  const ball = chestBall(t)
  const receive = bump(t, 0.95, 0.5)
  const balance = ramp(t, 1.7, 1.9) * (1 - ramp(t, 3.4, 3.8))

  let right = restFoot('r')

  if (t >= 1.6 && t < 1.85) {
    const lifted: FootTarget = {
      pos: [trapPoint[0], 0.34, trapPoint[2] - 0.06],
      pitch: -0.3,
    }
    right = blendFoot(restFoot('r'), lifted, ramp(t, 1.6, 1.8))
  } else if (t >= 1.85 && t < 3.2) {
    const onBall = soleOnBall(ball)
    const lifted: FootTarget = {
      pos: [trapPoint[0], 0.34, trapPoint[2] - 0.06],
      pitch: -0.3,
    }
    right = blendFoot(lifted, onBall, ramp(t, 1.85, 1.95))
  } else if (t >= 3.2 && t < 3.45) {
    right = soleOnBall(ball)
    right.pos[1] = lerp(right.pos[1], 0.14, ramp(t, 3.3, 3.45))
  } else if (t >= 3.45 && t < 3.95) {
    const flick: FootTarget = { pos: [0.06, 0.16, 0.24], pitch: -0.5 }
    right = blendFoot(flick, restFoot('r'), ramp(t, 3.5, 3.95))
  }

  return {
    hips: [0, hipHeight - 0.05 * receive - 0.04 * balance, -0.02 * receive],
    spine: [0.04 - 0.34 * receive + 0.1 * balance, 0, -0.05 * balance],
    arms: {
      l: arm(lerp(0.2, 0.85, receive) + 0.35 * balance, 0.2 * receive, 0.5),
      r: arm(lerp(0.2, 0.85, receive) + 0.15 * balance, 0.2 * receive, 0.5),
    },
    feet: { l: restFoot('l'), r: right },
    ball,
    ballSpin: [ball[2] / ballRadius + t * 2.4 * (t < 0.9 || t > 3.45 ? 1 : 0), 0],
  }
}

// ------------------------------------------------- embaixadinhas

type Contact = { at: number; part: 'footR' | 'footL' | 'thighL' | 'head' }

const juggleDuration = 3.75
const contacts: Contact[] = [
  { at: 0, part: 'footR' },
  { at: 0.6, part: 'footL' },
  { at: 1.2, part: 'footR' },
  { at: 1.8, part: 'thighL' },
  { at: 2.4, part: 'footR' },
  { at: 3.05, part: 'head' },
]

const contactBall: Record<Contact['part'], Vec3> = {
  footR: [0.08, 0.42, 0.4],
  footL: [-0.08, 0.42, 0.4],
  thighL: [-0.09, 0.84, 0.3],
  head: [0, 1.89, 0.07],
}

function juggleBall(t: number): Vec3 {
  for (let index = 0; index < contacts.length; index += 1) {
    const current = contacts[index]
    const next = contacts[index + 1] ?? { at: juggleDuration, part: contacts[0].part }

    if (t >= current.at && t < next.at) {
      return flight(
        contactBall[current.part],
        contactBall[next.part],
        next.at - current.at,
        t - current.at,
      )
    }
  }

  return contactBall.footR
}

/** Quanto falta (ou passou) para o toque mais perto dessa parte. */
function touchWeight(t: number, part: Contact['part'], half: number): number {
  let weight = 0

  for (const contact of contacts) {
    if (contact.part !== part) {
      continue
    }

    for (const shift of [-juggleDuration, 0, juggleDuration]) {
      weight = Math.max(weight, bump(t, contact.at + shift, half))
    }
  }

  return weight
}

function jugglePose(time: number): Pose {
  const t = wrap(time, juggleDuration)
  const ball = juggleBall(t)

  const kickR = touchWeight(t, 'footR', 0.26)
  const kickL = touchWeight(t, 'footL', 0.26)
  const thigh = touchWeight(t, 'thighL', 0.3)
  const header = touchWeight(t, 'head', 0.32)

  const kickTarget = (side: 'l' | 'r'): FootTarget => {
    const contact = contactBall[side === 'l' ? 'footL' : 'footR']
    return {
      pos: [contact[0], contact[1] - ballRadius - 0.06, contact[2] - 0.08],
      pitch: -0.35,
    }
  }

  const thighTarget: FootTarget = { pos: [-0.1, 0.36, 0.42], pitch: 0.5 }

  let left = blendFoot(restFoot('l'), kickTarget('l'), kickL)
  left = blendFoot(left, thighTarget, thigh)
  const right = blendFoot(restFoot('r'), kickTarget('r'), kickR)

  const crouch = bump(t, 2.85, 0.2)

  return {
    hips: [
      0.03 * (kickL - kickR),
      hipHeight - 0.03 * (kickR + kickL) - 0.06 * crouch + 0.03 * header,
      0,
    ],
    spine: [
      0.12 * (kickR + kickL) - 0.3 * header + 0.08 * thigh,
      0.1 * (kickL - kickR),
      0.08 * (kickL - kickR),
    ],
    arms: {
      l: arm(0.55 + 0.25 * kickR, -0.2 * kickL, 0.6),
      r: arm(0.55 + 0.25 * kickL, -0.2 * kickR, 0.6),
    },
    feet: { l: left, r: right },
    ball,
    ballSpin: [t * -9, 0],
  }
}

// ------------------------------------------------- drible (pedalada + corte)

const dribbleDuration = 3.6
const ballHome: Vec3 = [0, ballRadius, 0.4]

function dribbleBall(t: number): Vec3 {
  if (t < 2.0) {
    return ballHome
  }

  if (t < 2.65) {
    // Corte com a parte de fora do pé direito.
    const k = 1 - (1 - clamp01((t - 2.0) / 0.65)) ** 2
    return [lerp(0, 0.62, k), ballRadius, 0.4]
  }

  if (t < 2.85) {
    return [0.62, ballRadius, 0.4]
  }

  if (t < 3.45) {
    // Puxa de volta com a sola esquerda.
    const k = ramp(t, 2.85, 3.45)
    return [lerp(0.62, 0, k), ballRadius, 0.4]
  }

  return ballHome
}

function stepOver(t: number, start: number, side: 'l' | 'r'): FootTarget {
  const s = side === 'r' ? 1 : -1
  const k = clamp01((t - start) / 0.6)
  const points: Vec3[] = [
    [0.13 * s, ankleHeight, 0.02],
    [-0.1 * s, 0.2, 0.3],
    [0, 0.28, 0.62],
    [0.26 * s, 0.17, 0.5],
    [0.24 * s, ankleHeight, 0.28],
  ]

  return { pos: path(points, k), pitch: -0.2 * bump(k, 0.5, 0.5) }
}

function dribblePose(time: number): Pose {
  const t = wrap(time, dribbleDuration)
  const ball = dribbleBall(t)

  // Quadril balança para o lado da pedalada, depois acompanha a bola.
  const swayR = bump(t, 0.6, 0.45)
  const swayL = bump(t, 1.5, 0.45)
  const follow =
    t < 2.05 ? 0 : t < 2.75 ? ramp(t, 2.05, 2.75) : 1 - ramp(t, 2.9, 3.5)
  const hipsX = 0.12 * swayR - 0.12 * swayL + 0.5 * follow

  let right: FootTarget = restFoot('r', hipsX)
  let left: FootTarget = restFoot('l', hipsX)

  if (t < 0.6) {
    right = stepOver(t, 0, 'r')
  } else if (t < 0.9) {
    right = blendFoot(stepOver(t, 0, 'r'), restFoot('r', hipsX), ramp(t, 0.6, 0.9))
  } else if (t < 1.5) {
    left = stepOver(t, 0.9, 'l')
  } else if (t < 1.8) {
    left = blendFoot(stepOver(t, 0.9, 'l'), restFoot('l', hipsX), ramp(t, 1.5, 1.8))
  }

  if (t >= 1.75 && t < 2.3) {
    // Encosta a parte de fora do pé direito na bola e empurra.
    const touch: FootTarget = {
      pos: [ball[0] - 0.14, ankleHeight + 0.04, 0.38],
      pitch: 0,
    }
    right = blendFoot(restFoot('r', hipsX), touch, bump(t, 2.0, 0.25))
  }

  // Passos curtos acompanhando a bola.
  if (t >= 2.05 && t < 2.85) {
    const lift = Math.abs(Math.sin((t - 2.05) * Math.PI * 2.5))
    left = restFoot('l', hipsX - 0.04)
    left.pos[1] += 0.07 * lift * (Math.sin((t - 2.05) * Math.PI * 2.5) > 0 ? 1 : 0)
    right = restFoot('r', hipsX + 0.04)
    right.pos[1] += 0.07 * lift * (Math.sin((t - 2.05) * Math.PI * 2.5) < 0 ? 1 : 0)
  }

  if (t >= 2.75 && t < 3.6) {
    const onBall = soleOnBall(ball)
    const pull = bump(t, 3.12, 0.42)
    left = blendFoot(restFoot('l', hipsX), onBall, pull)
  }

  return {
    hips: [hipsX, hipHeight - 0.06 - 0.03 * (swayR + swayL), -0.03],
    spine: [0.18, 0.18 * (swayL - swayR), 0.12 * (swayL - swayR) - 0.08 * follow],
    arms: {
      l: arm(0.45 + 0.3 * swayR, 0.1, 0.6),
      r: arm(0.45 + 0.3 * swayL, 0.1, 0.6),
    },
    feet: { l: left, r: right },
    ball,
    ballSpin: [0, -ball[0] / ballRadius],
  }
}

// ------------------------------------------------- parado (movimento reduzido)

export function standingPose(): Pose {
  const ball: Vec3 = [0.1, ballRadius, 0.36]
  return {
    hips: [0, hipHeight - 0.02, 0],
    spine: [0.02, 0, 0],
    arms: { l: relaxedArm, r: arm(0.18, 0.05, 0.35) },
    feet: { l: restFoot('l'), r: soleOnBall(ball) },
    ball,
    ballSpin: [0, 0],
  }
}

// ------------------------------------------------- comemoração

/** A dança vem pronta; a bola fica parada do lado. */
function celebratePose(): Pose {
  const ball: Vec3 = [0.42, ballRadius, 0.32]
  return { ...standingPose(), ball, feet: { l: restFoot('l'), r: restFoot('r') } }
}

export const skills: Record<SkillId, Skill> = {
  peito: { id: 'peito', label: 'Domínio no peito', duration: chestDuration, pose: chestPose },
  embaixadinha: {
    id: 'embaixadinha',
    label: 'Embaixadinhas',
    duration: juggleDuration,
    pose: jugglePose,
  },
  drible: { id: 'drible', label: 'Pedalada e corte', duration: dribbleDuration, pose: dribblePose },
  comemorar: {
    id: 'comemorar',
    label: 'Comemoração',
    duration: 2,
    pose: celebratePose,
    clip: 'Dance_Loop',
  },
}

export const skillOrder: SkillId[] = ['peito', 'embaixadinha', 'drible', 'comemorar']

// ------------------------------------------------- IK das pernas

export type LegAngles = {
  /** Rotação da coxa em x (negativo = para frente) e z (abre). */
  thighX: number
  thighZ: number
  /** Dobra do joelho (positivo dobra para trás). */
  knee: number
  /** Rotação do pé para ficar com a inclinação pedida. */
  foot: number
  /** A perna alcançou o alvo (sem esticar demais). */
  reached: boolean
}

/**
 * IK de dois ossos: dado o quadril e o tornozelo, acha os ângulos da coxa,
 * do joelho e do pé. O joelho sempre aponta para frente.
 */
export function solveLeg(hip: Vec3, target: FootTarget): LegAngles {
  const dx = target.pos[0] - hip[0]
  const dy = target.pos[1] - hip[1]
  const dz = target.pos[2] - hip[2]
  const rawLength = Math.hypot(dx, dy, dz)
  const maxLength = thighLength + shinLength - 0.001
  const length = Math.min(maxLength, Math.max(0.12, rawLength))
  const ux = dx / (rawLength || 1)
  const uy = dy / (rawLength || 1)
  const uz = dz / (rawLength || 1)

  const thighZ = Math.asin(Math.max(-1, Math.min(1, ux)))
  const direction = Math.atan2(-uz, -uy)
  const cosKnee =
    (thighLength ** 2 + shinLength ** 2 - length ** 2) / (2 * thighLength * shinLength)
  const knee = Math.PI - Math.acos(Math.max(-1, Math.min(1, cosKnee)))
  const cosAlpha =
    (thighLength ** 2 + length ** 2 - shinLength ** 2) / (2 * thighLength * length)
  const alpha = Math.acos(Math.max(-1, Math.min(1, cosAlpha)))
  const thighX = direction - alpha

  return {
    thighX,
    thighZ,
    knee,
    foot: -(thighX + knee) + target.pitch,
    reached: rawLength <= maxLength + 0.01,
  }
}

/** Para onde a cabeça olha (pitch positivo = para baixo; yaw para o lado). */
export function lookAt(head: Vec3, ball: Vec3): { pitch: number; yaw: number } {
  const dx = ball[0] - head[0]
  const dy = ball[1] - head[1]
  const dz = Math.max(0.15, ball[2] - head[2])
  const pitch = Math.atan2(-dy, Math.hypot(dx, dz))
  const yaw = Math.atan2(dx, dz)

  return {
    pitch: Math.max(-0.55, Math.min(0.75, pitch)),
    yaw: Math.max(-0.6, Math.min(0.6, yaw)),
  }
}

function mix3(a: Vec3, b: Vec3, k: number): Vec3 {
  return lerp3(a, b, k)
}

function mixArm(a: ArmPose, b: ArmPose, k: number): ArmPose {
  return {
    raise: lerp(a.raise, b.raise, k),
    swing: lerp(a.swing, b.swing, k),
    elbow: lerp(a.elbow, b.elbow, k),
  }
}

/** Mistura duas poses (troca suave de lance). */
export function blendPose(a: Pose, b: Pose, k: number): Pose {
  const amount = smooth(k)
  return {
    hips: mix3(a.hips, b.hips, amount),
    spine: mix3(a.spine, b.spine, amount),
    arms: { l: mixArm(a.arms.l, b.arms.l, amount), r: mixArm(a.arms.r, b.arms.r, amount) },
    feet: {
      l: blendFoot(a.feet.l, b.feet.l, amount),
      r: blendFoot(a.feet.r, b.feet.r, amount),
    },
    ball: mix3(a.ball, b.ball, amount),
    ballSpin: [
      lerp(a.ballSpin[0], b.ballSpin[0], amount),
      lerp(a.ballSpin[1], b.ballSpin[1], amount),
    ],
  }
}

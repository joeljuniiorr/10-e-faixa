/**
 * Palco 3D do jogador: monta o boneco (só formas simples, sem arquivo de
 * modelo para baixar), o gramado e a bola, e anima com os lances de
 * motion.ts. Fica num chunk separado (three.js é pesado) e só carrega
 * quando a tela do boneco aparece.
 */

import {
  ACESFilmicToneMapping,
  CanvasTexture,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  BoxGeometry,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
} from 'three'
import type { AvatarLook } from '../../utils/avatarLook'
import {
  blendPose,
  hipHalfWidth,
  lookAt,
  skillOrder,
  skills,
  solveLeg,
  standingPose,
  type Pose,
  type SkillId,
  type Vec3,
} from './motion'

const kits = {
  blue: { shirt: '#1d5fd6', trim: '#ffffff', shorts: '#0f2f6b', socks: '#1d5fd6', number: '#ffffff' },
  black: { shirt: '#16191c', trim: '#d7ff3a', shorts: '#16191c', socks: '#16191c', number: '#d7ff3a' },
} as const

const brandLime = '#d7ff3a'
const brandInk = '#0c2a1b'

type Joints = {
  hips: Group
  spine: Group
  head: Group
  shoulderL: Group
  shoulderR: Group
  elbowL: Group
  elbowR: Group
  hipL: Group
  hipR: Group
  kneeL: Group
  kneeR: Group
  ankleL: Group
  ankleR: Group
}

type Character = {
  root: Group
  joints: Joints
  dispose: () => void
}

export type StageOptions = {
  look: AvatarLook
  captain: boolean
  reducedMotion: boolean
  onSkillChange?: (skill: SkillId) => void
  onContextLost?: () => void
}

export type PlayerStage = {
  setLook: (look: AvatarLook, captain: boolean) => void
  setSkill: (skill: SkillId | null) => void
  setActive: (active: boolean) => void
  /** Para no instante t do lance atual (testes e prints). */
  seek: (seconds: number) => void
  dispose: () => void
}

// ------------------------------------------------------------ texturas

function numberTexture(value: number, color: string): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace

  const draw = () => {
    const context = canvas.getContext('2d')

    if (!context) {
      return
    }

    context.clearRect(0, 0, 256, 256)
    context.fillStyle = color
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = '700 190px "Barlow Condensed", Impact, "Arial Narrow", sans-serif'
    context.fillText(String(value), 128, 140)
    texture.needsUpdate = true
  }

  draw()
  void document.fonts?.ready.then(draw)
  return texture
}

function ballTexture(): CanvasTexture {
  const width = 512
  const height = 256
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')

  if (context) {
    context.fillStyle = '#f7f7f2'
    context.fillRect(0, 0, width, height)

    // Vértices de um icosaedro: onde ficam os gomos escuros da bola.
    const phi = (1 + Math.sqrt(5)) / 2
    const vertices: Vec3[] = [
      [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
      [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
      [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
    ]

    vertices.forEach(([x, y, z], index) => {
      const length = Math.hypot(x, y, z)
      const u = (Math.atan2(x, z) / (2 * Math.PI) + 0.5) * width
      const v = (Math.acos(y / length) / Math.PI) * height
      const stretch = 1 / Math.max(0.35, Math.sin((v / height) * Math.PI))
      context.fillStyle = index % 4 === 0 ? brandInk : '#1b1f22'

      for (const offset of [-width, 0, width]) {
        context.beginPath()

        for (let side = 0; side < 5; side += 1) {
          const angle = (side / 5) * Math.PI * 2 - Math.PI / 2
          const px = u + offset + Math.cos(angle) * 22 * stretch
          const py = v + Math.sin(angle) * 22

          if (side === 0) {
            context.moveTo(px, py)
          } else {
            context.lineTo(px, py)
          }
        }

        context.closePath()
        context.fill()
      }
    })

    // Faixa lima da marca, como um detalhe de bola oficial.
    context.fillStyle = brandLime
    context.fillRect(0, height / 2 - 5, width, 10)
  }

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function pitchTexture(): CanvasTexture {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')

  if (context) {
    const stripes = 8

    for (let index = 0; index < stripes; index += 1) {
      context.fillStyle = index % 2 === 0 ? '#1a9c4c' : '#168a43'
      context.fillRect(0, (index * size) / stripes, size, size / stripes)
    }

    context.strokeStyle = 'rgba(255, 255, 255, 0.75)'
    context.lineWidth = 6
    context.beginPath()
    context.arc(size / 2, size / 2, size * 0.3, 0, Math.PI * 2)
    context.stroke()
    context.beginPath()
    context.moveTo(0, size / 2)
    context.lineTo(size, size / 2)
    context.stroke()

    // Borda some aos poucos: o gramado "flutua" no card.
    const fade = context.createRadialGradient(
      size / 2, size / 2, size * 0.3,
      size / 2, size / 2, size * 0.5,
    )
    fade.addColorStop(0, 'rgba(0, 0, 0, 1)')
    fade.addColorStop(1, 'rgba(0, 0, 0, 0)')
    context.globalCompositeOperation = 'destination-in'
    context.fillStyle = fade
    context.fillRect(0, 0, size, size)
  }

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

// ------------------------------------------------------------ boneco

function buildCharacter(look: AvatarLook, captain: boolean): Character {
  const geometries: BufferGeometry[] = []
  const materials: Material[] = []
  const textures: CanvasTexture[] = []

  const material = (color: string, roughness = 0.75) => {
    const created = new MeshStandardMaterial({ color, roughness, metalness: 0 })
    materials.push(created)
    return created
  }

  const mesh = (geometry: BufferGeometry, paint: Material, parent: Object3D) => {
    geometries.push(geometry)
    const created = new Mesh(geometry, paint)
    created.castShadow = true
    parent.add(created)
    return created
  }

  const group = (parent: Object3D, x = 0, y = 0, z = 0) => {
    const created = new Group()
    created.position.set(x, y, z)
    parent.add(created)
    return created
  }

  const kit = kits[look.kit]
  const skin = material(look.skin, 0.55)
  const shirt = material(kit.shirt, 0.7)
  const trim = material(kit.trim, 0.6)
  const shorts = material(kit.shorts, 0.75)
  const socks = material(kit.socks, 0.85)
  const boots = material(look.boots, 0.35)
  const hair = material(look.hairColor, 0.9)
  const dark = material('#15110e', 0.4)
  const white = material('#ffffff', 0.3)

  const root = new Group()
  const hips = group(root)

  // Quadril e short.
  mesh(new CapsuleGeometry(0.16, 0.08, 6, 16), shorts, hips).scale.set(1.2, 1, 0.85)

  // Tronco.
  const spine = group(hips, 0, 0.05, 0)
  const torso = mesh(new CapsuleGeometry(0.18, 0.24, 8, 20), shirt, spine)
  torso.position.y = 0.27
  torso.scale.set(1.2, 1, 0.76)
  const collar = mesh(new TorusGeometry(0.065, 0.016, 8, 20), trim, spine)
  collar.position.y = 0.53
  collar.rotation.x = Math.PI / 2

  const numberMap = numberTexture(look.number, kit.number)
  textures.push(numberMap)
  const numberMaterial = new MeshStandardMaterial({
    map: numberMap,
    transparent: true,
    roughness: 0.7,
  })
  materials.push(numberMaterial)
  const shirtNumber = mesh(new PlaneGeometry(0.17, 0.17), numberMaterial, spine)
  shirtNumber.position.set(0, 0.29, 0.142)
  shirtNumber.castShadow = false

  // Escudo verde com faixa lima no peito esquerdo.
  const crest = mesh(new CircleGeometry(0.026, 20), material(brandInk, 0.5), spine)
  crest.position.set(-0.09, 0.42, 0.133)
  crest.rotation.y = -0.25
  crest.castShadow = false
  const crestBand = mesh(new PlaneGeometry(0.05, 0.012), material(brandLime, 0.5), spine)
  crestBand.position.set(-0.09, 0.42, 0.135)
  crestBand.rotation.set(0, -0.25, 0.4)
  crestBand.castShadow = false

  // Pescoço e cabeça.
  const neck = mesh(new CylinderGeometry(0.05, 0.055, 0.1, 12), skin, spine)
  neck.position.y = 0.58
  const head = group(spine, 0, 0.62, 0)
  const skull = mesh(new SphereGeometry(0.14, 28, 20), skin, head)
  skull.position.y = 0.12
  skull.scale.set(0.96, 1.06, 1)

  const face = group(head, 0, 0.12, 0)

  for (const side of [-1, 1]) {
    const eye = mesh(new SphereGeometry(0.019, 12, 10), dark, face)
    eye.position.set(0.05 * side, 0.012, 0.128)
    eye.scale.set(0.85, 1.15, 0.55)
    const glint = mesh(new SphereGeometry(0.005, 6, 6), white, face)
    glint.position.set(0.05 * side + 0.005, 0.02, 0.139)
    glint.castShadow = false
    const brow = mesh(new BoxGeometry(0.05, 0.012, 0.012), hair, face)
    brow.position.set(0.05 * side, 0.058, 0.128)
    brow.rotation.z = -0.12 * side
    const ear = mesh(new SphereGeometry(0.03, 10, 8), skin, face)
    ear.position.set(0.135 * side, 0, 0)
    ear.scale.set(0.5, 1, 0.8)
  }

  const nose = mesh(new SphereGeometry(0.02, 10, 8), skin, face)
  nose.position.set(0, -0.012, 0.14)
  const mouth = mesh(new BoxGeometry(0.045, 0.008, 0.01), material('#6b2b20', 0.6), face)
  mouth.position.set(0, -0.058, 0.128)

  // Cabelo.
  const cap = (radius: number, coverage: number, paint: Material) => {
    const created = mesh(
      new SphereGeometry(radius, 28, 14, 0, Math.PI * 2, 0, Math.PI * coverage),
      paint,
      face,
    )
    created.rotation.x = -0.18
    created.scale.set(0.98, 1.08, 1.02)
    return created
  }

  const shaved = material(
    `#${new Color(look.hairColor).lerp(new Color(look.skin), 0.45).getHexString()}`,
    0.95,
  )

  switch (look.hairStyle) {
    case 'curto':
      cap(0.149, 0.5, hair)
      break
    case 'raspado':
      cap(0.144, 0.47, shaved)
      break
    case 'black': {
      const afro = mesh(new SphereGeometry(0.19, 24, 18), hair, face)
      afro.position.set(0, 0.1, -0.055)
      afro.scale.set(1, 0.8, 0.88)
      break
    }
    case 'moicano': {
      cap(0.144, 0.47, shaved)
      const crestHair = mesh(new TorusGeometry(0.152, 0.036, 8, 20, Math.PI * 0.95), hair, face)
      crestHair.rotation.set(0, Math.PI / 2, 0.05)
      crestHair.position.y = 0.012
      break
    }
    case 'longo': {
      cap(0.151, 0.52, hair)
      const back = mesh(new CapsuleGeometry(0.12, 0.12, 6, 16), hair, face)
      back.position.set(0, -0.07, -0.07)
      back.scale.set(1.05, 1, 0.6)
      break
    }
    case 'careca':
      break
  }

  if (look.beard) {
    const beard = mesh(
      new SphereGeometry(0.147, 24, 12, Math.PI / 2 - 1.2, 2.4, Math.PI * 0.64, Math.PI * 0.24),
      hair,
      face,
    )
    beard.scale.set(0.98, 1.08, 1.02)
  }

  // Braços.
  const buildArm = (side: -1 | 1) => {
    const shoulder = group(spine, 0.235 * side, 0.43, 0)
    mesh(new SphereGeometry(0.075, 14, 10), shirt, shoulder)
    const upper = mesh(new CapsuleGeometry(0.058, 0.18, 6, 12), skin, shoulder)
    upper.position.y = -0.14
    const sleeve = mesh(new CapsuleGeometry(0.07, 0.1, 6, 12), shirt, shoulder)
    sleeve.position.y = -0.07
    const cuff = mesh(new TorusGeometry(0.066, 0.012, 6, 16), trim, shoulder)
    cuff.position.y = -0.15
    cuff.rotation.x = Math.PI / 2

    if (captain && side === -1) {
      // A faixa de capitão: a marca do 10 e Faixa.
      const band = mesh(
        new CylinderGeometry(0.064, 0.064, 0.06, 16, 1, true),
        material(brandLime, 0.45),
        shoulder,
      )
      band.position.y = -0.2
    }

    const elbow = group(shoulder, 0, -0.27, 0)
    const forearm = mesh(new CapsuleGeometry(0.05, 0.17, 6, 12), skin, elbow)
    forearm.position.y = -0.11
    const hand = mesh(new SphereGeometry(0.052, 12, 10), skin, elbow)
    hand.position.y = -0.25
    hand.scale.set(0.85, 1, 0.7)
    return { shoulder, elbow }
  }

  // Pernas.
  const buildLeg = (side: -1 | 1) => {
    const hip = group(hips, hipHalfWidth * side, 0, 0)
    const thigh = mesh(new CapsuleGeometry(0.086, 0.28, 6, 12), skin, hip)
    thigh.position.y = -0.24
    const shortLeg = mesh(new CylinderGeometry(0.098, 0.112, 0.24, 16), shorts, hip)
    shortLeg.position.y = -0.1

    const knee = group(hip, 0, -0.45, 0)
    const shinTop = mesh(new CapsuleGeometry(0.07, 0.08, 6, 12), skin, knee)
    shinTop.position.y = -0.05
    const sock = mesh(new CapsuleGeometry(0.072, 0.22, 6, 12), socks, knee)
    sock.position.y = -0.27
    const sockBand = mesh(new TorusGeometry(0.072, 0.01, 6, 16), trim, knee)
    sockBand.position.y = -0.15
    sockBand.rotation.x = Math.PI / 2

    const ankle = group(knee, 0, -0.45, 0)
    const boot = mesh(new CapsuleGeometry(0.05, 0.13, 6, 12), boots, ankle)
    boot.rotation.x = Math.PI / 2
    boot.position.set(0, -0.03, 0.055)
    boot.scale.set(1, 1, 0.82)
    const sole = mesh(new BoxGeometry(0.085, 0.014, 0.21), dark, ankle)
    sole.position.set(0, -0.073, 0.055)
    return { hip, knee, ankle }
  }

  const leftArm = buildArm(-1)
  const rightArm = buildArm(1)
  const leftLeg = buildLeg(-1)
  const rightLeg = buildLeg(1)

  return {
    root,
    joints: {
      hips,
      spine,
      head,
      shoulderL: leftArm.shoulder,
      shoulderR: rightArm.shoulder,
      elbowL: leftArm.elbow,
      elbowR: rightArm.elbow,
      hipL: leftLeg.hip,
      hipR: rightLeg.hip,
      kneeL: leftLeg.knee,
      kneeR: rightLeg.knee,
      ankleL: leftLeg.ankle,
      ankleR: rightLeg.ankle,
    },
    dispose: () => {
      geometries.forEach((item) => item.dispose())
      materials.forEach((item) => item.dispose())
      textures.forEach((item) => item.dispose())
    },
  }
}

function applyPose(character: Character, ball: Object3D, pose: Pose) {
  const { joints } = character
  const [hx, hy, hz] = pose.hips

  joints.hips.position.set(hx, hy, hz)
  joints.spine.rotation.set(pose.spine[0], pose.spine[1], pose.spine[2])

  const headPoint: Vec3 = [hx, hy + 0.05 + 0.62 + 0.12, hz + 0.05]
  const gaze = lookAt(headPoint, pose.ball)
  joints.head.rotation.set(
    gaze.pitch - pose.spine[0] * 0.8,
    gaze.yaw - pose.spine[1],
    -pose.spine[2] * 0.5,
  )

  joints.shoulderL.rotation.set(-pose.arms.l.swing, 0, -pose.arms.l.raise)
  joints.shoulderR.rotation.set(-pose.arms.r.swing, 0, pose.arms.r.raise)
  joints.elbowL.rotation.set(-pose.arms.l.elbow, 0, 0)
  joints.elbowR.rotation.set(-pose.arms.r.elbow, 0, 0)

  const legs = [
    { side: -1, foot: pose.feet.l, hip: joints.hipL, knee: joints.kneeL, ankle: joints.ankleL },
    { side: 1, foot: pose.feet.r, hip: joints.hipR, knee: joints.kneeR, ankle: joints.ankleR },
  ]

  for (const leg of legs) {
    const angles = solveLeg([hx + hipHalfWidth * leg.side, hy, hz], leg.foot)
    leg.hip.rotation.set(angles.thighX, 0, angles.thighZ)
    leg.knee.rotation.set(angles.knee, 0, 0)
    leg.ankle.rotation.set(angles.foot, 0, -angles.thighZ)
  }

  ball.position.set(pose.ball[0], pose.ball[1], pose.ball[2])
  ball.rotation.set(pose.ballSpin[0], 0, pose.ballSpin[1])
}

// ------------------------------------------------------------ palco

export function createPlayerStage(canvas: HTMLCanvasElement, options: StageOptions): PlayerStage {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'low-power',
  })
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
  renderer.setPixelRatio(pixelRatio)
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap

  const scene = new Scene()
  const camera = new PerspectiveCamera(28, 1, 0.1, 30)
  camera.position.set(0, 1.18, 4.9)
  camera.lookAt(0, 0.92, 0)

  scene.add(new HemisphereLight('#f1ffe0', '#0c2a1b', 1.25))
  const sun = new DirectionalLight('#ffffff', 2.4)
  sun.position.set(1.8, 4.2, 3.2)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.camera.left = -1.4
  sun.shadow.camera.right = 1.4
  sun.shadow.camera.top = 2.2
  sun.shadow.camera.bottom = -0.6
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 10
  sun.shadow.radius = 4
  sun.shadow.bias = -0.0008
  scene.add(sun)
  const rim = new DirectionalLight(brandLime, 1.1)
  rim.position.set(-2.4, 2.2, -2.8)
  scene.add(rim)

  // Tudo que gira junto quando o jogador arrasta o dedo.
  const turntable = new Group()
  scene.add(turntable)

  const pitchMap = pitchTexture()
  const pitchGeometry = new CircleGeometry(1.9, 64)
  const pitchMaterial = new MeshStandardMaterial({
    map: pitchMap,
    transparent: true,
    roughness: 0.95,
    depthWrite: false,
  })
  const pitch = new Mesh(pitchGeometry, pitchMaterial)
  pitch.rotation.x = -Math.PI / 2
  pitch.receiveShadow = true
  turntable.add(pitch)

  const ballMap = ballTexture()
  const ballGeometry = new SphereGeometry(0.11, 32, 20)
  const ballMaterial = new MeshStandardMaterial({ map: ballMap, roughness: 0.42 })
  const ball = new Mesh(ballGeometry, ballMaterial)
  ball.castShadow = true
  turntable.add(ball)

  let character = buildCharacter(options.look, options.captain)
  turntable.add(character.root)

  // ---- estado da animação
  let pinnedSkill: SkillId | null = null
  let currentSkill: SkillId = 'peito'
  let skillStartedAt = 0
  let previousPose: Pose | null = null
  let blendStartedAt = -10
  let lastReported: SkillId | null = null

  let active = true
  let frame = 0
  let lastTime = performance.now()
  let clock = 0
  let disposed = false

  // ---- arrastar para girar (começa de três quartos, mais bonito que de frente)
  const restYaw = -0.38
  let yaw = restYaw
  let yawVelocity = 0
  let dragging = false
  let dragX = 0
  let lastInteraction = -10

  const reportSkill = () => {
    if (lastReported !== currentSkill) {
      lastReported = currentSkill
      options.onSkillChange?.(currentSkill)
    }
  }

  const switchSkill = (next: SkillId) => {
    if (next === currentSkill) {
      return
    }

    previousPose = skills[currentSkill].pose(clock - skillStartedAt)
    blendStartedAt = clock
    currentSkill = next
    skillStartedAt = clock
    reportSkill()
  }

  const currentPose = (): Pose => {
    if (options.reducedMotion) {
      return standingPose()
    }

    const skill = skills[currentSkill]
    const elapsed = clock - skillStartedAt

    // Sozinho, troca de lance a cada dois ciclos.
    if (!pinnedSkill && elapsed >= skill.duration * 2) {
      const next = skillOrder[(skillOrder.indexOf(currentSkill) + 1) % skillOrder.length]
      switchSkill(next)
      return currentPose()
    }

    const pose = skill.pose(elapsed)
    const blend = (clock - blendStartedAt) / 0.45

    return previousPose && blend < 1 ? blendPose(previousPose, pose, blend) : pose
  }

  const resize = () => {
    const width = canvas.clientWidth
    const height = canvas.clientHeight

    if (width === 0 || height === 0) {
      return
    }

    const needed = Math.round(width * pixelRatio) !== canvas.width ||
      Math.round(height * pixelRatio) !== canvas.height

    if (needed) {
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
  }

  const renderFrame = () => {
    resize()
    applyPose(character, ball, currentPose())

    if (!dragging) {
      yaw += yawVelocity
      yawVelocity *= 0.92

      // Sem mexer por um tempo, volta devagar para de frente.
      if (clock - lastInteraction > 2.5) {
        const idle = restYaw + (options.reducedMotion ? 0 : Math.sin(clock * 0.35) * 0.2)
        yaw += (idle - yaw) * 0.02
      }
    }

    turntable.rotation.y = yaw
    renderer.render(scene, camera)
  }

  // Aparelho lento: baixa a resolução em vez de travar.
  let slowFrames = 0

  const loop = (now: number) => {
    if (disposed) {
      return
    }

    const delta = Math.min(0.1, (now - lastTime) / 1000)
    lastTime = now
    clock += delta

    if (delta > 0.034 && pixelRatio > 1) {
      slowFrames += 1

      if (slowFrames > 45) {
        pixelRatio = 1
        renderer.setPixelRatio(1)
        slowFrames = 0
      }
    } else {
      slowFrames = Math.max(0, slowFrames - 1)
    }

    renderFrame()

    if (active && !options.reducedMotion) {
      frame = requestAnimationFrame(loop)
    } else {
      frame = 0
    }
  }

  const start = () => {
    if (frame || disposed) {
      return
    }

    lastTime = performance.now()
    frame = requestAnimationFrame(loop)
  }

  const onPointerDown = (event: PointerEvent) => {
    dragging = true
    dragX = event.clientX
    yawVelocity = 0
    lastInteraction = clock
  }

  const onPointerMove = (event: PointerEvent) => {
    if (!dragging) {
      return
    }

    const delta = (event.clientX - dragX) * 0.012
    dragX = event.clientX
    yaw += delta
    yawVelocity = delta
    lastInteraction = clock

    if (options.reducedMotion) {
      renderFrame()
    }
  }

  const onPointerUp = () => {
    dragging = false
    lastInteraction = clock
  }

  const onContextLost = (event: Event) => {
    event.preventDefault()
    options.onContextLost?.()
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
  canvas.addEventListener('webglcontextlost', onContextLost)

  reportSkill()

  if (options.reducedMotion) {
    renderFrame()
  } else {
    start()
  }

  return {
    setLook: (look, captain) => {
      turntable.remove(character.root)
      character.dispose()
      character = buildCharacter(look, captain)
      turntable.add(character.root)

      if (!frame) {
        renderFrame()
      }
    },
    setSkill: (skill) => {
      pinnedSkill = skill

      if (skill) {
        switchSkill(skill)
      }
    },
    setActive: (next) => {
      active = next

      if (next && !options.reducedMotion) {
        start()
      }
    },
    seek: (seconds) => {
      active = false
      cancelAnimationFrame(frame)
      frame = 0
      previousPose = null
      clock = skillStartedAt + seconds
      lastInteraction = clock
      yaw = restYaw
      yawVelocity = 0
      renderFrame()
    },
    dispose: () => {
      disposed = true
      cancelAnimationFrame(frame)
      canvas.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      canvas.removeEventListener('webglcontextlost', onContextLost)
      character.dispose()
      pitchGeometry.dispose()
      pitchMaterial.dispose()
      pitchMap.dispose()
      ballGeometry.dispose()
      ballMaterial.dispose()
      ballMap.dispose()
      renderer.dispose()
    },
  }
}

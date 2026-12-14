/**
 * Palco 3D do jogador: gramado, bola e o boneco de verdade (character.ts),
 * animado pelos lances de motion.ts. Fica num chunk separado (three.js é
 * pesado) e só carrega quando a tela do boneco aparece.
 */

import {
  ACESFilmicToneMapping,
  CanvasTexture,
  CircleGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { AvatarLook } from '../../utils/avatarLook'
import { createCharacter, type PlayerCharacter } from './character'
import {
  blendPose,
  skillOrder,
  skills,
  standingPose,
  type Pose,
  type SkillId,
  type Vec3,
} from './motion'

const brandLime = '#d7ff3a'
const brandInk = '#0c2a1b'

export type StageOptions = {
  look: AvatarLook
  captain: boolean
  reducedMotion: boolean
  onSkillChange?: (skill: SkillId) => void
  /** O boneco terminou de carregar (ou não deu para carregar). */
  onLoad?: (result: 'ready' | 'error') => void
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
  // Reflexo suave de "estúdio": pele e tecido ficam com cara de material de verdade.
  const pmrem = new PMREMGenerator(renderer)
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = environment
  scene.environmentIntensity = 0.45
  pmrem.dispose()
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

  let character: PlayerCharacter | null = null
  let wantedLook = { look: options.look, captain: options.captain }
  let loading = 0

  const loadCharacter = (look: AvatarLook, captain: boolean) => {
    const ticket = ++loading

    createCharacter(look, captain)
      .then((next) => {
        if (disposed || ticket !== loading) {
          next.dispose()
          return
        }

        if (character) {
          turntable.remove(character.root)
          character.dispose()
        }

        character = next
        next.setLook(wantedLook.look, wantedLook.captain)
        turntable.add(next.root)
        options.onLoad?.('ready')
        renderFrame()
      })
      .catch((error: unknown) => {
        if (!disposed && ticket === loading) {
          console.error('Não deu para carregar o boneco 3D:', error)
          options.onLoad?.('error')
        }
      })
  }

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

  // Quanto do corpo segue o lance (1) ou a animação pronta (0).
  let procedural = 1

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

  const renderFrame = (delta = 0) => {
    resize()
    const pose = currentPose()
    const clip = options.reducedMotion ? undefined : skills[currentSkill].clip

    if (character) {
      character.play(clip ?? 'Idle_Loop')
      const target = clip ? 0 : 1
      procedural += (target - procedural) * Math.min(1, delta * 6)

      if (delta === 0) {
        procedural = target
      }

      character.update(delta)
      character.rig.apply(pose, procedural)
    }

    ball.position.set(pose.ball[0], pose.ball[1], pose.ball[2])
    ball.rotation.set(pose.ballSpin[0], 0, pose.ballSpin[1])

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

    renderFrame(delta)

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

    // Parado (pausado ou movimento reduzido): desenha só quando gira.
    if (!frame) {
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
  loadCharacter(options.look, options.captain)

  if (options.reducedMotion) {
    renderFrame()
  } else {
    start()
  }

  return {
    setLook: (look, captain) => {
      wantedLook = { look, captain }

      if (character && character.body === look.body) {
        character.setLook(look, captain)

        if (!frame) {
          renderFrame()
        }

        return
      }

      loadCharacter(look, captain)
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
      character?.setTime(skills[currentSkill].clip ?? 'Idle_Loop', seconds)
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
      character?.dispose()
      environment.dispose()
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

/**
 * Boneco 3D de verdade (modelos CC0 da Quaternius, otimizados em
 * scripts/player3d/build-assets.mjs): carrega corpo, cabelos e animações,
 * monta o visual de cada jogador e devolve o esqueleto pronto para os
 * lances.
 */

import {
  AnimationMixer,
  BufferAttribute,
  Color,
  LoopRepeat,
  Mesh,
  MeshStandardMaterial,
  type AnimationAction,
  type Bone,
  type BufferGeometry,
  type Object3D,
  type SkinnedMesh,
  type Texture,
} from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { clone as cloneWithSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import type { AvatarLook } from '../../utils/avatarLook'
import { applyKitShader, crestTexture, kits, numberTexture, type KitUniforms } from './kitMaterial'
import { createRig, type Rig } from './rig'

const assetBase = `${import.meta.env.BASE_URL}models/player/`
/** Mude quando gerar os arquivos 3D de novo (fura o cache dos aparelhos). */
const assetVersion = 1
/** O corpo e o cabelo vêm com a cor "neutra": o tom é multiplicado aqui. */
const skinBase = 0.72
const hairBase = 0.8

export type ClipName = 'Idle_Loop' | 'Dance_Loop'

let loader: GLTFLoader | null = null
const loads = new Map<string, Promise<GLTF>>()

function load(file: string): Promise<GLTF> {
  if (!loader) {
    loader = new GLTFLoader()
    loader.setMeshoptDecoder(MeshoptDecoder)
  }

  let pending = loads.get(file)

  if (!pending) {
    pending = loader.loadAsync(`${assetBase}${file}?v=${assetVersion}`)
    // Se falhar (sem internet), a próxima tentativa baixa de novo.
    pending.catch(() => loads.delete(file))
    loads.set(file, pending)
  }

  return pending
}

const armBones = /^(upperarm|lowerarm|hand|index|middle|pinky|ring|thumb)_/

/**
 * Marca quais vértices são do braço (o uniforme usa para a manga).
 * Calculado uma vez por geometria, pelo osso que mais mexe no vértice.
 */
function markArms(mesh: SkinnedMesh) {
  const geometry = mesh.geometry as BufferGeometry

  if (geometry.getAttribute('kitHint')) {
    return
  }

  const index = geometry.getAttribute('skinIndex')
  const weight = geometry.getAttribute('skinWeight')
  const names = mesh.skeleton.bones.map((bone) => bone.name)
  const hint = new Float32Array(index.count)

  for (let vertex = 0; vertex < index.count; vertex += 1) {
    let best = 0
    let bestWeight = -1

    for (let slot = 0; slot < 4; slot += 1) {
      const value = weight.getComponent(vertex, slot)

      if (value > bestWeight) {
        bestWeight = value
        best = index.getComponent(vertex, slot)
      }
    }

    hint[vertex] = armBones.test(names[best] ?? '') ? 1 : 0
  }

  geometry.setAttribute('kitHint', new BufferAttribute(hint, 1))
}

export type PlayerCharacter = {
  root: Object3D
  rig: Rig
  body: AvatarLook['body']
  /** Toca uma animação de base (troca suave). */
  play: (clip: ClipName, fade?: number) => void
  /** Avança as animações de base. */
  update: (delta: number) => void
  /** Vai para um instante fixo da animação (testes e prints), sem transição. */
  setTime: (clip: ClipName, seconds: number) => void
  setLook: (look: AvatarLook, captain: boolean) => void
  dispose: () => void
}

export async function createCharacter(look: AvatarLook, captain: boolean): Promise<PlayerCharacter> {
  const [bodyFile, hairFile, movesFile] = await Promise.all([
    load(`body-${look.body}.glb`),
    load('hair.glb'),
    load('moves.glb'),
  ])

  const root = cloneWithSkeleton(bodyFile.scene)
  const materials: MeshStandardMaterial[] = []
  const textures: Texture[] = []
  const found: { body?: SkinnedMesh; head?: Bone } = {}

  root.traverse((node) => {
    const mesh = node as SkinnedMesh

    if (mesh.isSkinnedMesh) {
      mesh.castShadow = true
      // A caixa de corte é da pose parada; com lances ela sairia errada.
      mesh.frustumCulled = false

      if (mesh.name === 'body' || (mesh.material as MeshStandardMaterial).name === 'skin') {
        found.body = mesh
      }
    }

    if ((node as Bone).isBone && node.name === 'Head') {
      found.head = node as Bone
    }
  })

  const { body, head } = found

  if (!body || !head) {
    throw new Error('Modelo do boneco incompleto.')
  }

  markArms(body)
  const skin = (body.material as MeshStandardMaterial).clone()
  materials.push(skin)
  body.material = skin

  const rig = createRig(root)
  const crest = crestTexture()
  let number = numberTexture(look.number)
  textures.push(crest)
  const kit: KitUniforms = applyKitShader(skin, rig.frame, number, crest)

  // Cabelo, barba e sobrancelha: presos no osso da cabeça.
  const hairMaterial = new MeshStandardMaterial()
  const pieces = new Map<string, Mesh>()
  materials.push(hairMaterial)

  hairFile.scene.traverse((node) => {
    const source = node as Mesh

    if (!source.isMesh) {
      return
    }

    const sourceMaterial = source.material as MeshStandardMaterial

    if (!hairMaterial.map) {
      hairMaterial.copy(sourceMaterial)
    }

    const material = sourceMaterial.map === hairMaterial.map ? hairMaterial : sourceMaterial.clone()

    if (material !== hairMaterial) {
      materials.push(material)
    }

    const piece = new Mesh(source.geometry, material)
    piece.name = source.name
    // A compressão guarda escala e deslocamento no nó: copia junto.
    piece.position.copy(source.position)
    piece.quaternion.copy(source.quaternion)
    piece.scale.copy(source.scale)
    piece.castShadow = true
    piece.visible = false
    head.add(piece)
    pieces.set(source.name, piece)
  })

  const mixer = new AnimationMixer(root)
  const actions = new Map<ClipName, AnimationAction>()

  for (const clip of movesFile.animations) {
    const action = mixer.clipAction(clip)
    action.setLoop(LoopRepeat, Infinity)
    actions.set(clip.name as ClipName, action)
  }

  let playing: ClipName | null = null

  const play = (name: ClipName, fade = 0.35) => {
    if (playing === name) {
      return
    }

    const next = actions.get(name)

    if (!next) {
      return
    }

    next.reset().setEffectiveWeight(1).play()

    if (playing) {
      actions.get(playing)?.crossFadeTo(next, fade, false)
    }

    playing = name
  }

  const setLook = (next: AvatarLook, isCaptain: boolean) => {
    skin.color.set(next.skin).multiplyScalar(1 / skinBase)

    const hairColor = new Color(next.hairColor).multiplyScalar(1 / hairBase)
    const female = next.body === 'f'
    const style = next.hairStyle === 'raspado' && female ? 'raspado-f' : next.hairStyle

    for (const [name, piece] of pieces) {
      const material = piece.material as MeshStandardMaterial
      material.color.copy(hairColor)
      piece.visible =
        name === `hair-${style}` ||
        (name === 'beard' && next.beard) ||
        name === (female ? 'brows-f' : 'brows-m')
    }

    kit.setColors(kits[next.kit], next.boots)
    kit.setCaptain(isCaptain)

    const fresh = numberTexture(next.number)
    kit.setNumber(fresh)
    number.dispose()
    number = fresh
  }

  setLook(look, captain)
  play('Idle_Loop', 0)

  return {
    root,
    rig,
    body: look.body,
    play,
    update: (delta) => {
      rig.restore()
      mixer.update(delta)
      rig.capture()
      rig.fitClip()
      rig.relaxHands(0.55)
    },
    setTime: (clip, seconds) => {
      mixer.stopAllAction()
      playing = null
      play(clip, 0)
      rig.restore()
      mixer.setTime(seconds)
      rig.capture()
      rig.fitClip()
      rig.relaxHands(0.55)
    },
    setLook,
    dispose: () => {
      mixer.stopAllAction()
      materials.forEach((material) => material.dispose())
      textures.forEach((texture) => texture.dispose())
      number.dispose()
      // Geometrias e texturas dos arquivos ficam no cache (outro boneco usa).
    },
  }
}

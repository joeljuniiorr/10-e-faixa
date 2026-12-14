/**
 * Liga os lances de motion.ts ao esqueleto de verdade do boneco: quadril,
 * coluna, braços e cabeça entram por cima da animação de base (respiração,
 * mãos, ombros), e as pernas são resolvidas por IK para o pé encostar na
 * bola no lugar certo.
 *
 * Tudo é calculado no espaço do modelo: y para cima, o jogador olha para
 * +z e o lado esquerdo dele é +x.
 */

import { Euler, Matrix4, Quaternion, Vector3, type Bone, type Object3D } from 'three'
import { lookAt, type ArmPose, type FootTarget, type Pose } from './motion'
import type { KitFrame } from './kitMaterial'

const relaxedRaise = 0.18
const relaxedElbow = 0.35
/** Altura do quadril do boneco da biblioteca de animações (para a escala). */
const libraryPelvisHeight = 0.917

type Leg = { thigh: Bone; calf: Bone; foot: Bone; side: number }
type Arm = { upper: Bone; lower: Bone; side: number }

export type Rig = {
  frame: KitFrame
  /** Ajusta a altura do quadril das animações para o corpo deste boneco. */
  fitClip: () => void
  /**
   * O mixer do three só regrava um osso quando o valor da animação muda.
   * Como os lances mexem por cima, antes de cada quadro os ossos voltam
   * ao valor puro da animação (restore) e depois ele é guardado (capture).
   */
  restore: () => void
  capture: () => void
  /** Abre um pouco as mãos (a animação de base vem de punho fechado). */
  relaxHands: (amount: number) => void
  /** Aplica o lance por cima da animação de base (weight 0..1). */
  apply: (pose: Pose, weight: number) => void
  /** Posição do topo da cabeça (para enquadrar a câmera). */
  height: number
}

const tmpQ = new Quaternion()
const tmpQ2 = new Quaternion()
const tmpQ3 = new Quaternion()
const tmpV = new Vector3()
const tmpEuler = new Euler()

/** Rotação e posição de um osso no espaço do modelo (sobe a hierarquia). */
function modelTransform(model: Object3D, node: Object3D, outQ: Quaternion, outP?: Vector3) {
  const chain: Object3D[] = []
  let current: Object3D | null = node

  while (current && current !== model) {
    chain.push(current)
    current = current.parent
  }

  outQ.identity()
  outP?.set(0, 0, 0)

  for (let index = chain.length - 1; index >= 0; index -= 1) {
    const item = chain[index]

    if (outP) {
      tmpV.copy(item.position).multiply(item.scale).applyQuaternion(outQ)
      outP.add(tmpV)
    }

    outQ.multiply(item.quaternion)
  }
}

function modelQuat(model: Object3D, node: Object3D, out: Quaternion) {
  modelTransform(model, node, out)
  return out
}

/** Gira o osso (no espaço do modelo) para ficar com a rotação pedida. */
function setModelQuat(model: Object3D, bone: Bone, target: Quaternion, weight: number) {
  const parentQ = modelQuat(model, bone.parent ?? model, tmpQ3)
  const local = parentQ.invert().multiply(target)

  if (weight >= 0.999) {
    bone.quaternion.copy(local)
  } else {
    bone.quaternion.slerp(local, weight)
  }
}

/** Soma uma rotação (espaço do modelo) por cima da rotação atual. */
function rotateModel(model: Object3D, bone: Bone, delta: Quaternion) {
  const current = modelQuat(model, bone, new Quaternion())
  setModelQuat(model, bone, current.premultiply(delta), 1)
}

/** Rotação que leva a base (direção, frente) de antes para a de depois. */
function aim(fromDir: Vector3, fromFront: Vector3, toDir: Vector3, toFront: Vector3, out: Quaternion) {
  const a = new Matrix4().makeBasis(fromDir, fromFront, new Vector3().crossVectors(fromDir, fromFront))
  const b = new Matrix4().makeBasis(toDir, toFront, new Vector3().crossVectors(toDir, toFront))
  return out.setFromRotationMatrix(b.multiply(a.transpose()))
}

export function createRig(model: Object3D): Rig {
  const bones = new Map<string, Bone>()

  model.traverse((node) => {
    if ((node as Bone).isBone) {
      bones.set(node.name, node as Bone)
    }
  })

  const bone = (name: string) => {
    const found = bones.get(name)

    if (!found) {
      throw new Error(`Osso ${name} não encontrado no modelo.`)
    }

    return found
  }

  // Pose de referência (como veio no arquivo): guarda rotações e posições.
  const bindQ = new Map<Bone, Quaternion>()
  const bindP = new Map<Bone, Vector3>()

  for (const item of bones.values()) {
    const q = new Quaternion()
    const p = new Vector3()
    modelTransform(model, item, q, p)
    bindQ.set(item, q)
    bindP.set(item, p)
  }

  const pelvis = bone('pelvis')
  const spine = [bone('spine_01'), bone('spine_02'), bone('spine_03')]
  const neck = bone('neck_01')
  const head = bone('Head')
  const legs: Leg[] = (['l', 'r'] as const).map((suffix) => {
    const thigh = bone(`thigh_${suffix}`)
    return {
      thigh,
      calf: bone(`calf_${suffix}`),
      foot: bone(`foot_${suffix}`),
      side: Math.sign(bindP.get(thigh)!.x),
    }
  })
  const arms: Arm[] = (['l', 'r'] as const).map((suffix) => {
    const upper = bone(`upperarm_${suffix}`)
    return { upper, lower: bone(`lowerarm_${suffix}`), side: Math.sign(bindP.get(upper)!.x) }
  })

  const fingers = [...bones.values()].filter((item) => /^(index|middle|pinky|ring)_0[1-3]_/.test(item.name))
  const fingerBind = new Map(fingers.map((item) => [item, item.quaternion.clone()]))

  const pelvisBind = bindP.get(pelvis)!.clone()
  const hipBind = bindP.get(legs[0].thigh)!.clone()
  const ankleBind = bindP.get(legs[0].foot)!.clone()
  const kneeBind = bindP.get(legs[0].calf)!.clone()
  const thighLength = hipBind.distanceTo(kneeBind)
  const shinLength = kneeBind.distanceTo(ankleBind)
  // Nos lances o tornozelo fica ~2 cm à frente do quadril; aqui ele fica
  // atrás no corpo em pé. Empurra o corpo para frente para bater.
  const hipShiftZ = hipBind.z - ankleBind.z
  const clipScale = pelvisBind.y / libraryPelvisHeight

  let top = 0
  model.traverse((node) => {
    const mesh = node as Object3D & { geometry?: { boundingBox: { max: Vector3 } | null; computeBoundingBox: () => void } }

    if (mesh.geometry) {
      mesh.geometry.computeBoundingBox()
      top = Math.max(top, mesh.geometry.boundingBox?.max.y ?? 0)
    }
  })

  const frame: KitFrame = {
    shoulderX: Math.abs(bindP.get(arms[0].upper)!.x),
    neckY: bindP.get(neck)!.y,
    neckZ: bindP.get(neck)!.z,
    chestY: bindP.get(spine[2])!.y,
    torsoZ: bindP.get(spine[0])!.z,
    hipY: hipBind.y,
    kneeY: kneeBind.y,
    ankleY: ankleBind.y,
  }

  // Frente do joelho para a IK: para frente e um pouco para cima, assim
  // o joelho sobe junto quando o pé vai alto (embaixadinha).
  const pole = new Vector3()
  const forward = new Vector3(0, 0, 1)
  const frontOf = (dir: Vector3) =>
    forward.clone().sub(dir.clone().multiplyScalar(forward.dot(dir))).normalize()
  const bindThighDir = kneeBind.clone().sub(hipBind).normalize()
  const bindShinDir = ankleBind.clone().sub(kneeBind).normalize()
  const bindThighFront = frontOf(bindThighDir)
  const bindShinFront = frontOf(bindShinDir)

  function solveLeg(leg: Leg, target: FootTarget, weight: number) {
    const hip = new Vector3()
    modelTransform(model, leg.thigh, tmpQ, hip)

    const ankle = new Vector3(target.pos[0], target.pos[1], target.pos[2])
    const toAnkle = ankle.clone().sub(hip)
    const maxReach = thighLength + shinLength - 0.002
    const distance = Math.min(maxReach, Math.max(0.12, toAnkle.length()))
    const dir = toAnkle.normalize()

    pole.set(leg.side * 0.14, 0.55, 1).normalize()
    const bend = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize()
    const along = (thighLength ** 2 - shinLength ** 2 + distance ** 2) / (2 * distance)
    const rise = Math.sqrt(Math.max(0, thighLength ** 2 - along ** 2))
    const knee = hip.clone().add(dir.clone().multiplyScalar(along)).add(bend.clone().multiplyScalar(rise))
    const reached = hip.clone().add(dir.clone().multiplyScalar(distance))

    // Plano da perna: a frente de cada osso é perpendicular a ele, no plano.
    const normal = new Vector3().crossVectors(bend, dir).normalize()
    const thighDir = knee.clone().sub(hip).normalize()
    const shinDir = reached.clone().sub(knee).normalize()
    const thighFront = new Vector3().crossVectors(thighDir, normal).normalize()
    const shinFront = new Vector3().crossVectors(shinDir, normal).normalize()

    const thighQ = aim(bindThighDir, bindThighFront, thighDir, thighFront, new Quaternion()).multiply(bindQ.get(leg.thigh)!)
    setModelQuat(model, leg.thigh, thighQ, weight)
    const shinQ = aim(bindShinDir, bindShinFront, shinDir, shinFront, new Quaternion()).multiply(bindQ.get(leg.calf)!)
    setModelQuat(model, leg.calf, shinQ, weight)

    // Pé: acompanha para onde a perna aponta e inclina a ponta.
    const yaw = Math.atan2(-normal.z, normal.x)
    tmpEuler.set(target.pitch, yaw, 0, 'YXZ')
    const footQ = new Quaternion().setFromEuler(tmpEuler).multiply(bindQ.get(leg.foot)!)
    setModelQuat(model, leg.foot, footQ, weight)
  }

  function applyArm(arm: Arm, pose: ArmPose, spineQ: Quaternion, weight: number) {
    tmpEuler.set(-pose.swing * weight, 0, arm.side * (pose.raise - relaxedRaise) * weight, 'XYZ')
    const local = new Quaternion().setFromEuler(tmpEuler)
    // A rotação vale no referencial do tronco (que já inclinou).
    const delta = spineQ.clone().multiply(local).multiply(spineQ.clone().invert())
    rotateModel(model, arm.upper, delta)

    const upperFrame = spineQ.clone().multiply(local)
    const elbow = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -(pose.elbow - relaxedElbow) * weight)
    rotateModel(model, arm.lower, upperFrame.clone().multiply(elbow).multiply(upperFrame.invert()))
  }

  const driven = [pelvis, ...spine, neck, head, ...fingers]

  for (const leg of legs) {
    driven.push(leg.thigh, leg.calf, leg.foot)
  }

  for (const arm of arms) {
    driven.push(arm.upper, arm.lower)
  }

  const raw = driven.map((item) => ({ bone: item, q: item.quaternion.clone(), p: item.position.clone() }))

  return {
    frame,
    height: top,
    restore: () => {
      for (const item of raw) {
        item.bone.quaternion.copy(item.q)
        item.bone.position.copy(item.p)
      }
    },
    capture: () => {
      for (const item of raw) {
        item.q.copy(item.bone.quaternion)
        item.p.copy(item.bone.position)
      }
    },
    relaxHands: (amount) => {
      for (const finger of fingers) {
        finger.quaternion.slerp(fingerBind.get(finger)!, amount)
      }
    },
    fitClip: () => {
      pelvis.position.multiplyScalar(clipScale)
    },
    apply: (pose, weight) => {
      if (weight <= 0.001) {
        return
      }

      // Quadril: posição do lance (convertida para o osso).
      const [hx, hy, hz] = pose.hips
      const pelvisModel = new Vector3(
        hx,
        hy + (pelvisBind.y - hipBind.y),
        hz + hipShiftZ + (pelvisBind.z - hipBind.z),
      )
      const parentQ = new Quaternion()
      const parentP = new Vector3()
      modelTransform(model, pelvis.parent ?? model, parentQ, parentP)
      const pelvisLocal = pelvisModel.sub(parentP).applyQuaternion(parentQ.clone().invert())
      pelvis.position.lerp(pelvisLocal, weight)

      tmpEuler.set(0, pose.spine[1] * 0.3 * weight, pose.spine[2] * 0.3 * weight, 'XYZ')
      rotateModel(model, pelvis, tmpQ2.setFromEuler(tmpEuler))

      // Coluna: divide a inclinação pelas três vértebras.
      tmpEuler.set(
        (pose.spine[0] / 3) * weight,
        ((pose.spine[1] * 0.7) / 3) * weight,
        ((pose.spine[2] * 0.7) / 3) * weight,
        'XYZ',
      )
      const step = new Quaternion().setFromEuler(tmpEuler)

      for (const item of spine) {
        rotateModel(model, item, step)
      }

      const spineQ = new Quaternion().setFromEuler(
        new Euler(pose.spine[0] * weight, pose.spine[1] * 0.7 * weight, pose.spine[2] * weight, 'XYZ'),
      )

      // Braços: lado -x do modelo é o "l" dos lances.
      for (const arm of arms) {
        applyArm(arm, arm.side < 0 ? pose.arms.l : pose.arms.r, spineQ, weight)
      }

      // Cabeça acompanha a bola (o pescoço ajuda um pouco).
      const headPos = new Vector3()
      const headQ = new Quaternion()
      modelTransform(model, head, headQ, headPos)
      const gaze = lookAt([headPos.x, headPos.y + 0.08, headPos.z], pose.ball)
      tmpEuler.set(gaze.pitch * 0.9, gaze.yaw, -pose.spine[2] * 0.3, 'YXZ')
      const wanted = new Quaternion().setFromEuler(tmpEuler).multiply(bindQ.get(head)!)
      const towards = wanted.clone().multiply(headQ.clone().invert())
      rotateModel(model, neck, new Quaternion().slerp(towards, 0.4 * weight))
      setModelQuat(model, head, wanted, weight)

      // Pernas por último (dependem de onde o quadril ficou).
      for (const leg of legs) {
        solveLeg(leg, leg.side < 0 ? pose.feet.l : pose.feet.r, weight)
      }
    },
  }
}

import { describe, expect, it } from 'vitest'
import {
  ballRadius,
  flight,
  hipHalfWidth,
  lookAt,
  shinLength,
  skillOrder,
  skills,
  solveLeg,
  standingPose,
  thighLength,
  type Pose,
  type Vec3,
} from './motion'

function allNumbers(pose: Pose): number[] {
  return [
    ...pose.hips,
    ...pose.spine,
    ...Object.values(pose.arms).flatMap((arm) => [arm.raise, arm.swing, arm.elbow]),
    ...Object.values(pose.feet).flatMap((foot) => [...foot.pos, foot.pitch]),
    ...pose.ball,
    ...pose.ballSpin,
  ]
}

function distance(a: Vec3, b: Vec3) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

describe('lances do boneco', () => {
  for (const id of skillOrder) {
    const skill = skills[id]

    it(`${id}: números válidos, bola acima do chão e pés alcançáveis`, () => {
      for (let t = 0; t < skill.duration; t += 0.01) {
        const pose = skill.pose(t)
        expect(allNumbers(pose).every(Number.isFinite)).toBe(true)
        expect(pose.ball[1]).toBeGreaterThanOrEqual(ballRadius - 0.001)

        for (const side of ['l', 'r'] as const) {
          const hip: Vec3 = [
            pose.hips[0] + (side === 'l' ? -hipHalfWidth : hipHalfWidth),
            pose.hips[1],
            pose.hips[2],
          ]
          expect(distance(hip, pose.feet[side].pos)).toBeLessThanOrEqual(
            thighLength + shinLength + 0.06,
          )
          expect(pose.feet[side].pos[1]).toBeGreaterThan(0.03)
        }
      }
    })

    it(`${id}: o ciclo fecha sem pulo da bola`, () => {
      const end = skill.pose(skill.duration - 0.001)
      const start = skill.pose(0)
      expect(distance(end.ball, start.ball)).toBeLessThan(0.03)
    })

    it(`${id}: a bola não teleporta entre quadros`, () => {
      let previous = skill.pose(0).ball

      for (let t = 1 / 60; t < skill.duration; t += 1 / 60) {
        const ball = skill.pose(t).ball
        expect(distance(previous, ball)).toBeLessThan(0.2)
        previous = ball
      }
    })
  }

  it('flight sai e chega nos pontos pedidos', () => {
    const from: Vec3 = [0, 0.3, 0.3]
    const to: Vec3 = [0, 1.3, 0.2]
    expect(flight(from, to, 1, 0)).toEqual(from)
    const arrival = flight(from, to, 1, 1)
    expect(arrival[1]).toBeCloseTo(1.3, 5)
    expect(arrival[2]).toBeCloseTo(0.2, 5)
  })

  it('perna esticada para baixo quase não dobra o joelho', () => {
    const legs = solveLeg([0.1, 0.9, 0], { pos: [0.1, 0.9 - thighLength - shinLength, 0], pitch: 0 })
    expect(legs.knee).toBeLessThan(0.15)
    expect(Math.abs(legs.thighX)).toBeLessThan(0.1)
    expect(legs.thighZ).toBeCloseTo(0, 5)
  })

  it('pé levantado à frente dobra o joelho e joga a coxa para frente', () => {
    const legs = solveLeg([0.1, 0.9, 0], { pos: [0.1, 0.4, 0.3], pitch: 0 })
    expect(legs.knee).toBeGreaterThan(0.3)
    expect(legs.thighX).toBeLessThan(-0.5)
    expect(legs.reached).toBe(true)
  })

  it('cabeça olha para baixo quando a bola está no chão', () => {
    expect(lookAt([0, 1.7, 0], [0, 0.11, 0.4]).pitch).toBeGreaterThan(0.5)
    expect(lookAt([0, 1.7, 0], [0, 2.5, 0.4]).pitch).toBeLessThan(0)
  })

  it('pose parada tem a bola embaixo do pé direito', () => {
    const pose = standingPose()
    expect(pose.feet.r.pos[1]).toBeGreaterThan(pose.ball[1])
  })
})

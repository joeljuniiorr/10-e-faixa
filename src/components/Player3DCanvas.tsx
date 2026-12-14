import { useEffect, useRef } from 'react'
import { createPlayerStage, type PlayerStage } from '../lib/player3d/stage'
import type { SkillId } from '../lib/player3d/motion'
import { sameLook, type AvatarLook } from '../utils/avatarLook'

type Player3DCanvasProps = {
  look: AvatarLook
  captain: boolean
  skill: SkillId | null
  paused: boolean
  onSkillChange: (skill: SkillId) => void
  onReady: () => void
  onUnavailable: () => void
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/** Canvas do boneco 3D. Carregado sob demanda (three.js fica em outro arquivo). */
export default function Player3DCanvas({
  look,
  captain,
  skill,
  paused,
  onSkillChange,
  onReady,
  onUnavailable,
}: Player3DCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<PlayerStage | null>(null)
  const visibleRef = useRef(true)
  const pausedRef = useRef(paused)
  const lookRef = useRef({ look, captain })
  const callbacksRef = useRef({ onSkillChange, onReady, onUnavailable })

  useEffect(() => {
    callbacksRef.current = { onSkillChange, onReady, onUnavailable }
  }, [onSkillChange, onReady, onUnavailable])

  useEffect(() => {
    const canvas = canvasRef.current

    if (!canvas) {
      return
    }

    let stage: PlayerStage

    try {
      stage = createPlayerStage(canvas, {
        look: lookRef.current.look,
        captain: lookRef.current.captain,
        reducedMotion: prefersReducedMotion(),
        onSkillChange: (next) => callbacksRef.current.onSkillChange(next),
        onLoad: (result) =>
          result === 'ready' ? callbacksRef.current.onReady() : callbacksRef.current.onUnavailable(),
        onContextLost: () => callbacksRef.current.onUnavailable(),
      })
    } catch (error) {
      console.error('3D indisponível neste aparelho:', error)
      callbacksRef.current.onUnavailable()
      return
    }

    stageRef.current = stage

    if (window.location.hostname === 'localhost') {
      // Só nos testes locais: permite congelar o boneco num instante.
      ;(window as unknown as { __playerStage?: PlayerStage }).__playerStage = stage
    }

    const sync = () =>
      stage.setActive(visibleRef.current && !pausedRef.current && !document.hidden)

    const observer = new IntersectionObserver(([entry]) => {
      visibleRef.current = entry.isIntersecting
      sync()
    })
    observer.observe(canvas)
    document.addEventListener('visibilitychange', sync)

    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', sync)
      stage.dispose()
      stageRef.current = null
    }
  }, [])

  useEffect(() => {
    if (sameLook(lookRef.current.look, look) && lookRef.current.captain === captain) {
      return
    }

    lookRef.current = { look, captain }
    stageRef.current?.setLook(look, captain)
  }, [look, captain])

  useEffect(() => {
    stageRef.current?.setSkill(skill)
  }, [skill])

  useEffect(() => {
    pausedRef.current = paused
    stageRef.current?.setActive(visibleRef.current && !paused && !document.hidden)
  }, [paused])

  return (
    <canvas
      ref={canvasRef}
      className="player-hero__canvas"
      role="img"
      aria-label="Boneco 3D do jogador fazendo embaixadinhas, dribles e comemorando"
    />
  )
}

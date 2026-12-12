import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, RotateCcw, Shuffle, Sparkles, SwitchCamera, Trophy, Volume2, VolumeX } from 'lucide-react'
import {
  RALLY_ATTEMPTS,
  SHOOT_ATTEMPTS,
  SHOOT_FLIGHT_MS,
  TARGET_Y,
  TIMING_ATTEMPTS,
  archeryLandingFromGesture,
  archeryWindOffset,
  evaluateReflexTap,
  evaluateSteerPass,
  evaluateTennisReturn,
  fieldHockeyBackboardBonus,
  footballKickYardage,
  generateSteerCourse,
  getSportGame,
  golfGreenSlope,
  highJumpBarHeight,
  hockeyCornerBonus,
  isBlockedByKeeper,
  keeperX,
  landingFromSwipe,
  normalizeGameLabel,
  shootPoints,
  spawnReflexPad,
  steerMove,
  streakBonus,
  swimStrokeAdvance,
  targetX,
  tennisCourtTarget,
  timingGrade,
  timingLoopPos,
  timingPoints,
  zoneAfterStreak,
  type Point,
  type ReflexPad,
  type SportGameConfig,
  type SteerHazard,
  type TennisTarget,
} from '../../lib/interactive-ar/games'
import { soundEngine } from '../../lib/interactive-ar/sound-effects'
import { Button } from '../ui/button'
import {
  drawArcheryScene,
  drawHighJumpScene,
  drawRallyScene,
  drawReflexScene,
  drawRhythmScene,
  drawRoundStrip,
  drawShootSportForeground,
  drawSteerScene,
  drawText,
  drawTimingSportAction,
  type ActionAnim,
  type PinnedArrow,
  type RoundRecord,
  type ShotFlight,
  type SwipeTrace,
} from './sport-scenes'
import { useCameraBackground } from './use-camera-background'

type Phase = 'ready' | 'playing' | 'over'

interface Fx { text: string; x: number; y: number; born: number; color: string }
interface Particle { x: number; y: number; vx: number; vy: number; color: string; size: number; born: number; life: number }
interface Ring { x: number; y: number; color: string; born: number }
interface TimingRound { center: number; zone: number; start: number; frozenUntil: number; frozenPos: number }

interface Runtime {
  phase: Phase
  score: number
  streak: number
  left: number
  startedAt: number
  lastFrameAt: number
  swipe: SwipeTrace | null
  shot: ShotFlight | null
  timing: TimingRound
  // Steer state
  playerX: number
  steerTargetX: number
  hazards: SteerHazard[]
  // Rally state
  rallyTarget: TennisTarget
  rallyPhase: number
  rallyReturnAnim: number
  rallyHitPoint: Point
  // Reflex state
  activePad: ReflexPad | null
  padTimer: number
  padSpawnWait: number
  padSeq: number
  koMeter: number
  // Rhythm state
  playerProgress: number
  rivalProgress: number
  lastHand: 'left' | 'right' | null
  flipUsed: boolean
  // Common feedback & FX
  overAt: number | null
  result: 'win' | 'lose' | null
  lastHudAt: number
  fx: Fx[]
  particles: Particle[]
  rings: Ring[]
  roundHistory: RoundRecord[]
  pinnedArrows: PinnedArrow[]
  lastAction: ActionAnim | null
}

interface Hud {
  phase: Phase
  score: number
  streak: number
  left: number
  secondsLeft: number
  message: string
  result: 'win' | 'lose' | null
  best: number
}

function createTimingRound(cfg: SportGameConfig, streak: number, now: number): TimingRound {
  const zone = zoneAfterStreak(cfg.zone ?? 0.22, streak)
  return { center: cfg.sweetCenter ?? 0.78, zone, start: now, frozenUntil: 0, frozenPos: 0 }
}

function createRuntime(cfg: SportGameConfig, sport: string, now = 0): Runtime {
  const initialLeft =
    cfg.mode === 'shoot' ? SHOOT_ATTEMPTS :
    cfg.mode === 'timing' ? TIMING_ATTEMPTS :
    cfg.mode === 'rally' ? RALLY_ATTEMPTS : 1
  return {
    phase: 'ready',
    score: 0,
    streak: 0,
    left: initialLeft,
    startedAt: now,
    lastFrameAt: now,
    swipe: null,
    shot: null,
    timing: createTimingRound(cfg, 0, now),
    playerX: 0.5,
    steerTargetX: 0.5,
    hazards: cfg.mode === 'steer' ? generateSteerCourse(sport) : [],
    rallyTarget: tennisCourtTarget(0),
    rallyPhase: 0,
    rallyReturnAnim: 0,
    rallyHitPoint: { x: 0.5, y: 0.72 },
    activePad: cfg.mode === 'reflex' ? spawnReflexPad(sport, 0) : null,
    padTimer: cfg.mode === 'reflex' ? 1.45 : 0,
    padSpawnWait: 0,
    padSeq: 1,
    koMeter: 0,
    playerProgress: 0,
    rivalProgress: 0,
    lastHand: null,
    flipUsed: false,
    overAt: null,
    result: null,
    lastHudAt: 0,
    fx: [],
    particles: [],
    rings: [],
    roundHistory: [],
    pinnedArrows: [],
    lastAction: null,
  }
}

const bestKey = (label: string) => `sportsnap.ar-best.${label}`

function readBest(label: string): number {
  try {
    const value = Number(globalThis.localStorage?.getItem(bestKey(label)))
    return Number.isFinite(value) && value > 0 ? value : 0
  } catch {
    return 0
  }
}

function writeBest(label: string, value: number): void {
  try {
    globalThis.localStorage?.setItem(bestKey(label), String(value))
  } catch {
    // Ignore storage block errors
  }
}

function GameView({ cfg, name, onTryAnotherSport }: { cfg: SportGameConfig; name: string; onTryAnotherSport?: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rtRef = useRef<Runtime>(createRuntime(cfg, name))
  const soundRef = useRef(true)
  const camera = useCameraBackground(videoRef)
  const [soundOn, setSoundOn] = useState(true)
  const [hud, setHud] = useState<Hud>(() => ({
    phase: 'ready',
    score: 0,
    streak: 0,
    left: cfg.mode === 'shoot' ? SHOOT_ATTEMPTS : cfg.mode === 'timing' ? TIMING_ATTEMPTS : cfg.mode === 'rally' ? RALLY_ATTEMPTS : 1,
    secondsLeft: cfg.seconds ?? 0,
    message: cfg.hint,
    result: null,
    best: readBest(name),
  }))

  const emit = useCallback((patch: Partial<Hud>) => setHud((previous) => ({ ...previous, ...patch })), [])

  const finish = useCallback((result: 'win' | 'lose' | null, finalScore: number) => {
    const rt = rtRef.current
    rt.phase = 'over'
    rt.result = result
    rt.score = finalScore
    rt.overAt = null
    const previousBest = readBest(name)
    const best = Math.max(previousBest, finalScore)
    if (best > previousBest) writeBest(name, best)
    if (soundRef.current && result === 'win') soundEngine.playCheer()
    emit({ phase: 'over', score: finalScore, result, best, left: 0 })
  }, [emit, name])

  const start = useCallback(() => {
    const now = performance.now()
    const rt = createRuntime(cfg, name, now)
    rt.phase = 'playing'
    rtRef.current = rt
    emit({
      phase: 'playing',
      score: 0,
      streak: 0,
      left: rt.left,
      secondsLeft: cfg.seconds ?? 0,
      message: cfg.hint,
      result: null,
    })
  }, [cfg, emit, name])

  function toggleSound() {
    soundRef.current = !soundRef.current
    setSoundOn(soundRef.current)
  }

  useEffect(() => {
    if (import.meta.env.DEV) {
      if (typeof window !== 'undefined' && window.location.search.includes('e2e=1')) {
        ;(window as unknown as { __SPORTSNAP_AR__?: () => unknown }).__SPORTSNAP_AR__ = () => {
          const rt = rtRef.current
          const now = performance.now()
          const nextHazard = rt.hazards.find((h) => !h.passed && h.z < 0.86)
          return {
            label: name,
            mode: cfg.mode,
            phase: rt.phase,
            score: rt.score,
            streak: rt.streak,
            left: rt.left,
            result: rt.result,
            winScore: cfg.winScore ?? 10,
            best: readBest(name),
            ...(cfg.mode === 'timing'
              ? {
                  markerPos: rt.timing.frozenUntil > now
                    ? rt.timing.frozenPos
                    : timingLoopPos((now - rt.timing.start) / 1000, cfg.sweepSpeed ?? 0.56),
                  zoneCenter: rt.timing.center,
                  zoneWidth: rt.timing.zone,
                }
              : {}),
            ...(cfg.mode === 'shoot'
              ? (() => {
                  const arrivalSec = (now + SHOOT_FLIGHT_MS) / 1000
                  const txArr = targetX(arrivalSec, cfg.targetSpeed ?? 0)
                  const rad = cfg.targetRadius ?? 0.17
                  const kxArr = cfg.hasKeeper ? keeperX(arrivalSec, txArr, rad) : -1
                  const openAimX = cfg.hasKeeper ? (kxArr >= txArr ? txArr - rad * 0.55 : txArr + rad * 0.55) : txArr
                  return { targetX: txArr, targetY: TARGET_Y, openAimX }
                })()
              : {}),
            ...(cfg.mode === 'steer'
              ? {
                  playerX: rt.playerX,
                  nextHazard: nextHazard ? { x: nextHazard.x, z: nextHazard.z, kind: nextHazard.kind, safeX: nextHazard.safeX } : null,
                }
              : {}),
            ...(cfg.mode === 'rally'
              ? { rallyTarget: rt.rallyTarget, rallyPhase: rt.rallyPhase, returning: rt.rallyReturnAnim > 0 }
              : {}),
            ...(cfg.mode === 'reflex'
              ? { activePad: rt.activePad, koMeter: rt.koMeter }
              : {}),
            ...(cfg.mode === 'rhythm'
              ? {
                  playerProgress: rt.playerProgress,
                  rivalProgress: rt.rivalProgress,
                  nextHand: rt.lastHand === 'left' ? 'right' : 'left',
                  inFlipWindow: !rt.flipUsed && rt.playerProgress >= 0.42 && rt.playerProgress <= 0.62,
                }
              : {}),
          }
        }
        return () => {
          delete (window as unknown as Record<string, unknown>).__SPORTSNAP_AR__
        }
      }
    }
  }, [cfg, name])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const hasKeeper = Boolean(cfg.hasKeeper)
    let width = 0
    let height = 0
    let raf = 0

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)

    const play = (kind: 'hit' | 'miss' | 'tap') => {
      if (!soundRef.current) return
      if (kind === 'hit') { soundEngine.playSwish(); soundEngine.playCheer() }
      else if (kind === 'miss') soundEngine.playBounce()
    }

    const addFx = (text: string, x: number, y: number, color: string, now: number) => {
      rtRef.current.fx.push({ text, x, y, born: now, color })
    }

    const spawnBurst = (x: number, y: number, color: string, now: number, count = 18) => {
      if (reduced) return
      const palette = [color, '#fde047', '#34d399', '#38bdf8', '#ffffff']
      rtRef.current.rings.push({ x, y, color, born: now })
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4
        const spd = 70 + Math.random() * 140
        rtRef.current.particles.push({
          x, y,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd - 40,
          color: palette[i % palette.length],
          size: 3 + Math.random() * 4,
          born: now,
          life: 650 + Math.random() * 350,
        })
      }
    }

    const scheduleEnd = (now: number) => { rtRef.current.overAt = now + 850 }

    function triggerTiming(now: number) {
      const rt = rtRef.current
      if (rt.overAt || now < rt.timing.frozenUntil || rt.left <= 0) return
      const pos = timingLoopPos((now - rt.timing.start) / 1000, cfg.sweepSpeed ?? 0.56)
      const grade = timingGrade(pos, rt.timing.center, rt.timing.zone)
      const base = timingPoints(grade)
      const prevStreak = rt.streak
      rt.streak = base > 0 ? rt.streak + 1 : 0
      const points = base > 0 ? base + streakBonus(rt.streak) : 0
      rt.score += points
      rt.left -= 1
      rt.timing.frozenUntil = now + 720
      rt.timing.frozenPos = pos
      rt.roundHistory.push({ points, hit: base > 0, grade })
      rt.lastAction = { grade, at: now, points, pos, barHeight: highJumpBarHeight(prevStreak) }
      const color = grade === 'miss' ? '#fca5a5' : grade === 'perfect' ? '#fde047' : '#86efac'
      const fxText = name === 'high jump'
        ? (grade === 'miss' ? 'RƠI XÀ! ✕' : `QUA XÀ ${highJumpBarHeight(rt.streak - 1).toFixed(2)}m! +${points}`)
        : name === 'baseball'
          ? (grade === 'perfect' ? `HOME RUN! +${points}` : grade === 'good' ? `BASE HIT +${points}` : 'STRIKE!')
          : (grade === 'perfect' ? `HOÀN HẢO +${points}` : grade === 'good' ? `TỐT +${points}` : 'TRƯỢT')
      addFx(fxText, width / 2, height * 0.45, color, now)
      if (grade !== 'miss') spawnBurst(width * 0.5, height * 0.5, color, now, grade === 'perfect' ? 24 : 12)
      play(grade === 'miss' ? 'miss' : 'hit')
      soundEngine.triggerHaptic(grade === 'miss' ? 'medium' : 'success')
      emit({
        score: rt.score,
        streak: rt.streak,
        left: rt.left,
        message: grade === 'miss' ? 'Lệch nhịp một chút! Canh lại nhé.' : grade === 'perfect' ? 'Chuẩn hoàn hảo! 🎉' : 'Tốt lắm!',
      })
      if (rt.left <= 0) scheduleEnd(now)
    }

    function triggerRallyTap(normX: number, normY: number, now: number) {
      const rt = rtRef.current
      if (rt.overAt || rt.rallyReturnAnim > 0 || rt.left <= 0) return
      const res = evaluateTennisReturn(normX, normY, rt.rallyTarget.x, rt.rallyTarget.y, rt.rallyPhase)
      rt.left -= 1
      rt.streak = res.points > 0 ? rt.streak + 1 : 0
      const earned = res.points > 0 ? res.points + streakBonus(rt.streak) : 0
      rt.score += earned
      rt.roundHistory.push({ points: earned, hit: earned > 0 })
      const fxColor = res.grade === 'winner' ? '#fde047' : res.grade === 'rally' ? '#86efac' : '#fca5a5'
      addFx(earned > 0 ? `${res.feedback}` : 'TRƯỢT!', normX * width, normY * height, fxColor, now)
      if (earned > 0) {
        rt.rallyReturnAnim = 0.01
        rt.rallyHitPoint = { x: normX, y: normY }
        spawnBurst(rt.rallyTarget.x * width, rt.rallyTarget.y * height, fxColor, now, res.grade === 'winner' ? 22 : 12)
      } else {
        rt.rallyPhase = 0
        rt.rallyTarget = tennisCourtTarget(RALLY_ATTEMPTS - rt.left)
      }
      play(earned > 0 ? 'hit' : 'miss')
      soundEngine.triggerHaptic(earned > 0 ? 'success' : 'medium')
      emit({
        score: rt.score,
        streak: rt.streak,
        left: rt.left,
        message: earned > 0 ? `${res.feedback}${rt.streak > 1 ? ` · Chuỗi ${rt.streak}🔥` : ''}` : 'Chờ bóng nảy tới vòng xanh rồi chạm nhé!',
      })
      if (rt.left <= 0) scheduleEnd(now)
    }

    function triggerReflexTap(normX: number, normY: number, now: number) {
      const rt = rtRef.current
      if (!rt.activePad || rt.overAt) return
      const res = evaluateReflexTap(rt.activePad, normX, normY)
      const px = rt.activePad.x * width
      const py = rt.activePad.y * height
      if (res.hit) {
        rt.streak += 1
        rt.score += res.points
        rt.koMeter = Math.min(100, rt.koMeter + res.meterGain)
        spawnBurst(px, py, res.points >= 4 ? '#facc15' : '#34d399', now, 18)
        addFx(res.feedback, px, py - 12, '#fde047', now)
        play('hit')
        soundEngine.triggerHaptic('success')
        rt.activePad = null
        rt.padSpawnWait = 0.16
        if (rt.koMeter >= 100) {
          rt.score += 5
          addFx(name === 'boxing' ? '🥊 K.O.!! +5' : '🏆 STEP-OUT! +5', width * 0.5, height * 0.34, '#fde047', now)
          finish('win', rt.score)
          return
        }
        emit({ score: rt.score, streak: rt.streak, message: `${res.feedback}` })
      } else if (res.blocked) {
        rt.streak = 0
        addFx(res.feedback, px, py - 12, '#cbd5e1', now)
        play('miss')
        emit({ streak: 0, message: 'Đối thủ đang che chắn — đợi sơ hở!' })
      } else {
        rt.streak = 0
        addFx(res.feedback, normX * width, normY * height, '#fca5a5', now)
        play('miss')
      }
    }

    function triggerSwimStroke(side: 'left' | 'right', isFlipAction: boolean, now: number) {
      const rt = rtRef.current
      if (rt.overAt) return
      const flipReady = !rt.flipUsed && rt.playerProgress >= 0.42 && rt.playerProgress <= 0.62
      const res = swimStrokeAdvance(rt.lastHand, side, rt.playerProgress, flipReady, isFlipAction)
      rt.lastHand = side
      if (res.flipTurnBonus) rt.flipUsed = true
      rt.playerProgress = Math.min(1, rt.playerProgress + res.gain)
      rt.streak = res.alternated ? rt.streak + 1 : 0
      rt.score += res.points
      const px = width * (0.1 + rt.playerProgress * 0.78)
      spawnBurst(px, height * 0.33, res.flipTurnBonus ? '#fde047' : '#38bdf8', now, res.flipTurnBonus ? 20 : 8)
      addFx(res.feedback, width * (side === 'left' ? 0.28 : 0.72), height * 0.62, res.alternated ? '#fde047' : '#fca5a5', now)
      soundEngine.triggerHaptic(res.flipTurnBonus ? 'success' : 'light')

      if (rt.playerProgress >= 1) {
        const secLeft = Math.max(0, (cfg.seconds ?? 15.5) - (now - rt.startedAt) / 1000)
        const bonus = Math.round(secLeft)
        rt.score += bonus
        emit({ score: rt.score, streak: rt.streak, secondsLeft: secLeft, message: '🏁 VỀ ĐÍCH TRƯỚC!' })
        finish('win', rt.score)
        return
      }
      emit({ score: rt.score, streak: rt.streak, message: res.feedback })
    }

    const onDown = (event: PointerEvent) => {
      const rt = rtRef.current
      const now = performance.now()
      if (rt.phase !== 'playing') return
      try { canvas.setPointerCapture?.(event.pointerId) } catch { /* ignore capture error */ }
      const rect = canvas.getBoundingClientRect()
      const normX = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(rect.width, 1)))
      const normY = Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(rect.height, 1)))

      if (cfg.mode === 'shoot') {
        if (!rt.shot && rt.left > 0 && !rt.overAt) {
          rt.swipe = { x: event.clientX, y: event.clientY, t: now, curX: event.clientX, curY: event.clientY }
        }
      } else if (cfg.mode === 'timing') {
        triggerTiming(now)
      } else if (cfg.mode === 'steer') {
        rt.steerTargetX = Math.max(0.14, Math.min(0.86, normX))
      } else if (cfg.mode === 'rally') {
        triggerRallyTap(normX, normY, now)
      } else if (cfg.mode === 'reflex') {
        triggerReflexTap(normX, normY, now)
      } else if (cfg.mode === 'rhythm') {
        const inFlipBox = !rt.flipUsed && rt.playerProgress >= 0.42 && rt.playerProgress <= 0.62 && normY >= 0.52 && normY <= 0.68
        triggerSwimStroke(normX < 0.5 ? 'left' : 'right', inFlipBox, now)
      }
    }

    const onMove = (event: PointerEvent) => {
      const rt = rtRef.current
      if (rt.phase !== 'playing') return
      if (cfg.mode === 'shoot' && rt.swipe) {
        rt.swipe.curX = event.clientX
        rt.swipe.curY = event.clientY
      } else if (cfg.mode === 'steer') {
        const rect = canvas.getBoundingClientRect()
        if (event.buttons > 0 || event.pointerType === 'touch') {
          rt.steerTargetX = Math.max(0.14, Math.min(0.86, (event.clientX - rect.left) / Math.max(rect.width, 1)))
        }
      }
    }

    const onUp = (event: PointerEvent) => {
      const rt = rtRef.current
      const swipe = rt.swipe
      rt.swipe = null
      if (cfg.mode !== 'shoot' || !swipe || rt.phase !== 'playing' || rt.shot) return
      const now = performance.now()
      const dx = event.clientX - swipe.x
      const dy = event.clientY - swipe.y
      const dt = now - swipe.t
      const rawLanding = name === 'archery'
        ? archeryLandingFromGesture(dx, dy, dt)
        : landingFromSwipe(dx, dy, dt)
      if (!rawLanding) {
        emit({
          message: name === 'archery'
            ? 'Kéo dây cung xuống sâu hơn (hoặc vuốt lên) để bắn tên!'
            : 'Vuốt thẳng lên trên để dứt điểm!',
        })
        return
      }
      const roundIdx = SHOOT_ATTEMPTS - rt.left
      const wind = name === 'archery' ? archeryWindOffset(roundIdx) : name === 'american football' ? footballKickYardage(roundIdx).wind : 0
      const slope = name === 'golf' ? golfGreenSlope(roundIdx) : 0
      const resolvedX = Math.max(0.05, Math.min(0.95, rawLanding.x + wind))
      rt.shot = { landing: { x: resolvedX, y: rawLanding.y }, start: now, slope, wind }
      soundEngine.triggerHaptic('light')
      if (soundRef.current) soundEngine.playBounce()
      emit({ message: '' })
    }

    const onCancel = () => { rtRef.current.swipe = null }

    const onKey = (event: KeyboardEvent) => {
      const rt = rtRef.current
      if (rt.phase !== 'playing') return
      const now = performance.now()
      if (cfg.mode === 'timing' && (event.key === ' ' || event.key === 'Enter')) {
        event.preventDefault()
        triggerTiming(now)
      } else if (cfg.mode === 'steer') {
        if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') {
          event.preventDefault()
          rt.steerTargetX = Math.max(0.14, rt.steerTargetX - 0.22)
        } else if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') {
          event.preventDefault()
          rt.steerTargetX = Math.min(0.86, rt.steerTargetX + 0.22)
        }
      } else if (cfg.mode === 'rally' && (event.key === ' ' || event.key === 'Enter')) {
        event.preventDefault()
        triggerRallyTap(rt.rallyTarget.x, rt.rallyTarget.y, now)
      } else if (cfg.mode === 'reflex' && (event.key === ' ' || event.key === 'Enter') && rt.activePad) {
        event.preventDefault()
        triggerReflexTap(rt.activePad.x, rt.activePad.y, now)
      } else if (cfg.mode === 'rhythm') {
        if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') {
          event.preventDefault()
          triggerSwimStroke('left', false, now)
        } else if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') {
          event.preventDefault()
          triggerSwimStroke('right', false, now)
        } else if (event.key === ' ') {
          event.preventDefault()
          const next = rt.lastHand === 'left' ? 'right' : 'left'
          const flipReady = !rt.flipUsed && rt.playerProgress >= 0.42 && rt.playerProgress <= 0.62
          triggerSwimStroke(next, flipReady, now)
        }
      }
    }

    canvas.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKey)

    const update = (now: number) => {
      const rt = rtRef.current
      if (rt.phase !== 'playing') return
      const dt = Math.min(0.05, Math.max(0.001, (now - rt.lastFrameAt) / 1000))
      rt.lastFrameAt = now
      const aspect = width / Math.max(height, 1)

      if (rt.overAt && now >= rt.overAt) {
        const winScore = cfg.winScore ?? 10
        finish(rt.score >= winScore ? 'win' : 'lose', rt.score)
        return
      }

      if (cfg.mode === 'shoot' && rt.shot) {
        const u = (now - rt.shot.start) / SHOOT_FLIGHT_MS
        if (u >= 1) {
          const roundIdx = SHOOT_ATTEMPTS - rt.left
          const tx = targetX(now / 1000, cfg.targetSpeed ?? 0)
          const radius = cfg.targetRadius ?? 0.18
          const kx = hasKeeper ? keeperX(now / 1000, tx, radius) : -1
          const finalLanding: Point = name === 'golf'
            ? { x: Math.max(0.05, Math.min(0.95, rt.shot.landing.x + (rt.shot.slope ?? 0) * 0.45)), y: rt.shot.landing.y }
            : rt.shot.landing
          const blocked = hasKeeper && isBlockedByKeeper(finalLanding, kx, TARGET_Y, radius)
          let base = blocked ? 0 : shootPoints(finalLanding, { x: tx, y: TARGET_Y }, radius, aspect, cfg.rings ?? false)
          let specialLabel = ''
          if (!blocked && base > 0) {
            if (name === 'hockey' && hockeyCornerBonus(finalLanding, { x: tx, y: TARGET_Y }, radius, aspect)) {
              base = 4
              specialLabel = 'TOP-SHELF!'
            } else if (name === 'field hockey' && fieldHockeyBackboardBonus(finalLanding, { x: tx, y: TARGET_Y }, radius, aspect)) {
              base = 3
              specialLabel = 'DRAG-FLICK!'
            } else if (name === 'golf' && Math.hypot(finalLanding.x - tx, finalLanding.y - TARGET_Y) <= radius * 0.38) {
              base = 4
              specialLabel = 'EAGLE ⛳!'
            } else if (name === 'american football' && footballKickYardage(roundIdx).yards >= 44) {
              base = 3
              specialLabel = `${footballKickYardage(roundIdx).yards} YD!`
            } else if (name === 'volleyball' && Math.hypot(finalLanding.x - tx, finalLanding.y - TARGET_Y) <= radius * 0.45) {
              base = 3
              specialLabel = 'ĐẬP CẮM!'
            }
          }
          rt.streak = base > 0 ? rt.streak + 1 : 0
          const points = base > 0 ? base + streakBonus(rt.streak) : 0
          rt.score += points
          rt.left -= 1
          rt.roundHistory.push({ points, hit: points > 0 })
          if (name === 'archery' && points > 0) {
            rt.pinnedArrows.push({
              dxNorm: Math.max(-0.92, Math.min(0.92, (finalLanding.x - tx) / radius)),
              dyNorm: Math.max(-0.92, Math.min(0.92, (finalLanding.y - TARGET_Y) / (radius * aspect))),
              points: base,
            })
          }
          const lx = finalLanding.x * width
          const ly = finalLanding.y * height
          const hitText = blocked
            ? (name === 'volleyball' ? '🙌 BỊ CHẮN!' : name === 'polo' ? '🐎 KỴ SĨ CẢN!' : '🏒 THỦ MÔN CẢN!')
            : points > 0
              ? (specialLabel ? `${specialLabel} +${points}` : name === 'archery' && base === 10 ? `HỒNG TÂM +${points}` : `+${points}`)
              : 'TRƯỢT'
          addFx(hitText, lx, ly, points > 0 ? '#fde047' : '#fca5a5', now)
          if (points > 0) spawnBurst(lx, ly, '#fde047', now, 20)
          play(points > 0 ? 'hit' : 'miss')
          soundEngine.triggerHaptic(points > 0 ? 'success' : 'medium')
          emit({
            score: rt.score,
            streak: rt.streak,
            left: rt.left,
            message: blocked ? 'Cản phá rồi! Nhắm sang góc trống nhé.' : points > 0 ? (specialLabel || `Chuỗi ${rt.streak}🔥`) : 'Trượt rồi! Thử lại nào.',
          })
          rt.shot = null
          if (rt.left <= 0) scheduleEnd(now)
        }
      } else if (cfg.mode === 'timing') {
        if (!rt.overAt && rt.timing.frozenUntil > 0 && now >= rt.timing.frozenUntil && rt.left > 0) {
          rt.timing = createTimingRound(cfg, rt.streak, now)
        }
      } else if (cfg.mode === 'steer') {
        rt.playerX = steerMove(rt.playerX, rt.steerTargetX, dt)
        const speed = name === 'formula 1 racing' ? 0.44 : 0.41
        for (const h of rt.hazards) {
          h.z += speed * dt
          if (!h.passed && h.z >= 0.84) {
            h.passed = true
            const res = evaluateSteerPass(name, rt.playerX, h)
            if (res.points > 0) {
              rt.streak += 1
              rt.score += res.points
              spawnBurst(rt.playerX * width, height * 0.78, '#fde047', now, 10)
              addFx(res.feedback, rt.playerX * width, height * 0.72, '#fde047', now)
              soundEngine.triggerHaptic('light')
            } else if (res.grade === 'hit') {
              rt.streak = 0
              rt.score = Math.max(0, rt.score - 2)
              addFx(res.feedback, rt.playerX * width, height * 0.72, '#fca5a5', now)
              play('miss')
            }
          }
        }
        const elapsed = (now - rt.startedAt) / 1000
        const leftSec = Math.max(0, (cfg.seconds ?? 15) - elapsed)
        if (leftSec <= 0) {
          finish(rt.score >= (cfg.winScore ?? 16) ? 'win' : 'lose', rt.score)
          return
        }
        if (now - rt.lastHudAt > 180) {
          rt.lastHudAt = now
          emit({ score: rt.score, streak: rt.streak, secondsLeft: leftSec })
        }
      } else if (cfg.mode === 'rally' && !rt.overAt) {
        if (rt.rallyReturnAnim > 0) {
          rt.rallyReturnAnim += dt * 2.2
          if (rt.rallyReturnAnim >= 1) {
            rt.rallyReturnAnim = 0
            rt.rallyPhase = 0
            rt.rallyTarget = tennisCourtTarget(RALLY_ATTEMPTS - rt.left)
          }
        } else {
          rt.rallyPhase += dt * 0.68
          if (rt.rallyPhase >= 1.0) {
            rt.left -= 1
            rt.streak = 0
            rt.roundHistory.push({ points: 0, hit: false })
            addFx('LỠ BÓNG!', rt.rallyTarget.x * width, rt.rallyTarget.y * height, '#fca5a5', now)
            play('miss')
            rt.rallyPhase = 0
            rt.rallyTarget = tennisCourtTarget(RALLY_ATTEMPTS - rt.left)
            emit({ score: rt.score, streak: 0, left: rt.left, message: 'Chạm ngay vòng tròn khi bóng tới nhé!' })
            if (rt.left <= 0) scheduleEnd(now)
          }
        }
      } else if (cfg.mode === 'reflex') {
        const elapsed = (now - rt.startedAt) / 1000
        const leftSec = Math.max(0, (cfg.seconds ?? 15) - elapsed)
        if (rt.activePad) {
          rt.padTimer -= dt
          if (rt.padTimer <= 0) {
            rt.activePad = null
            rt.padSpawnWait = 0.18
          }
        } else {
          rt.padSpawnWait -= dt
          if (rt.padSpawnWait <= 0) {
            const pad = spawnReflexPad(name, rt.padSeq++)
            rt.activePad = pad
            rt.padTimer = pad.ttlSec
          }
        }
        if (leftSec <= 0) {
          finish(rt.score >= (cfg.winScore ?? 16) ? 'win' : 'lose', rt.score)
          return
        }
        if (now - rt.lastHudAt > 180) {
          rt.lastHudAt = now
          emit({ score: rt.score, streak: rt.streak, secondsLeft: leftSec })
        }
      } else if (cfg.mode === 'rhythm') {
        const totalSec = cfg.seconds ?? 15.5
        const elapsed = (now - rt.startedAt) / 1000
        const leftSec = Math.max(0, totalSec - elapsed)
        rt.rivalProgress = Math.min(1, elapsed * 0.062)
        if (leftSec <= 0 || rt.rivalProgress >= 1) {
          const won = rt.playerProgress >= rt.rivalProgress && rt.score >= 8
          finish(won ? 'win' : 'lose', rt.score)
          return
        }
        if (now - rt.lastHudAt > 180) {
          rt.lastHudAt = now
          emit({ score: rt.score, streak: rt.streak, secondsLeft: leftSec })
        }
      }
    }

    const draw = (now: number) => {
      const rt = rtRef.current
      ctx.clearRect(0, 0, width, height)

      if (cfg.mode === 'shoot') {
        drawRoundStrip(ctx, width, SHOOT_ATTEMPTS, rt.roundHistory)
        const roundIdx = Math.max(0, SHOOT_ATTEMPTS - rt.left)
        const txNorm = targetX(now / 1000, cfg.targetSpeed ?? 0)
        if (name === 'archery') {
          drawArcheryScene(ctx, cfg, width, height, now, rt.swipe, rt.shot, rt.pinnedArrows, txNorm, rt.phase === 'playing', rt.left, roundIdx)
        } else {
          drawShootSportForeground(ctx, name, cfg, width, height, now, rt.swipe, rt.shot, txNorm, hasKeeper, rt.phase === 'playing', rt.left, reduced, roundIdx)
        }
      } else if (cfg.mode === 'timing') {
        drawRoundStrip(ctx, width, TIMING_ATTEMPTS, rt.roundHistory)
        const frozen = rt.timing.frozenUntil > 0 && now < rt.timing.frozenUntil
        const pos = frozen ? rt.timing.frozenPos : timingLoopPos((now - rt.timing.start) / 1000, cfg.sweepSpeed ?? 0.56)
        if (name === 'high jump') {
          drawHighJumpScene(ctx, width, height, now, rt.streak, pos, rt.timing.center, rt.timing.zone, rt.lastAction, rt.phase === 'playing')
        } else {
          drawTimingSportAction(ctx, name, width, height, now, rt.streak, pos, rt.timing.center, rt.timing.zone, rt.lastAction, rt.phase === 'playing')
        }
      } else if (cfg.mode === 'steer') {
        drawSteerScene(ctx, name, width, height, now, rt.playerX, rt.hazards, rt.phase === 'playing')
      } else if (cfg.mode === 'rally') {
        drawRoundStrip(ctx, width, RALLY_ATTEMPTS, rt.roundHistory)
        drawRallyScene(ctx, width, height, now, rt.rallyTarget, rt.rallyPhase, rt.rallyReturnAnim, rt.rallyHitPoint.x, rt.rallyHitPoint.y, rt.phase === 'playing')
      } else if (cfg.mode === 'reflex') {
        drawReflexScene(ctx, name, width, height, now, rt.activePad, rt.padTimer, rt.koMeter, rt.phase === 'playing')
      } else if (cfg.mode === 'rhythm') {
        const inFlipWindow = !rt.flipUsed && rt.playerProgress >= 0.42 && rt.playerProgress <= 0.62
        drawRhythmScene(ctx, width, height, now, rt.playerProgress, rt.rivalProgress, rt.lastHand === 'left' ? 'right' : 'left', inFlipWindow, rt.phase === 'playing')
      }

      rt.rings = rt.rings.filter((ring) => now - ring.born < 500)
      for (const ring of rt.rings) {
        const age = (now - ring.born) / 500
        ctx.save()
        ctx.beginPath()
        ctx.arc(ring.x, ring.y, 12 + age * 54, 0, Math.PI * 2)
        ctx.strokeStyle = ring.color
        ctx.globalAlpha = 1 - age
        ctx.lineWidth = 3 * (1 - age)
        ctx.stroke()
        ctx.restore()
      }

      rt.particles = rt.particles.filter((pt) => now - pt.born < pt.life)
      for (const pt of rt.particles) {
        const t = (now - pt.born) / 1000
        const alpha = 1 - (now - pt.born) / pt.life
        ctx.save()
        ctx.globalAlpha = Math.max(0, alpha)
        ctx.fillStyle = pt.color
        ctx.fillRect(pt.x + pt.vx * t, pt.y + pt.vy * t + 160 * t * t, pt.size, pt.size)
        ctx.restore()
      }

      rt.fx = rt.fx.filter((fx) => now - fx.born < 900)
      for (const fx of rt.fx) {
        const age = (now - fx.born) / 900
        ctx.save()
        ctx.globalAlpha = 1 - age
        drawText(ctx, fx.text, fx.x, fx.y - age * 40, 20, fx.color)
        ctx.restore()
      }
    }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      update(now)
      draw(now)
    }
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      canvas.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('keydown', onKey)
    }
  }, [cfg, emit, finish, name])

  const timedMode = cfg.mode === 'steer' || cfg.mode === 'reflex' || cfg.mode === 'rhythm'
  const counterText = timedMode
    ? `⏱ ${hud.secondsLeft.toFixed(1).replace('.', ',')}s`
    : name === 'high jump'
      ? `Lượt còn: ${hud.left} · Xà: ${highJumpBarHeight(hud.streak).toFixed(2).replace('.', ',')} m`
      : `Lượt còn: ${hud.left}`

  return (
    <div
      data-game-stage="true"
      className="relative flex h-[min(68svh,34rem)] min-h-[420px] w-full flex-col overflow-hidden rounded-2xl border border-border bg-gradient-to-b from-[#1e3a34] via-[#132926] to-[#0f172a] text-white select-none"
    >
      <video ref={videoRef} playsInline muted autoPlay
        className={`absolute inset-0 size-full object-cover transition-opacity duration-200 ${camera.active ? 'opacity-100' : 'pointer-events-none opacity-0'} ${camera.facingMode === 'user' ? '-scale-x-100' : ''}`} />
      {camera.active && <div className="absolute inset-0 bg-black/25" aria-hidden="true" />}
      <canvas ref={canvasRef} className="absolute inset-0 size-full touch-none" aria-label={`Trò chơi AR: ${cfg.title}`} role="img" />

      <div className="relative z-30 flex flex-wrap items-start justify-between gap-2 bg-gradient-to-b from-slate-950/80 via-slate-950/40 to-transparent p-3">
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <div className="flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-slate-950/85 px-3 py-1 font-bold text-emerald-300 shadow-sm backdrop-blur-sm">
            <Trophy size={16} aria-hidden="true" /><span className="text-sm">Điểm:</span><span className="text-lg tabular-nums">{hud.score}</span>
          </div>
          {hud.best > 0 && (
            <div className="rounded-lg border border-white/20 bg-slate-950/80 px-2.5 py-1 text-xs text-white/90 tabular-nums shadow-sm backdrop-blur-sm">
              Kỷ lục máy này: {hud.best}
            </div>
          )}
          {hud.streak > 1 && (
            <div className="flex items-center gap-1 rounded-lg border border-amber-400/50 bg-slate-950/85 px-2.5 py-1 text-xs font-semibold text-amber-300 shadow-sm backdrop-blur-sm">
              <Sparkles size={14} aria-hidden="true" /><span>Chuỗi: {hud.streak}🔥</span>
            </div>
          )}
        </div>
        <div data-game-hud="true" className="flex max-w-full items-start gap-1 sm:gap-2">
          <Button variant="ghost" data-hud-round="true" className="h-auto min-h-11 min-w-11 flex-col gap-0.5 rounded-full border border-white/25 bg-slate-950/80 px-1.5 py-1.5 sm:px-2.5 text-white shadow-sm backdrop-blur-sm hover:bg-slate-900" onClick={toggleSound}
            aria-label={soundOn ? 'Tắt âm thanh' : 'Bật âm thanh'}>
            {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
            <span className="text-[10px] leading-none font-medium">Âm thanh</span>
          </Button>
          <Button variant="ghost" data-hud-round="true" onClick={camera.toggle} aria-label={camera.active ? 'Tắt camera thực tế' : 'Bật camera thực tế'}
            className={`h-auto min-h-11 min-w-11 flex-col gap-0.5 rounded-full border px-1.5 py-1.5 sm:px-2.5 shadow-sm backdrop-blur-sm ${camera.active ? 'border-emerald-300/60 bg-emerald-600 text-white hover:bg-emerald-500' : 'border-white/25 bg-slate-950/80 text-white hover:bg-slate-900'}`}>
            <Camera size={15} />
            <span className="text-[10px] leading-none font-medium">Camera</span>
          </Button>
          <Button variant="ghost" data-hud-round="true" disabled={!camera.active} onClick={camera.flip} aria-label="Đổi camera trước/sau"
            className="h-auto min-h-11 min-w-11 flex-col gap-0.5 rounded-full border border-white/25 bg-slate-950/80 px-1.5 py-1.5 sm:px-2.5 text-white shadow-sm backdrop-blur-sm hover:bg-slate-900 disabled:opacity-50">
            <SwitchCamera size={15} />
            <span className="text-[10px] leading-none font-medium">Đổi cam</span>
          </Button>
          <Button variant="ghost" data-hud-round="true" className="h-auto min-h-11 min-w-11 flex-col gap-0.5 rounded-full border border-white/25 bg-slate-950/80 px-1.5 py-1.5 sm:px-2.5 text-white shadow-sm backdrop-blur-sm hover:bg-slate-900" onClick={start} aria-label="Chơi lại">
            <RotateCcw size={15} />
            <span className="text-[10px] leading-none font-medium">Chơi lại</span>
          </Button>
        </div>
      </div>

      {hud.phase === 'playing' && (
        <div className="pointer-events-none absolute inset-x-0 top-18 z-10 flex flex-wrap items-center justify-center gap-1.5 px-3">
          <div className="rounded-full border border-white/20 bg-black/65 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums">{counterText}</div>
          {hud.message && <div role="status" className="rounded-full border border-white/20 bg-black/80 px-3 py-0.5 text-center text-[11px] font-medium text-amber-300 shadow-lg">{hud.message}</div>}
        </div>
      )}

      {camera.error && <p role="alert" className="absolute inset-x-2 bottom-2 z-30 rounded-xl bg-black/85 p-2 text-center text-xs text-white">{camera.error}</p>}
      {hud.phase !== 'playing' && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/60 p-6 text-center">
          <div className="text-6xl" aria-hidden="true">{hud.phase === 'over' ? (hud.result === 'lose' ? '😤' : '🏆') : cfg.icon}</div>
          <h3 className="text-2xl font-bold">
            {hud.phase === 'ready' ? cfg.title : hud.result === 'win' ? 'Chiến thắng!' : hud.result === 'lose' ? 'Thua rồi, thử lại nhé!' : 'Hết lượt!'}
          </h3>
          {hud.phase === 'over' && <p className="text-lg tabular-nums">Điểm: <b>{hud.score}</b> · Kỷ lục: <b>{hud.best}</b></p>}
          <p className="max-w-xs text-sm text-white/80">{cfg.hint}</p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            <Button className="min-h-11 px-7 text-sm font-semibold sm:text-base" onClick={start}>
              {hud.phase === 'ready' ? 'Bắt đầu' : 'Chơi lại'}
            </Button>
            {hud.phase === 'over' && onTryAnotherSport && (
              <Button
                variant="outline"
                onClick={onTryAnotherSport}
                className="min-h-11 border-white/30 bg-white/10 px-4 text-sm font-semibold text-white hover:bg-white/20"
              >
                <Shuffle size={15} aria-hidden="true" />Chơi môn khác
              </Button>
            )}
          </div>

        </div>
      )}
    </div>
  )
}

export function SportGame({
  label: sportLabel,
  onTryAnotherSport,
}: {
  label: string
  onClose?: () => void
  onTryAnotherSport?: () => void
}) {
  const canonical = normalizeGameLabel(sportLabel)
  const cfg = getSportGame(canonical)
  return cfg ? <GameView key={canonical} cfg={cfg} name={canonical} onTryAnotherSport={onTryAnotherSport} /> : null
}

/**
 * Interactive AR mini-games for the 20 SportSnap classes.
 *
 * Pure data + pure functions (no DOM, no React) so the rules are unit-testable.
 * `basketball` keeps its dedicated Three.js game (components/ar/basketball-game.tsx);
 * the other 19 sports use the generic canvas engine (components/ar/sport-game.tsx)
 * driven by the config below. Three game modes:
 *   - shoot:  swipe up to throw/shoot a prop at a target (swipe speed = power, direction = aim)
 *   - timing: tap when a moving marker is inside the green zone
 *   - mash:   tap as fast as possible to beat a rival before time runs out
 */

export type GameMode = 'shoot' | 'timing' | 'mash'
export type TargetKind = 'goal' | 'uprights' | 'bullseye' | 'hole' | 'court'

export { cameraErrorMessage, shouldRetryCamera } from './camera.ts'

export interface SportGameConfig {
  mode: GameMode
  /** Short Vietnamese game name, also used on the tab / button. */
  title: string
  /** One-line Vietnamese instruction. */
  hint: string
  /** Emoji icon for the tab and the HUD. */
  icon: string
  /** Emoji drawn as the thrown / hit / controlled object. */
  prop: string
  /** Emoji for the rival (mash mode only). */
  rivalIcon?: string
  /** CSS colour used for the fallback background (when the camera is off). */
  accent: string
  // shoot
  targetKind?: TargetKind
  /** Target half-width as a fraction of the canvas width. */
  targetRadius?: number
  /** Target sway speed in sweeps per second (0 = static). */
  targetSpeed?: number
  /** Score by distance from the centre (archery). */
  rings?: boolean
  // timing
  /** Initial green-zone width, 0..1 of the bar. */
  zone?: number
  /** Marker sweeps per second. */
  sweepSpeed?: number
  // mash
  /** Taps needed to win. */
  goal?: number
  /** Time limit in seconds. */
  seconds?: number
  /** Rival taps per second. */
  rival?: number
  /** Vietnamese labels for the two lanes. */
  lanes?: readonly [string, string]
}

export const SHOOT_ATTEMPTS = 8
export const TIMING_ATTEMPTS = 8
export const SHOOT_FLIGHT_MS = 650

export const SPORT_GAMES: Readonly<Record<string, SportGameConfig>> = {
  // ---- shoot (8) ----
  'american football': {
    mode: 'shoot', title: 'Sút bóng bầu dục', icon: '🏈', prop: '🏈', accent: '#14532d',
    hint: 'Vuốt lên để sút bóng qua khung chữ H', targetKind: 'uprights', targetRadius: 0.17, targetSpeed: 0,
  },
  golf: {
    mode: 'shoot', title: 'Đưa bóng vào lỗ', icon: '⛳', prop: '⚪', accent: '#166534',
    hint: 'Vuốt đủ lực và đúng hướng để bóng vào lỗ', targetKind: 'hole', targetRadius: 0.13, targetSpeed: 0,
  },
  hockey: {
    mode: 'shoot', title: 'Sút puck vào lưới', icon: '🏒', prop: '⚫', accent: '#0c4a6e',
    hint: 'Vuốt lên để sút – khung thành đang trượt ngang', targetKind: 'goal', targetRadius: 0.2, targetSpeed: 0.28,
  },
  'field hockey': {
    mode: 'shoot', title: 'Đánh bóng vào gôn', icon: '🏑', prop: '🟡', accent: '#14532d',
    hint: 'Vuốt lên để đánh bóng vào khung thành di động', targetKind: 'goal', targetRadius: 0.2, targetSpeed: 0.25,
  },
  archery: {
    mode: 'shoot', title: 'Bắn cung trúng đích', icon: '🏹', prop: '🏹', accent: '#7c2d12',
    hint: 'Kéo dây cung xuống (hoặc vuốt lên) để ngắm & thả tay bắn tên', targetKind: 'bullseye', targetRadius: 0.18, targetSpeed: 0.2, rings: true,
  },
  polo: {
    mode: 'shoot', title: 'Đánh bóng mã cầu', icon: '🐎', prop: '🔴', accent: '#365314',
    hint: 'Vuốt lên để đánh bóng qua cổng đang dịch chuyển', targetKind: 'goal', targetRadius: 0.2, targetSpeed: 0.32,
  },
  volleyball: {
    mode: 'shoot', title: 'Đập bóng chuyền', icon: '🏐', prop: '🏐', accent: '#1e3a8a',
    hint: 'Vuốt lên để đánh bóng qua lưới vào ô trống', targetKind: 'court', targetRadius: 0.2, targetSpeed: 0.3,
  },
  soccer: {
    mode: 'shoot', title: 'Sút bóng vào lưới', icon: '⚽', prop: '⚽', accent: '#14532d',
    hint: 'Vuốt lên để sút bóng vào khung thành di động', targetKind: 'goal', targetRadius: 0.2, targetSpeed: 0.28,
  },
  // ---- timing (5) ----
  baseball: {
    mode: 'timing', title: 'Vung gậy bóng chày', icon: '⚾', prop: '⚾', accent: '#7f1d1d',
    hint: 'Chạm khi quả bóng đi vào vùng xanh để vung gậy', zone: 0.24, sweepSpeed: 0.7,
  },
  tennis: {
    mode: 'timing', title: 'Đánh trả quần vợt', icon: '🎾', prop: '🎾', accent: '#365314',
    hint: 'Chạm đúng lúc để đánh trả quả bóng', zone: 0.22, sweepSpeed: 0.8,
  },
  'high jump': {
    mode: 'timing', title: 'Bật nhảy qua xà', icon: '🏃', prop: '🏃', accent: '#0f172a',
    hint: 'Chạm đúng vùng xanh khi chạy đà để bật nhảy Fosbury Flop qua xà', zone: 0.2, sweepSpeed: 0.75,
  },
  'uneven bars': {
    mode: 'timing', title: 'Buông tay trên xà', icon: '🤸', prop: '🤸', accent: '#4c1d95',
    hint: 'Chạm khi vận động viên lên đỉnh xà để buông tay', zone: 0.2, sweepSpeed: 0.85,
  },
  'figure skating women': {
    mode: 'timing', title: 'Hạ cánh cú xoay', icon: '⛸️', prop: '⛸️', accent: '#0e7490',
    hint: 'Chạm đúng nhịp để hạ cánh sau cú xoay', zone: 0.2, sweepSpeed: 0.8,
  },
  // ---- mash (6) ----
  swimming: {
    mode: 'mash', title: 'Đua bơi nước rút', icon: '🏊', prop: '🏊', rivalIcon: '🏊', accent: '#0369a1',
    hint: 'Chạm liên tục để bơi về đích trước đối thủ', goal: 42, seconds: 10, rival: 4.2, lanes: ['Bạn', 'Đối thủ'],
  },
  'canoe slamon': {
    mode: 'mash', title: 'Chèo thuyền về đích', icon: '🛶', prop: '🛶', rivalIcon: '🛶', accent: '#115e59',
    hint: 'Chạm liên tục để chèo nhanh hơn đối thủ', goal: 38, seconds: 10, rival: 3.8, lanes: ['Bạn', 'Đối thủ'],
  },
  'roller derby': {
    mode: 'mash', title: 'Vượt rào đối kháng', icon: '🛼', prop: '🛼', rivalIcon: '🛡️', accent: '#831843',
    hint: 'Chạm liên tục để vượt qua hàng chặn', goal: 42, seconds: 10, rival: 4.2, lanes: ['Bạn', 'Hàng chặn'],
  },
  'formula 1 racing': {
    mode: 'mash', title: 'Đua xe Công thức 1', icon: '🏎️', prop: '🏎️', rivalIcon: '🏎️', accent: '#7f1d1d',
    hint: 'Chạm liên tục để tăng tốc về vạch đích', goal: 48, seconds: 10, rival: 4.8, lanes: ['Bạn', 'Đối thủ'],
  },
  'olympic wrestling': {
    mode: 'mash', title: 'Đẩy lùi đối thủ', icon: '🤼', prop: '🤼', rivalIcon: '🤼', accent: '#78350f',
    hint: 'Chạm liên tục để ghì và đẩy đối thủ ra khỏi thảm', goal: 38, seconds: 10, rival: 3.8, lanes: ['Sức bạn', 'Sức đối thủ'],
  },
  boxing: {
    mode: 'mash', title: 'Tung đòn hạ gục', icon: '🥊', prop: '🥊', rivalIcon: '🥊', accent: '#450a0a',
    hint: 'Chạm liên tục để tung đòn hạ gục đối thủ', goal: 35, seconds: 10, rival: 3.5, lanes: ['Đòn của bạn', 'Đòn đối thủ'],
  },
}

export const BASKETBALL_LABEL = 'basketball'
export const SOCCER_LABEL = 'soccer'

const GAME_LABEL_ALIASES: Readonly<Record<string, string>> = {
  football: 'american football',
}

export function normalizeGameLabel(label: string): string {
  return Object.hasOwn(GAME_LABEL_ALIASES, label) ? GAME_LABEL_ALIASES[label] : label
}

/** True for the 19 generic games (excludes the dedicated basketball game). */
export function hasSportGame(label: string): boolean {
  const key = normalizeGameLabel(label)
  return Object.hasOwn(SPORT_GAMES, key)
}

/** True when any interactive game exists for the label (basketball included). */
export function hasInteractiveGame(label: string): boolean {
  const key = normalizeGameLabel(label)
  return key === BASKETBALL_LABEL || hasSportGame(key)
}

export function getSportGame(label: string): SportGameConfig | null {
  const key = normalizeGameLabel(label)
  return hasSportGame(key) ? SPORT_GAMES[key] : null
}

/** Label for the "interactive" tab / button. */
export function interactiveTabLabel(label: string): string {
  const key = normalizeGameLabel(label)
  if (key === BASKETBALL_LABEL) return '🏀 Ném bóng rổ AR'
  if (key === SOCCER_LABEL) return '⚽ Sút phạt đền 3D AR'
  const game = getSportGame(key)
  return game ? `${game.icon} ${game.title}` : ''
}

// ----------------------------------------------------------- basketball (3D)

export const BASKETBALL_START = { x: 0, y: 0.95, z: 2.1 } as const
export const BASKETBALL_RIM = { x: 0, y: 2.15, z: -2.28 } as const
export const BASKETBALL_RIM_RADIUS = 0.225
export const BASKETBALL_GRAVITY = -9.8

export interface BasketballVelocity {
  forward: number
  upward: number
  lateral: number
}

export interface SimulateBasketballOptions {
  dt?: number
  maxSteps?: number
  startPos?: { x: number; y: number; z: number }
  rimPos?: { x: number; y: number; z: number }
  rimRadius?: number
}

export interface BasketballSimulationResult {
  goal: boolean
  closestAtRimHeight: number
}

/**
 * Pure simulation of basketball flight step-by-step (1/60s) under gravity.
 * Checks for goal using isBasketballGoal.
 */
export function simulateBasketballShot(
  velocity: BasketballVelocity | null,
  options?: SimulateBasketballOptions
): BasketballSimulationResult {
  if (!velocity) return { goal: false, closestAtRimHeight: Infinity }
  const dt = options?.dt ?? 1 / 60
  const maxSteps = options?.maxSteps ?? 180
  const start = options?.startPos ?? BASKETBALL_START
  const rim = options?.rimPos ?? BASKETBALL_RIM
  const radius = options?.rimRadius ?? BASKETBALL_RIM_RADIUS

  const pos = { x: start.x, y: start.y, z: start.z }
  const vel = { x: velocity.lateral, y: velocity.upward, z: velocity.forward }
  let goal = false
  let closestDist = Infinity

  for (let step = 0; step < maxSteps; step++) {
    vel.y += BASKETBALL_GRAVITY * dt
    pos.x += vel.x * dt
    pos.y += vel.y * dt
    pos.z += vel.z * dt

    if (vel.y < 0) {
      const d = Math.hypot(pos.x - rim.x, pos.z - rim.z)
      if (Math.abs(pos.y - rim.y) < 0.15 && d < closestDist) {
        closestDist = d
      }
    }

    if (isBasketballGoal(pos, vel.y, rim, radius)) {
      goal = true
      break
    }
    if (pos.y < 0) break
  }

  return { goal, closestAtRimHeight: closestDist }
}

const BASKETBALL_AIM_T = 0.90
const BASKETBALL_S_REF = 1.70
const BASKETBALL_ASSIST_WIN = 0.265
const BASKETBALL_ASSIST_FACTOR = 0.01
const BASKETBALL_LATERAL_WIN = 0.22
const BASKETBALL_LATERAL_FACTOR = 0.15

// Ideal trajectory velocities (computed once at module load)
const IDEAL_VZ = (BASKETBALL_RIM.z - BASKETBALL_START.z) / BASKETBALL_AIM_T
const IDEAL_VY =
  (BASKETBALL_RIM.y -
    BASKETBALL_START.y -
    0.5 * BASKETBALL_GRAVITY * BASKETBALL_AIM_T * (BASKETBALL_AIM_T + 1 / 60)) /
  BASKETBALL_AIM_T

/**
 * Maps upward swipe distance and duration into 3D launch velocity with aim assist.
 * Pure function so physics can be unit tested without Three.js.
 */
export function calculateBasketballVelocity(
  dx: number,
  dy: number,
  dtMs: number
): BasketballVelocity | null {
  if (dy >= -20) return null
  const dt = Math.max(dtMs, 40)
  const swipeSpeedY = Math.abs(dy) / dt

  const p = swipeSpeedY / BASKETBALL_S_REF
  const e = p - 1
  let ePrime: number
  if (Math.abs(e) <= BASKETBALL_ASSIST_WIN) {
    ePrime = e * BASKETBALL_ASSIST_FACTOR
  } else if (e > BASKETBALL_ASSIST_WIN) {
    ePrime = e - BASKETBALL_ASSIST_WIN + BASKETBALL_ASSIST_WIN * BASKETBALL_ASSIST_FACTOR
  } else {
    ePrime = e + BASKETBALL_ASSIST_WIN - BASKETBALL_ASSIST_WIN * BASKETBALL_ASSIST_FACTOR
  }

  const scale = 1 + ePrime
  const forwardVel = IDEAL_VZ * scale
  const upwardVel = IDEAL_VY * scale

  // Lateral angle assist
  const angleRatio = dx / Math.abs(dy)
  let lateralError: number
  if (Math.abs(angleRatio) <= BASKETBALL_LATERAL_WIN) {
    lateralError = angleRatio * BASKETBALL_LATERAL_FACTOR
  } else if (angleRatio > BASKETBALL_LATERAL_WIN) {
    lateralError = angleRatio - BASKETBALL_LATERAL_WIN + BASKETBALL_LATERAL_WIN * BASKETBALL_LATERAL_FACTOR
  } else {
    lateralError = angleRatio + BASKETBALL_LATERAL_WIN - BASKETBALL_LATERAL_WIN * BASKETBALL_LATERAL_FACTOR
  }

  const lateralVel = Math.max(-2.5, Math.min(2.5, lateralError * 2.0))

  return { forward: forwardVel, upward: upwardVel, lateral: lateralVel }
}

/**
 * Checks if the basketball entered the hoop from above.
 * Pure function for testing goal detection.
 */
export function isBasketballGoal(
  ballPos: { x: number; y: number; z: number },
  velY: number,
  rimPos: { x: number; y: number; z: number },
  rimRadius: number
): boolean {
  const distToRimCenter = Math.hypot(ballPos.x - rimPos.x, ballPos.z - rimPos.z)
  const verticalDist = ballPos.y - rimPos.y
  return (
    distToRimCenter <= rimRadius * 0.82 &&
    verticalDist <= 0.06 &&
    verticalDist >= -0.15 &&
    velY < 0
  )
}

// ---------------------------------------------------------------- shoot mode

export interface Point { x: number; y: number }

const MIN_UPWARD_SWIPE_PX = 20

/**
 * Where a swipe lands on the target plane, in 0..1 canvas coordinates (y grows downward).
 * Direction picks the column, speed picks the depth (soft = short, hard = long).
 * Returns null for swipes that are not upward.
 */
export function landingFromSwipe(dx: number, dy: number, dtMs: number): Point | null {
  if (!(dy < -MIN_UPWARD_SWIPE_PX)) return null
  const dt = Math.max(dtMs, 40)
  const speed = Math.hypot(dx, dy) / dt // px per ms
  const lean = Math.max(-1, Math.min(1, dx / Math.abs(dy)))
  const power = Math.max(0, Math.min(1, (speed - 0.4) / 2))
  return { x: 0.5 + lean * 0.5, y: 0.9 - power * 0.8 }
}

/** Horizontal target centre (0..1) at time `tSec`. */
export function targetX(tSec: number, speed: number): number {
  return speed > 0 ? 0.5 + 0.28 * Math.sin(tSec * speed * Math.PI * 2) : 0.5
}

/** Fixed vertical centre of the target, 0..1 of canvas height. */
export const TARGET_Y = 0.3

/**
 * Points for a landing: 0 = miss. `aspect` is canvas width / height so the hit area is a
 * circle on screen. With `rings`, closer to the centre scores more (10 / 7 / 4).
 */
export function shootPoints(landing: Point, target: Point, radius: number, aspect: number, rings: boolean): number {
  const rx = radius
  const ry = radius * aspect
  const d = Math.hypot((landing.x - target.x) / rx, (landing.y - target.y) / ry)
  if (d > 1) return 0
  if (!rings) return 2
  return d <= 0.3 ? 10 : d <= 0.62 ? 7 : 4
}

/** Streak bonus: +1 point from the 3rd consecutive scoring shot/timing. */
export function streakBonus(streak: number): number {
  return streak >= 3 ? 1 : 0
}

// -------------------------------------------------------------- timing mode

/** High jump bar height in metres: starts at 1.80 m, +0.05 m per successful clearance in streak. */
export function highJumpBarHeight(streak: number): number {
  return Number((1.80 + Math.max(0, streak) * 0.05).toFixed(2))
}

/** Marker position 0..1 moving back and forth (triangle wave). */
export function markerPos(elapsedSec: number, sweepSpeed: number): number {
  const phase = (((elapsedSec * sweepSpeed) % 2) + 2) % 2
  return phase <= 1 ? phase : 2 - phase
}

/** Green zone shrinks 8% per consecutive success, never below 8% of the bar. */
export function zoneAfterStreak(baseZone: number, streak: number): number {
  return Math.max(0.08, baseZone * Math.pow(0.92, streak))
}

export type TimingGrade = 'perfect' | 'good' | 'miss'

export function timingGrade(pos: number, center: number, zone: number): TimingGrade {
  const d = Math.abs(pos - center)
  if (d <= zone * 0.2) return 'perfect'
  if (d <= zone / 2) return 'good'
  return 'miss'
}

export function timingPoints(grade: TimingGrade): number {
  return grade === 'perfect' ? 3 : grade === 'good' ? 1 : 0
}

// ---------------------------------------------------------------- mash mode

export type MashState = 'running' | 'won' | 'lost'

export interface MashSnapshot {
  state: MashState
  /** Player progress 0..1. */
  you: number
  /** Rival progress 0..1. */
  rival: number
  secondsLeft: number
}

export function mashSnapshot(taps: number, elapsedSec: number, goal: number, seconds: number, rivalPerSec: number): MashSnapshot {
  const you = Math.min(1, taps / goal)
  const rival = Math.min(1, (rivalPerSec * elapsedSec) / goal)
  const secondsLeft = Math.max(0, seconds - elapsedSec)
  let state: MashState = 'running'
  if (you >= 1) {
    state = 'won'
  } else if (rival >= 1) {
    state = 'lost'
  } else if (secondsLeft <= 0) {
    state = you >= rival ? 'won' : 'lost'
  }
  return { state, you, rival, secondsLeft }
}

/** Final score for a won race: base 100 plus 10 per second left. Losing scores the progress made. */
export function mashScore(snapshot: MashSnapshot): number {
  return snapshot.state === 'won' ? 100 + Math.round(snapshot.secondsLeft * 10) : Math.round(snapshot.you * 50)
}

// -------------------------------------------------- shoot trajectory & keeper

/** Sampled parabolic aim dots from launch point (0.5, 0.88) to the swipe landing point. */
export function aimArcPoints(dx: number, dy: number, dtMs: number, steps = 7): Point[] {
  const landing = landingFromSwipe(dx, dy, dtMs)
  if (!landing || steps < 2) return []
  const points: Point[] = []
  for (let i = 1; i <= steps; i += 1) {
    const u = i / steps
    points.push({
      x: 0.5 + (landing.x - 0.5) * u,
      y: 0.88 + (landing.y - 0.88) * u - Math.sin(Math.PI * u) * 0.1,
    })
  }
  return points
}

/** Goalkeeper horizontal position (0..1) patrolling inside a goal target. */
export function keeperX(tSec: number, goalCenterX: number, goalRadius: number, speed = 0.55): number {
  const sway = Math.sin(tSec * speed * Math.PI * 2) * goalRadius * 0.62
  return Math.max(0.08, Math.min(0.92, goalCenterX + sway))
}

/** True when a shoot landing is blocked by the patrolling goalkeeper. */
export function isBlockedByKeeper(landing: Point, keeperPosX: number, targetY: number, goalRadius: number): boolean {
  const dx = Math.abs(landing.x - keeperPosX)
  const dy = Math.abs(landing.y - targetY)
  return dx <= goalRadius * 0.28 && dy <= goalRadius * 0.45
}

// ------------------------------------------------------- 3D soccer penalty AR

export const SOCCER_START = { x: 0, y: 0.22, z: 3.4 } as const
export const SOCCER_GOAL_Z = -4.2
export const SOCCER_GOAL_HALF_W = 1.65
export const SOCCER_GOAL_HEIGHT = 1.48
export const SOCCER_GRAVITY = -9.8

export interface SoccerShotVelocity {
  vx: number
  vy: number
  vz: number
  spinY: number
}

/** Maps an upward swipe into a 3D penalty kick velocity with gentle assist into the goal plane. */
export function calculateSoccerVelocity(dx: number, dy: number, dtMs: number): SoccerShotVelocity | null {
  if (!(dy < -MIN_UPWARD_SWIPE_PX)) return null
  const dt = Math.max(dtMs, 45)
  const speed = Math.hypot(dx, dy) / dt // px/ms
  const power = Math.max(0.35, Math.min(1.35, speed / 1.45))
  const flightT = 0.72 / Math.max(0.65, Math.min(1.25, power))
  const vz = (SOCCER_GOAL_Z - SOCCER_START.z) / flightT
  const lean = Math.max(-1.15, Math.min(1.15, dx / Math.max(Math.abs(dy), 1)))
  const targetX = lean * (SOCCER_GOAL_HALF_W * 0.96)
  const vx = (targetX - SOCCER_START.x) / flightT
  // Higher swipe power lifts the ball closer to the upper corner; softer keeps it low.
  const targetY = Math.max(0.24, Math.min(SOCCER_GOAL_HEIGHT * 1.05, 0.25 + (power - 0.35) * 1.15))
  const vy = (targetY - SOCCER_START.y - 0.5 * SOCCER_GRAVITY * flightT * flightT) / flightT
  const spinY = -lean * 4.5
  return { vx, vy, vz, spinY }
}

/** True when a 3D soccer ball crossing the goal line is inside the posts and under the crossbar. */
export function isSoccerInGoal(ballPos: { x: number; y: number; z: number }): boolean {
  return (
    ballPos.z <= SOCCER_GOAL_Z &&
    Math.abs(ballPos.x) <= SOCCER_GOAL_HALF_W - 0.14 &&
    ballPos.y >= 0.1 &&
    ballPos.y <= SOCCER_GOAL_HEIGHT - 0.14
  )
}

/** Goalkeeper horizontal world X coordinate in meters for the 3D penalty goal. */
export function soccerKeeperWorldX(tSec: number, speed = 1.45): number {
  return Math.sin(tSec * speed) * (SOCCER_GOAL_HALF_W * 0.62)
}

// -------------------------------------- TikTok AR archery bowstring & high jump

export interface ArcheryDrawState {
  /** Bowstring pull tension in 0..1. */
  tension: number
  /** Normalized target aim point in 0..1 canvas coordinates. */
  aim: Point
  /** Bow rotation angle in radians (-0.55..0.55). */
  angle: number
  /** True when the user is pulling the bowstring downward (slingshot style). */
  isPullDown: boolean
}

/**
 * Computes real-time bowstring tension, bow angle, and laser sight aim point on the target
 * from a pointer drag `(dx, dy)` relative to the touch-down point.
 * Supports both pulling the bowstring downward (`dy > 0`, like TikTok "Pull it long")
 * and swiping upward (`dy < 0`).
 */
export function archeryDrawState(dx: number, dy: number): ArcheryDrawState {
  const isPullDown = dy >= 0
  const pullMag = Math.abs(dy)
  const tension = Math.max(0, Math.min(1, pullMag / 135))
  // Pulling finger left aims arrow right (slingshot), or dragging directly horizontally shifts aim.
  const rawLean = isPullDown
    ? -dx / Math.max(110, pullMag * 0.85)
    : dx / Math.max(80, pullMag)
  const lean = Math.max(-1, Math.min(1, rawLean))
  const aimX = Math.max(0.08, Math.min(0.92, 0.5 + lean * 0.42))
  // At ~75% tension the sight settles right on TARGET_Y (0.30).
  const aimY = Math.max(0.12, Math.min(0.85, 0.86 - tension * 0.75))
  const angle = lean * 0.48
  return { tension, aim: { x: aimX, y: aimY }, angle, isPullDown }
}

/**
 * Resolves where an archery arrow lands when the player releases the bowstring.
 * - If pulled downward (`dy >= 20`), uses bowstring tension & slingshot aim (`archeryDrawState`).
 * - If swiped upward (`dy <= -20`), delegates to `landingFromSwipe` so flick gestures and E2E tests work identically.
 */
export function archeryLandingFromGesture(dx: number, dy: number, dtMs: number): Point | null {
  if (dy >= MIN_UPWARD_SWIPE_PX) {
    const state = archeryDrawState(dx, dy)
    if (state.tension < 0.14) return null
    return state.aim
  }
  return landingFromSwipe(dx, dy, dtMs)
}

export interface HighJumpTakeoffFrame {
  /** Normalized horizontal jumper position (0..1 of canvas width). */
  x: number
  /** Normalized vertical jumper position (0..1 of canvas height, smaller = higher). */
  y: number
  /** Body rotation angle in radians for the Fosbury Flop back-arch. */
  rotation: number
  /** Back-arch curvature factor (0..1). */
  arch: number
  /** True when the jumper knocked the crossbar off the uprights. */
  knockedOff: boolean
  /** Vertical drop of the crossbar in normalized canvas height (0 when intact). */
  barDrop: number
  /** Tilt angle of the falling crossbar in radians. */
  barTilt: number
}

/**
 * Computes the animated Fosbury Flop high-jump trajectory and crossbar physics
 * for `progress` in `0..1` over the 700ms jump sequence after tapping.
 * Crossbar sits at `y = 0.44`. Clearing requires peaking well above `0.44` (`y ~ 0.27`).
 */
export function highJumpTakeoffFrame(progress: number, grade: TimingGrade): HighJumpTakeoffFrame {
  const u = Math.max(0, Math.min(1, progress))
  const cleared = grade !== 'miss'
  // Jumper runs from left-front (x=0.28) across the center bar (x=0.50) onto the mat (x=0.64)
  const x = 0.28 + u * 0.36
  const startY = 0.56
  const matY = 0.49
  const peakLift = grade === 'perfect' ? 0.31 : grade === 'good' ? 0.26 : 0.12
  const linearY = startY + (matY - startY) * u
  const arc = Math.sin(Math.PI * u) * peakLift
  const y = linearY - arc
  const arch = cleared ? Math.sin(Math.PI * u) : Math.sin(Math.PI * u) * 0.35
  const rotation = cleared ? -u * Math.PI * 1.15 : u * Math.PI * 0.45
  const hitPhase = !cleared && u >= 0.42
  const fallU = hitPhase ? (u - 0.42) / 0.58 : 0
  return {
    x,
    y,
    rotation,
    arch,
    knockedOff: hitPhase,
    barDrop: hitPhase ? fallU * fallU * 0.16 : 0,
    barTilt: hitPhase ? fallU * 0.55 : 0,
  }
}

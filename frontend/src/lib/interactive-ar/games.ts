/**
 * Interactive AR mini-games for the 20 SportSnap classes.
 *
 * Pure data + pure functions (no DOM, no React) so all rules and physics are unit-testable.
 * `basketball` and `soccer` use dedicated Three.js 3D AR scenes (`basketball-game.tsx`, `soccer-game.tsx`);
 * the other 18 sports run on the 2.5D Canvas + Live Camera AR engine (`sport-game.tsx`)
 * across 6 sport-authentic one-finger modes:
 *   - shoot:  swipe / bow-pull aimed to the target with sport-specific wind, green slope, backboard or set-ball mechanics
 *   - timing: visually synchronized tap timed directly to pitch arrival, J-curve takeoff, Giant Swing release, or skate ring lock
 *   - steer:  one-finger lane/gate weaving (F1 overtakes + DRS, ICF canoe slalom gates, WFTDA roller derby packs)
 *   - rally:  court return timed to incoming opponent bounce ring (tennis)
 *   - reflex: active combat / grapple zone targets (boxing K.O. & Olympic wrestling UWW mat step-out)
 *   - rhythm: alternating Left/Right stroke cadence + 25m flip-turn boost (swimming)
 */

export type GameMode = 'shoot' | 'timing' | 'steer' | 'rally' | 'reflex' | 'rhythm'
export type TargetKind = 'goal' | 'uprights' | 'bullseye' | 'hole' | 'court' | 'polo'

export { cameraErrorMessage, shouldRetryCamera } from './camera.ts'

export interface SportGameConfig {
  mode: GameMode
  /** Short Vietnamese game name (concise so tab fits 360px/390px without clipping). */
  title: string
  /** One-line Vietnamese instruction. */
  hint: string
  /** Emoji icon for the tab and HUD. */
  icon: string
  /** Emoji drawn for the primary equipment/prop. */
  prop: string
  /** CSS fallback gradient top color when live camera is off. */
  accent: string
  /** Score target needed for a winning outcome on finite-clock / round modes. */
  winScore?: number
  // shoot
  targetKind?: TargetKind
  /** Target half-width as a fraction of canvas width. */
  targetRadius?: number
  /** Target sway speed in sweeps per second (0 = static). */
  targetSpeed?: number
  /** Score by concentric ring distance (archery). */
  rings?: boolean
  /** Whether an active defender patrols the goal/net. */
  hasKeeper?: boolean
  // timing
  /** Initial sweet-spot width (0..1 of cycle). */
  zone?: number
  /** Anchor position (0..1) aligned to visual motion landmark. */
  sweetCenter?: number
  /** Cycle sweeps per second. */
  sweepSpeed?: number
  // steer / reflex / rhythm
  /** Round clock in seconds. */
  seconds?: number
  /** Lanes or swimmer labels. */
  lanes?: readonly [string, string]
}

export const SHOOT_ATTEMPTS = 8
export const TIMING_ATTEMPTS = 8
export const RALLY_ATTEMPTS = 8
export const SHOOT_FLIGHT_MS = 650

export const SPORT_GAMES: Readonly<Record<string, SportGameConfig>> = {
  // ---- shoot (8 configs including soccer fallback) ----
  'american football': {
    mode: 'shoot',
    title: 'Sút bóng bầu dục',
    icon: '🏈',
    prop: '🏈',
    accent: '#14532d',
    winScore: 10,
    hint: 'Vuốt lên đá qua xà chữ Y — cự ly tăng dần từ 25 đến 55 yard',
    targetKind: 'uprights',
    targetRadius: 0.165,
    targetSpeed: 0,
    hasKeeper: false,
  },
  golf: {
    mode: 'shoot',
    title: 'Gạt bóng vào lỗ',
    icon: '⛳',
    prop: '⚪',
    accent: '#166534',
    winScore: 10,
    hint: 'Vuốt nhẹ đưa bóng lăn theo độ dốc mặt cỏ vào lỗ cờ',
    targetKind: 'hole',
    targetRadius: 0.14,
    targetSpeed: 0,
    hasKeeper: false,
  },
  hockey: {
    mode: 'shoot',
    title: 'Sút puck sân băng',
    icon: '🏒',
    prop: '⚫',
    accent: '#0c4a6e',
    winScore: 12,
    hint: 'Vuốt nhanh từ puck vào 4 góc cao (+4đ TOP-SHELF) né thủ môn sân băng',
    targetKind: 'goal',
    targetRadius: 0.18,
    targetSpeed: 0,
    hasKeeper: true,
  },
  'field hockey': {
    mode: 'shoot',
    title: 'Vẩy gậy vòng D',
    icon: '🏑',
    prop: '🟡',
    accent: '#14532d',
    winScore: 12,
    hint: 'Vuốt trong vòng D 14,63m nhắm ván gỗ đáy gôn hoặc góc cao né thủ môn',
    targetKind: 'goal',
    targetRadius: 0.18,
    targetSpeed: 0,
    hasKeeper: true,
  },
  archery: {
    mode: 'shoot',
    title: 'Bắn cung trúng đích',
    icon: '🏹',
    prop: '🏹',
    accent: '#7c2d12',
    winScore: 28,
    hint: 'Kéo dây cung xuống (hoặc vuốt lên) & thả bắn — chú ý cờ gió từ lượt 4',
    targetKind: 'bullseye',
    targetRadius: 0.135,
    targetSpeed: 0,
    rings: true,
    hasKeeper: false,
  },
  polo: {
    mode: 'shoot',
    title: 'Đánh bóng mã cầu',
    icon: '🐎',
    prop: '🔴',
    accent: '#365314',
    winScore: 10,
    hint: 'Vuốt hướng vồ gỗ đánh bóng lọt khe 2 cột gôn mở né kỵ sĩ cản phá',
    targetKind: 'polo',
    targetRadius: 0.175,
    targetSpeed: 0,
    hasKeeper: true,
  },
  volleyball: {
    mode: 'shoot',
    title: 'Đập bóng trên lưới',
    icon: '🏐',
    prop: '🏐',
    accent: '#1e3a8a',
    winScore: 10,
    hint: 'Vuốt đập bóng qua 2 tay chắn đang di chuyển vào ô trống bên kia lưới',
    targetKind: 'court',
    targetRadius: 0.17,
    targetSpeed: 0.2,
    hasKeeper: true,
  },
  soccer: {
    mode: 'shoot',
    title: 'Sút bóng vào lưới',
    icon: '⚽',
    prop: '⚽',
    accent: '#14532d',
    winScore: 10,
    hint: 'Vuốt lên né thủ môn để sút bóng vào khung thành',
    targetKind: 'goal',
    targetRadius: 0.17,
    targetSpeed: 0,
    hasKeeper: true,
  },

  // ---- timing (4 visually synchronized sports) ----
  baseball: {
    mode: 'timing',
    title: 'Vung gậy bóng chày',
    icon: '⚾',
    prop: '⚾',
    accent: '#7f1d1d',
    winScore: 8,
    hint: 'Chạm ngay khi bóng ném thu nhỏ lọt tâm khung Strike Zone',
    zone: 0.24,
    sweetCenter: 0.8,
    sweepSpeed: 0.56,
  },
  'high jump': {
    mode: 'timing',
    title: 'Bật nhảy qua xà',
    icon: '🏃',
    prop: '🏃',
    accent: '#0f172a',
    winScore: 8,
    hint: 'Chạm ngay khi VĐV chạy tới vạch giậm nhảy xanh-vàng để bật Fosbury Flop',
    zone: 0.22,
    sweetCenter: 0.78,
    sweepSpeed: 0.58,
  },
  'uneven bars': {
    mode: 'timing',
    title: 'Buông tay xà lệch',
    icon: '🤸',
    prop: '🤸',
    accent: '#4c1d95',
    winScore: 8,
    hint: 'Chạm đúng lúc VĐV quay Giant Swing quét qua cung vàng để bay sang xà thấp',
    zone: 0.22,
    sweetCenter: 0.68,
    sweepSpeed: 0.56,
  },
  'figure skating women': {
    mode: 'timing',
    title: 'Xoay nhảy sân băng',
    icon: '⛸️',
    prop: '⛸️',
    accent: '#0e7490',
    winScore: 8,
    hint: 'Chạm khi vòng nhịp co khít vòng tâm dưới lưỡi giày để nhảy Triple Axel',
    zone: 0.22,
    sweetCenter: 0.78,
    sweepSpeed: 0.56,
  },

  // ---- steer (3 lane/gate weaving sports) ----
  'formula 1 racing': {
    mode: 'steer',
    title: 'Đua F1 vượt xe',
    icon: '🏎️',
    prop: '🏎️',
    accent: '#7f1d1d',
    winScore: 18,
    seconds: 15,
    hint: 'Kéo/chạm trái-phải chuyển 3 làn vượt xe đối thủ & ăn dải tăng tốc DRS',
  },
  'canoe slamon': {
    mode: 'steer',
    title: 'Vượt cổng thác',
    icon: '🛶',
    prop: '🛶',
    accent: '#115e59',
    winScore: 16,
    seconds: 16,
    hint: 'Lái thuyền kayak lướt qua khe giữa cổng Xanh và cổng Đỏ trên thác xiết',
  },
  'roller derby': {
    mode: 'steer',
    title: 'Lách hàng chắn',
    icon: '🛼',
    prop: '🛼',
    accent: '#831843',
    winScore: 16,
    seconds: 15,
    hint: 'Lách qua khe hở giữa nhóm Blocker & nhặt sao Lead Jammer (+4đ/pack)',
  },

  // ---- rally (1 court bounce sport) ----
  tennis: {
    mode: 'rally',
    title: 'Đánh bóng bền',
    icon: '🎾',
    prop: '🎾',
    accent: '#166534',
    winScore: 10,
    hint: 'Chạm đúng vòng bóng nảy bên sân bạn khi bóng vừa tới để tung cú Winner',
  },

  // ---- reflex (2 combat/mat target sports) ----
  boxing: {
    mode: 'reflex',
    title: 'Phản xạ đấm K.O.',
    icon: '🥊',
    prop: '🥊',
    accent: '#450a0a',
    winScore: 16,
    seconds: 15,
    hint: 'Chạm nhanh vào bia Jab / Hook / Uppercut vừa bật sáng — tránh khiên chắn',
  },
  'olympic wrestling': {
    mode: 'reflex',
    title: 'Khóa thế đẩy vạch',
    icon: '🤼',
    prop: '🤼',
    accent: '#78350f',
    winScore: 16,
    seconds: 15,
    hint: 'Chạm các vòng khóa thế ép đối thủ lùi ra khỏi vạch đỏ thảm UWW 9m',
  },

  // ---- rhythm (1 alternating cadence sport) ----
  swimming: {
    mode: 'rhythm',
    title: 'Bơi sải 50m',
    icon: '🏊',
    prop: '🏊',
    accent: '#0369a1',
    winScore: 18,
    seconds: 15.5,
    lanes: ['Bạn', 'Kình ngư'],
    hint: 'Chạm luân phiên Tay Trái – Tay Phải để lướt 1,5× lực & Bật tường ở mốc 25m',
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

/** Label for the interactive tab / trigger button. */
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
 */
export function simulateBasketballShot(
  velocity: BasketballVelocity | null,
  options?: SimulateBasketballOptions,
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
const BASKETBALL_ASSIST_FACTOR = 0.05
const BASKETBALL_LATERAL_WIN = 0.22
const BASKETBALL_LATERAL_FACTOR = 0.15

const IDEAL_VZ = (BASKETBALL_RIM.z - BASKETBALL_START.z) / BASKETBALL_AIM_T
const IDEAL_VY =
  (BASKETBALL_RIM.y -
    BASKETBALL_START.y -
    0.5 * BASKETBALL_GRAVITY * BASKETBALL_AIM_T * (BASKETBALL_AIM_T + 1 / 60)) /
  BASKETBALL_AIM_T

export function calculateBasketballVelocity(
  dx: number,
  dy: number,
  dtMs: number,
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

export function isBasketballGoal(
  ballPos: { x: number; y: number; z: number },
  velY: number,
  rimPos: { x: number; y: number; z: number },
  rimRadius: number,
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

export function landingFromSwipe(dx: number, dy: number, dtMs: number): Point | null {
  if (!(dy < -MIN_UPWARD_SWIPE_PX)) return null
  const dt = Math.max(dtMs, 40)
  const speed = Math.hypot(dx, dy) / dt
  const lean = Math.max(-1, Math.min(1, dx / Math.abs(dy)))
  const power = Math.max(0, Math.min(1, (speed - 0.4) / 2))
  return { x: 0.5 + lean * 0.5, y: 0.9 - power * 0.8 }
}

export function targetX(tSec: number, speed: number): number {
  return speed > 0 ? 0.5 + 0.28 * Math.sin(tSec * speed * Math.PI * 2) : 0.5
}

export const TARGET_Y = 0.3

export function shootPoints(landing: Point, target: Point, radius: number, aspect: number, rings: boolean): number {
  const rx = radius
  const ry = radius * aspect
  const d = Math.hypot((landing.x - target.x) / rx, (landing.y - target.y) / ry)
  if (d > 1) return 0
  if (!rings) return 2
  return d <= 0.22 ? 10 : d <= 0.6 ? 7 : 4
}

export function streakBonus(streak: number): number {
  return streak >= 3 ? 1 : 0
}

// ---- Sport-specific shoot enhancements ----

/** Gentle archery crosswind (0 on rounds 0..2, bounded within -0.055..+0.055 later). */
export function archeryWindOffset(roundIndex: number): number {
  if (roundIndex < 3) return 0
  const pattern = [-0.035, 0.042, -0.048, 0.052, -0.038]
  return pattern[(roundIndex - 3) % pattern.length]
}

/** Deterministic golf putting green break slope (-0.09..+0.09). */
export function golfGreenSlope(roundIndex: number): number {
  if (roundIndex < 2) return 0
  const pattern = [-0.05, 0.06, -0.075, 0.08, -0.085, 0.09]
  return pattern[(roundIndex - 2) % pattern.length]
}

/** Smooth quadratic decelerating grass roll with subtle break slope for Golf putting. */
export function golfPuttRoll(
  startX: number,
  startY: number,
  aimX: number,
  aimY: number,
  slope: number,
  t: number,
): Point {
  const u = Math.max(0, Math.min(1, t))
  const ease = 1 - (1 - u) * (1 - u)
  return {
    x: Math.max(0.05, Math.min(0.95, startX + (aimX - startX) * ease + slope * 0.45 * u * u)),
    y: startY + (aimY - startY) * ease,
  }
}

/** Animated Setter toss position above the volleyball net. */
export function volleyballSetPos(elapsedSec: number): { x: number; y: number; inStrikeWindow: boolean } {
  const phase = (((elapsedSec * 0.68) % 1) + 1) % 1
  const x = 0.72 - phase * 0.24
  const y = 0.68 - Math.sin(Math.PI * Math.min(1, phase * 1.05)) * 0.34
  return { x, y, inStrikeWindow: phase >= 0.35 && phase <= 0.85 }
}

/** Progressive field-goal yardage (25 -> 55 yd) + crosswind from kick 3. */
export function footballKickYardage(roundIndex: number): { yards: number; wind: number } {
  const yardsList = [25, 30, 35, 40, 44, 48, 52, 55]
  const idx = Math.max(0, Math.min(yardsList.length - 1, roundIndex))
  const wind = idx < 2 ? 0 : (idx % 2 === 0 ? -0.04 : 0.045)
  return { yards: yardsList[idx], wind }
}

/** True when hockey puck lands near one of the upper NHL corner targets (+4 TOP-SHELF bonus). */
export function hockeyCornerBonus(landing: Point, target: Point, radius: number, aspect: number): boolean {
  const rx = radius
  const ry = radius * aspect
  const normX = Math.abs(landing.x - target.x) / rx
  const normY = (landing.y - target.y) / ry
  return normX >= 0.42 && normX <= 0.98 && normY <= -0.1 && normY >= -0.95
}

/** True when field hockey ball hits high Drag-Flick corner or bottom wooden backboard (+3 bonus). */
export function fieldHockeyBackboardBonus(landing: Point, target: Point, radius: number, aspect: number): boolean {
  const rx = radius
  const ry = radius * aspect
  const normX = Math.abs(landing.x - target.x) / rx
  const normY = (landing.y - target.y) / ry
  const topCorner = normX >= 0.45 && normX <= 0.96 && normY <= -0.15 && normY >= -0.92
  const backboard = normX <= 0.85 && normY >= 0.32 && normY <= 0.92
  return topCorner || backboard
}

// -------------------------------------------------------------- timing mode

export function highJumpBarHeight(streak: number): number {
  return Number((1.80 + Math.max(0, streak) * 0.05).toFixed(2))
}

/** Marker position 0..1 moving back and forth (triangle wave). */
export function markerPos(elapsedSec: number, sweepSpeed: number): number {
  const phase = (((elapsedSec * sweepSpeed) % 2) + 2) % 2
  return phase <= 1 ? phase : 2 - phase
}

/** Continuous 0..1 monotonic loop for real motion (pitch arrival, J-run, 360 swing, converging ring). */
export function timingLoopPos(elapsedSec: number, sweepSpeed: number): number {
  return (((elapsedSec * sweepSpeed) % 1) + 1) % 1
}

/** Sweet zone shrinks slightly per streak, never below 10%. */
export function zoneAfterStreak(baseZone: number, streak: number): number {
  return Math.max(0.10, baseZone * Math.pow(0.94, streak))
}

export type TimingGrade = 'perfect' | 'good' | 'miss'

export function timingGrade(pos: number, center: number, zone: number): TimingGrade {
  const d = Math.abs(pos - center)
  if (d <= zone * 0.24) return 'perfect'
  if (d <= zone / 2) return 'good'
  return 'miss'
}

export function timingPoints(grade: TimingGrade): number {
  return grade === 'perfect' ? 3 : grade === 'good' ? 1 : 0
}

// ---------------------------------------------------------------- steer mode

export type SteerHazardKind = 'car' | 'drs' | 'gate-green' | 'gate-red' | 'pack' | 'star'

export interface SteerHazard {
  id: number
  /** Travel progress in 0 (horizon) .. 1.08 (past player). */
  z: number
  /** Target horizontal center (open lane / gate gap / star / car center) in 0.18..0.82. */
  x: number
  width: number
  kind: SteerHazardKind
  /** For blocking obstacles (`car`), the recommended safe center X to dodge into. */
  safeX: number
  passed: boolean
}

export function steerMove(currentX: number, targetXVal: number, dt: number, responsiveness = 11): number {
  const clampedTarget = Math.max(0.14, Math.min(0.86, targetXVal))
  const alpha = 1 - Math.exp(-responsiveness * Math.max(0, dt))
  return Math.max(0.14, Math.min(0.86, currentX + (clampedTarget - currentX) * alpha))
}

export function generateSteerCourse(sport: string): SteerHazard[] {
  const items: SteerHazard[] = []
  if (sport === 'formula 1 racing') {
    const drsLanes = [0.26, 0.74, 0.26, 0.74]
    for (let i = 0; i < 16; i += 1) {
      const baseZ = -0.25 - i * 0.42
      if (i % 4 === 1) {
        const drsX = drsLanes[Math.floor(i / 4) % drsLanes.length]
        items.push({ id: i, z: baseZ, x: drsX, width: 0.19, kind: 'drs', safeX: drsX, passed: false })
      } else if (i % 2 === 0) {
        // Center-lane blocker forces overtaking into open side lane
        const safeLane = i % 4 === 0 ? 0.26 : 0.74
        items.push({ id: i, z: baseZ, x: 0.5, width: 0.17, kind: 'car', safeX: safeLane, passed: false })
      } else {
        const carLane = i % 8 === 3 ? 0.26 : 0.74
        items.push({ id: i, z: baseZ, x: carLane, width: 0.17, kind: 'car', safeX: 0.5, passed: false })
      }
    }
    return items
  }
  if (sport === 'canoe slamon') {
    // True zig-zag slalom gates outside center so paddling straight down the middle cannot score
    const gatePositions = [0.25, 0.75, 0.27, 0.73, 0.25, 0.75, 0.28, 0.72, 0.25, 0.75, 0.28, 0.72]
    for (let i = 0; i < gatePositions.length; i += 1) {
      const gx = gatePositions[i]
      const kind: SteerHazardKind = i % 3 === 2 ? 'gate-red' : 'gate-green'
      items.push({ id: i, z: -0.22 - i * 0.55, x: gx, width: 0.22, kind, safeX: gx, passed: false })
    }
    return items
  }
  // roller derby: alternating inside/outside blocker pack gaps outside dead-center
  const gapPositions = [0.26, 0.74, 0.28, 0.72, 0.26, 0.74, 0.28, 0.72, 0.26, 0.74, 0.28, 0.72]
  for (let i = 0; i < gapPositions.length; i += 1) {
    const gx = gapPositions[i]
    items.push({
      id: i,
      z: -0.24 - i * 0.52,
      x: gx,
      width: 0.22,
      kind: i % 4 === 3 ? 'star' : 'pack',
      safeX: gx,
      passed: false,
    })
  }
  return items
}

export function evaluateSteerPass(
  sport: string,
  playerX: number,
  hazard: SteerHazard,
): { points: number; grade: 'perfect' | 'good' | 'hit'; feedback: string } {
  const dx = Math.abs(playerX - hazard.x)
  if (hazard.kind === 'drs') {
    if (dx <= hazard.width * 0.65) {
      return { points: 5, grade: 'perfect', feedback: '⚡ DRS TĂNG TỐC! +5' }
    }
    return { points: 0, grade: 'good', feedback: '' }
  }
  if (hazard.kind === 'star') {
    if (dx <= hazard.width * 0.65) {
      return { points: 4, grade: 'perfect', feedback: '⭐ LEAD JAMMER! +4' }
    }
    return { points: 1, grade: 'good', feedback: '+1' }
  }
  if (hazard.kind === 'car') {
    if (dx > hazard.width * 0.72) {
      return { points: 3, grade: 'perfect', feedback: 'VƯỢT GỌN! +3' }
    }
    return { points: 0, grade: 'hit', feedback: '💥 QUẸT XE!' }
  }
  if (hazard.kind === 'gate-green' || hazard.kind === 'gate-red') {
    const bonus = hazard.kind === 'gate-red' ? 5 : 4
    if (dx <= hazard.width * 0.35) {
      return { points: bonus, grade: 'perfect', feedback: hazard.kind === 'gate-red' ? `CỔNG ĐỎ CHUẨN! +${bonus}` : `GIỮA CỔNG! +${bonus}` }
    }
    if (dx <= hazard.width * 0.54) {
      return { points: 2, grade: 'good', feedback: 'QUẸT CỌC +2' }
    }
    return { points: 0, grade: 'hit', feedback: sport === 'canoe slamon' ? 'TRƯỢT CỔNG!' : 'VA CHẮN!' }
  }
  // pack (roller derby: x is the open gap center)
  if (dx <= hazard.width * 0.54) {
    return { points: 4, grade: 'perfect', feedback: 'QUA HÀNG CHẮN! +4' }
  }
  return { points: 0, grade: 'hit', feedback: '💥 BỊ CẢN!' }
}

// ---------------------------------------------------------------- rally mode (tennis)

export interface TennisTarget {
  x: number
  y: number
  side: 'left' | 'center' | 'right'
}

export function tennisCourtTarget(exchangeIndex: number): TennisTarget {
  const spots: TennisTarget[] = [
    { x: 0.5, y: 0.72, side: 'center' },
    { x: 0.27, y: 0.71, side: 'left' },
    { x: 0.73, y: 0.71, side: 'right' },
    { x: 0.32, y: 0.73, side: 'left' },
    { x: 0.68, y: 0.72, side: 'right' },
    { x: 0.5, y: 0.7, side: 'center' },
    { x: 0.25, y: 0.72, side: 'left' },
    { x: 0.75, y: 0.72, side: 'right' },
  ]
  return spots[Math.max(0, exchangeIndex) % spots.length]
}

export function evaluateTennisReturn(
  pointerX: number,
  pointerY: number,
  ringX: number,
  ringY: number,
  phase: number,
): { points: number; grade: 'winner' | 'rally' | 'miss'; feedback: string } {
  const dist = Math.hypot(pointerX - ringX, pointerY - ringY)
  if (dist > 0.24 || phase < 0.5 || phase > 0.98) {
    return { points: 0, grade: 'miss', feedback: 'TRƯỢT BÓNG!' }
  }
  if (dist <= 0.11 && phase >= 0.7 && phase <= 0.92) {
    return { points: 3, grade: 'winner', feedback: '🎾 WINNER! +3' }
  }
  return { points: 2, grade: 'rally', feedback: 'ĐÁNH TRẢ! +2' }
}

// ---------------------------------------------------------------- reflex mode (boxing / wrestling)

export type ReflexPadKind = 'jab' | 'hook' | 'uppercut' | 'guard' | 'grapple' | 'takedown'

export interface ReflexPad {
  id: number
  x: number
  y: number
  kind: ReflexPadKind
  ttlSec: number
}

export function spawnReflexPad(sport: string, index: number): ReflexPad {
  const spots: ReadonlyArray<[number, number]> = [
    [0.34, 0.44],
    [0.66, 0.44],
    [0.5, 0.36],
    [0.5, 0.54],
  ]
  const [x, y] = spots[Math.max(0, index) % spots.length]
  if (sport === 'boxing') {
    const kinds: ReflexPadKind[] = ['jab', 'hook', 'uppercut', 'jab', 'guard', 'uppercut']
    const kind = kinds[index % kinds.length]
    return { id: index, x, y, kind, ttlSec: kind === 'guard' ? 0.95 : 1.35 }
  }
  const wKinds: ReflexPadKind[] = ['grapple', 'grapple', 'takedown', 'grapple', 'takedown']
  const wKind = wKinds[index % wKinds.length]
  return { id: index, x, y, kind: wKind, ttlSec: 1.35 }
}

export function evaluateReflexTap(
  pad: ReflexPad,
  tapX: number,
  tapY: number,
  hitRadius = 0.18,
): { hit: boolean; blocked: boolean; points: number; meterGain: number; feedback: string } {
  const dist = Math.hypot(tapX - pad.x, tapY - pad.y)
  if (dist > hitRadius) {
    return { hit: false, blocked: false, points: 0, meterGain: 0, feedback: 'ĐÁNH HỤT!' }
  }
  if (pad.kind === 'guard') {
    return { hit: false, blocked: true, points: 0, meterGain: 0, feedback: '🛡️ ĐANG CHE CHẮN!' }
  }
  if (pad.kind === 'uppercut') {
    return { hit: true, blocked: false, points: 4, meterGain: 26, feedback: '⚡ UPPERCUT! +4' }
  }
  if (pad.kind === 'takedown') {
    return { hit: true, blocked: false, points: 4, meterGain: 28, feedback: '⚡ QUẬT NGÃ! +4' }
  }
  if (pad.kind === 'hook') {
    return { hit: true, blocked: false, points: 3, meterGain: 18, feedback: '💥 HOOK! +3' }
  }
  return {
    hit: true,
    blocked: false,
    points: 2,
    meterGain: 15,
    feedback: pad.kind === 'grapple' ? '🔥 ÉP SÁT! +2' : '🎯 JAB! +2',
  }
}

// ---------------------------------------------------------------- rhythm mode (swimming)

export function swimStrokeAdvance(
  lastSide: 'left' | 'right' | null,
  side: 'left' | 'right',
  progress: number,
  flipTurnReady: boolean,
  isFlipAction = false,
): { gain: number; alternated: boolean; flipTurnBonus: boolean; points: number; feedback: string } {
  if (isFlipAction && flipTurnReady && progress >= 0.42 && progress <= 0.62) {
    return {
      gain: 0.12,
      alternated: true,
      flipTurnBonus: true,
      points: 4,
      feedback: '🔄 BẬT TƯỜNG 25M! +4',
    }
  }
  const alternated = lastSide === null || lastSide !== side
  if (alternated) {
    return {
      gain: 0.052,
      alternated: true,
      flipTurnBonus: false,
      points: 2,
      feedback: side === 'left' ? '⬅ TAY TRÁI! +2' : 'TAY PHẢI ➡ +2',
    }
  }
  return {
    gain: 0.024,
    alternated: false,
    flipTurnBonus: false,
    points: 1,
    feedback: 'ĐỔI TAY! +1',
  }
}

// -------------------------------------------------- shoot trajectory & keeper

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

export function keeperX(tSec: number, goalCenterX: number, goalRadius: number, speed = 0.55): number {
  const sway = Math.sin(tSec * speed * Math.PI * 2) * goalRadius * 0.62
  return Math.max(0.08, Math.min(0.92, goalCenterX + sway))
}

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

export function calculateSoccerVelocity(dx: number, dy: number, dtMs: number): SoccerShotVelocity | null {
  if (!(dy < -MIN_UPWARD_SWIPE_PX)) return null
  const dt = Math.max(dtMs, 45)
  const speed = Math.hypot(dx, dy) / dt
  const power = Math.max(0.35, Math.min(1.35, speed / 1.45))
  const flightT = 0.72 / Math.max(0.65, Math.min(1.25, power))
  const vz = (SOCCER_GOAL_Z - SOCCER_START.z) / flightT
  const lean = Math.max(-1.15, Math.min(1.15, dx / Math.max(Math.abs(dy), 1)))
  const targetXVal = lean * (SOCCER_GOAL_HALF_W * 0.96)
  const vx = (targetXVal - SOCCER_START.x) / flightT
  const targetY = Math.max(0.24, Math.min(SOCCER_GOAL_HEIGHT * 1.05, 0.25 + (power - 0.35) * 1.15))
  const vy = (targetY - SOCCER_START.y - 0.5 * SOCCER_GRAVITY * flightT * flightT) / flightT
  const spinY = -lean * 4.5
  return { vx, vy, vz, spinY }
}

export function isSoccerInGoal(ballPos: { x: number; y: number; z: number }): boolean {
  return (
    ballPos.z <= SOCCER_GOAL_Z &&
    Math.abs(ballPos.x) <= SOCCER_GOAL_HALF_W - 0.14 &&
    ballPos.y >= 0.1 &&
    ballPos.y <= SOCCER_GOAL_HEIGHT - 0.14
  )
}

export function soccerKeeperWorldX(tSec: number, speed = 1.45): number {
  return Math.sin(tSec * speed) * (SOCCER_GOAL_HALF_W * 0.62)
}

// -------------------------------------- archery bowstring & high jump visuals

export interface ArcheryDrawState {
  tension: number
  aim: Point
  angle: number
  isPullDown: boolean
}

export function archeryDrawState(dx: number, dy: number): ArcheryDrawState {
  const isPullDown = dy >= 0
  const pullMag = Math.abs(dy)
  const tension = Math.max(0, Math.min(1, pullMag / 135))
  const rawLean = isPullDown
    ? -dx / Math.max(110, pullMag * 0.85)
    : dx / Math.max(80, pullMag)
  const lean = Math.max(-1, Math.min(1, rawLean))
  const aimX = Math.max(0.08, Math.min(0.92, 0.5 + lean * 0.42))
  const aimY = Math.max(0.12, Math.min(0.85, 0.86 - tension * 0.75))
  const angle = lean * 0.48
  return { tension, aim: { x: aimX, y: aimY }, angle, isPullDown }
}

export function archeryLandingFromGesture(dx: number, dy: number, dtMs: number): Point | null {
  if (dy >= MIN_UPWARD_SWIPE_PX) {
    const state = archeryDrawState(dx, dy)
    if (state.tension < 0.14) return null
    return state.aim
  }
  return landingFromSwipe(dx, dy, dtMs)
}

export interface HighJumpTakeoffFrame {
  x: number
  y: number
  rotation: number
  arch: number
  knockedOff: boolean
  barDrop: number
  barTilt: number
}

export function highJumpTakeoffFrame(progress: number, grade: TimingGrade): HighJumpTakeoffFrame {
  const u = Math.max(0, Math.min(1, progress))
  const cleared = grade !== 'miss'
  const x = 0.46 + u * 0.22
  const startY = 0.56
  const matY = 0.47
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

// Deprecated mash helpers kept as compatibility exports for any existing callers/tests.
export type MashState = 'running' | 'won' | 'lost'
export interface MashSnapshot { state: MashState; you: number; rival: number; secondsLeft: number }
export function mashSnapshot(taps: number, elapsedSec: number, goal: number, seconds: number, rivalPerSec: number): MashSnapshot {
  const you = Math.min(1, taps / goal)
  const rival = Math.min(1, (rivalPerSec * elapsedSec) / goal)
  const secondsLeft = Math.max(0, seconds - elapsedSec)
  let state: MashState = 'running'
  if (you >= 1) state = 'won'
  else if (rival >= 1) state = 'lost'
  else if (secondsLeft <= 0) state = you >= rival ? 'won' : 'lost'
  return { state, you, rival, secondsLeft }
}
export function mashScore(snapshot: MashSnapshot): number {
  return snapshot.state === 'won' ? 100 + Math.round(snapshot.secondsLeft * 10) : Math.round(snapshot.you * 50)
}

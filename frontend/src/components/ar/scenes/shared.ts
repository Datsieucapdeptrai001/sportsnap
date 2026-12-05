import type { TimingGrade } from '../../../lib/interactive-ar/games'

export interface RoundRecord {
  points: number
  hit: boolean
  grade?: TimingGrade
}

export interface PinnedArrow {
  dxNorm: number
  dyNorm: number
  points: number
}

export interface ActionAnim {
  grade: TimingGrade
  at: number
  points: number
  pos: number
  barHeight?: number
}

export interface SwipeTrace {
  x: number
  y: number
  t: number
  curX: number
  curY: number
}

export interface ShotFlight {
  landing: { x: number; y: number }
  start: number
  slope?: number
  wind?: number
}

export const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'
export const TEXT_FONT = 'system-ui,-apple-system,"Segoe UI",sans-serif'

export function drawEmoji(
  ctx: CanvasRenderingContext2D,
  ch: string,
  x: number,
  y: number,
  size: number,
  rotation = 0,
  flipX = false,
): void {
  ctx.save()
  ctx.translate(x, y)
  if (rotation !== 0) ctx.rotate(rotation)
  if (flipX) ctx.scale(-1, 1)
  ctx.font = `${Math.round(size)}px ${EMOJI_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(ch, 0, 0)
  ctx.restore()
}

export function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color = '#ffffff',
  align: CanvasTextAlign = 'center',
  outline = true,
): void {
  ctx.save()
  ctx.font = `700 ${Math.round(size)}px ${TEXT_FONT}`
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  if (outline) {
    ctx.strokeStyle = 'rgba(2,6,23,0.78)'
    ctx.lineWidth = Math.max(2.5, size * 0.18)
    ctx.lineJoin = 'round'
    ctx.strokeText(text, x, y)
  }
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
  ctx.restore()
}

/**
 * Top 8-slot round tracker bar showing hit/miss status and points per attempt.
 */
export function drawRoundStrip(
  ctx: CanvasRenderingContext2D,
  width: number,
  totalSlots: number,
  history: readonly RoundRecord[],
): void {
  const slotW = Math.min(30, (width - 36) / totalSlots - 4)
  const slotH = 19
  const gap = 4
  const totalW = totalSlots * slotW + (totalSlots - 1) * gap
  const startX = (width - totalW) / 2
  const y = 76

  ctx.save()
  for (let i = 0; i < totalSlots; i += 1) {
    const x = startX + i * (slotW + gap)
    const rec = history[i]
    ctx.beginPath()
    ctx.roundRect(x, y, slotW, slotH, 5)
    if (!rec) {
      ctx.fillStyle = 'rgba(15,23,42,0.55)'
      ctx.strokeStyle = 'rgba(255,255,255,0.24)'
    } else if (rec.hit) {
      ctx.fillStyle = rec.points >= 4 || rec.grade === 'perfect' ? 'rgba(234,179,8,0.88)' : 'rgba(16,185,129,0.85)'
      ctx.strokeStyle = '#fef08a'
    } else {
      ctx.fillStyle = 'rgba(239,68,68,0.75)'
      ctx.strokeStyle = 'rgba(252,165,165,0.8)'
    }
    ctx.fill()
    ctx.lineWidth = 1.4
    ctx.stroke()

    const txt = !rec ? `${i + 1}` : rec.hit ? `+${rec.points}` : '✕'
    drawText(ctx, txt, x + slotW / 2, y + slotH / 2 + 0.5, 10.5, !rec ? 'rgba(255,255,255,0.55)' : '#ffffff', 'center', false)
  }
  ctx.restore()
}

export function drawVectorArrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  length: number,
  angle = 0,
  scale = 1,
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(scale, scale)

  ctx.strokeStyle = '#fde68a'
  ctx.lineWidth = 3.2
  ctx.beginPath()
  ctx.moveTo(0, length * 0.5)
  ctx.lineTo(0, -length * 0.5)
  ctx.stroke()

  ctx.fillStyle = '#e2e8f0'
  ctx.beginPath()
  ctx.moveTo(0, -length * 0.5 - 10)
  ctx.lineTo(-5.5, -length * 0.5 + 3)
  ctx.lineTo(5.5, -length * 0.5 + 3)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#ef4444'
  ctx.beginPath()
  ctx.moveTo(0, length * 0.5 - 12)
  ctx.lineTo(-8, length * 0.5 + 4)
  ctx.lineTo(0, length * 0.5)
  ctx.lineTo(8, length * 0.5 + 4)
  ctx.closePath()
  ctx.fill()

  ctx.restore()
}

export function drawArticulatedAthlete(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  rotation: number,
  arch: number,
  runPhase: number,
  jerseyColor = '#10b981',
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rotation)
  ctx.scale(scale, scale)

  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  ctx.strokeStyle = jerseyColor
  ctx.lineWidth = 9
  ctx.beginPath()
  ctx.moveTo(0, -16)
  ctx.quadraticCurveTo(arch * 16, 0, 0, 14)
  ctx.stroke()

  ctx.fillStyle = '#fde68a'
  ctx.beginPath()
  ctx.arc(-arch * 4, -25, 8, 0, Math.PI * 2)
  ctx.fill()

  const armSwing = arch > 0.2 ? -2.3 : Math.sin(runPhase) * 0.85
  ctx.strokeStyle = '#fde68a'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(0, -12)
  ctx.lineTo(Math.sin(armSwing) * 18, -12 + Math.cos(armSwing) * 18)
  ctx.moveTo(0, -12)
  ctx.lineTo(-Math.sin(armSwing) * 16, -12 + Math.cos(-armSwing) * 16)
  ctx.stroke()

  const legSwing = arch > 0.2 ? 0.65 : Math.sin(runPhase) * 0.95
  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = 5.5
  ctx.beginPath()
  ctx.moveTo(0, 14)
  ctx.lineTo(Math.sin(legSwing) * 20, 14 + Math.cos(legSwing) * 22)
  ctx.moveTo(0, 14)
  ctx.lineTo(-Math.sin(legSwing) * 20, 14 + Math.cos(-legSwing) * 22)
  ctx.stroke()

  ctx.restore()
}

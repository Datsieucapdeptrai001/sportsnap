import {
  SHOOT_FLIGHT_MS,
  TARGET_Y,
  aimArcPoints,
  archeryDrawState,
  highJumpBarHeight,
  highJumpTakeoffFrame,
  keeperX,
  type MashSnapshot,
  type Point,
  type SportGameConfig,
  type TimingGrade,
} from '../../lib/interactive-ar/games'

export interface RoundRecord {
  points: number
  hit: boolean
  grade?: TimingGrade
}

export interface PinnedArrow {
  /** Offset from target center as a fraction of target radius (-1..1). */
  dxNorm: number
  dyNorm: number
  points: number
}

export interface ActionAnim {
  grade: TimingGrade
  at: number
  points: number
  pos: number
}

export interface SwipeTrace {
  x: number
  y: number
  t: number
  curX: number
  curY: number
}

export interface ShotFlight {
  landing: Point
  start: number
}

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'
const TEXT_FONT = 'system-ui,-apple-system,"Segoe UI",sans-serif'

export function drawEmoji(
  ctx: CanvasRenderingContext2D,
  ch: string,
  x: number,
  y: number,
  size: number,
  rotation = 0,
): void {
  ctx.save()
  ctx.translate(x, y)
  if (rotation !== 0) ctx.rotate(rotation)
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
    ctx.strokeStyle = 'rgba(2,6,23,0.75)'
    ctx.lineWidth = Math.max(2.5, size * 0.18)
    ctx.lineJoin = 'round'
    ctx.strokeText(text, x, y)
  }
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
  ctx.restore()
}

/**
 * TikTok Filter signature top round strip: 8 attempt slots showing per-round points or hit/miss status.
 */
export function drawTikTokRoundStrip(
  ctx: CanvasRenderingContext2D,
  width: number,
  totalSlots: number,
  history: readonly RoundRecord[],
): void {
  const slotW = Math.min(34, (width - 40) / totalSlots - 4)
  const slotH = 22
  const gap = 4
  const totalW = totalSlots * slotW + (totalSlots - 1) * gap
  const startX = (width - totalW) / 2
  const y = 84

  ctx.save()
  for (let i = 0; i < totalSlots; i += 1) {
    const x = startX + i * (slotW + gap)
    const rec = history[i]
    ctx.beginPath()
    ctx.roundRect(x, y, slotW, slotH, 6)
    if (!rec) {
      ctx.fillStyle = 'rgba(15,23,42,0.55)'
      ctx.strokeStyle = 'rgba(255,255,255,0.24)'
    } else if (rec.hit) {
      ctx.fillStyle = rec.points >= 9 || rec.grade === 'perfect' ? 'rgba(234,179,8,0.88)' : 'rgba(16,185,129,0.85)'
      ctx.strokeStyle = '#fef08a'
    } else {
      ctx.fillStyle = 'rgba(239,68,68,0.75)'
      ctx.strokeStyle = 'rgba(252,165,165,0.8)'
    }
    ctx.fill()
    ctx.lineWidth = 1.4
    ctx.stroke()

    const txt = !rec ? `${i + 1}` : rec.hit ? `+${rec.points}` : '✕'
    drawText(ctx, txt, x + slotW / 2, y + slotH / 2 + 0.5, 11, !rec ? 'rgba(255,255,255,0.55)' : '#ffffff', 'center', false)
  }
  ctx.restore()
}

/**
 * Draws a vector arrow (wooden shaft, steel point, 3 fletching feathers) at (x, y) oriented by angle.
 */
function drawVectorArrow(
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

  // Shaft
  ctx.strokeStyle = '#fde68a'
  ctx.lineWidth = 3.2
  ctx.beginPath()
  ctx.moveTo(0, length * 0.5)
  ctx.lineTo(0, -length * 0.5)
  ctx.stroke()

  // Steel arrowhead
  ctx.fillStyle = '#e2e8f0'
  ctx.beginPath()
  ctx.moveTo(0, -length * 0.5 - 10)
  ctx.lineTo(-5.5, -length * 0.5 + 3)
  ctx.lineTo(5.5, -length * 0.5 + 3)
  ctx.closePath()
  ctx.fill()

  // Red & white fletching feathers at tail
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

/**
 * Sport 1: ARCHERY ("Pull it long" & "97.40 Target Filter")
 * Recurve bow at bottom foreground with bending limbs, V-stretched bowstring, laser sight on 5-color target,
 * and pinned arrows embedded in the moving bullseye.
 */
export function drawArcheryScene(
  ctx: CanvasRenderingContext2D,
  cfg: SportGameConfig,
  width: number,
  height: number,
  now: number,
  swipe: SwipeTrace | null,
  shot: ShotFlight | null,
  pinnedArrows: readonly PinnedArrow[],
  txNorm: number,
  playing: boolean,
  left: number,
): void {
  const r = (cfg.targetRadius ?? 0.18) * width
  const tx = txNorm * width
  const ty = TARGET_Y * height

  // Wooden tripod stand behind target
  ctx.save()
  ctx.strokeStyle = '#92400e'
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(tx - r * 0.6, ty + r * 1.35)
  ctx.lineTo(tx, ty - r * 0.2)
  ctx.lineTo(tx + r * 0.6, ty + r * 1.35)
  ctx.stroke()

  // 5-color Olympic archery target (White, Black, Blue, Red, Gold)
  const rings: Array<[number, string, string]> = [
    [1.0, '#f8fafc', '#94a3b8'],
    [0.8, '#1e293b', '#475569'],
    [0.6, '#0284c7', '#38bdf8'],
    [0.4, '#dc2626', '#fca5a5'],
    [0.2, '#facc15', '#fef08a'],
  ]
  for (const [frac, fill, stroke] of rings) {
    ctx.beginPath()
    ctx.arc(tx, ty, r * frac, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.strokeStyle = stroke
    ctx.lineWidth = 1.5
    ctx.stroke()
  }

  // Pinned arrows from previous shots in this game
  for (const pin of pinnedArrows) {
    const px = tx + pin.dxNorm * r
    const py = ty + pin.dyNorm * r
    ctx.save()
    ctx.fillStyle = 'rgba(0,0,0,0.45)'
    ctx.beginPath()
    ctx.arc(px, py, 3.5, 0, Math.PI * 2)
    ctx.fill()
    drawVectorArrow(ctx, px, py + 11, 22, 0.18, 0.72)
    ctx.restore()
  }

  const bowX = width * 0.5
  const bowY = height * 0.84
  const bowSpan = Math.min(width * 0.36, 152)

  const draw = swipe
    ? archeryDrawState(swipe.curX - swipe.x, swipe.curY - swipe.y)
    : { tension: 0, aim: { x: 0.5, y: TARGET_Y }, angle: 0, isPullDown: true }

  // Live laser sight ring on the target while pulling bowstring
  if (swipe && playing && !shot) {
    const swayX = Math.sin(now * 0.007) * 5 * (1 - draw.tension * 0.5)
    const swayY = Math.cos(now * 0.009) * 4 * (1 - draw.tension * 0.5)
    const ax = draw.aim.x * width + swayX
    const ay = draw.aim.y * height + swayY

    // Dotted trajectory line from bow to sight
    ctx.strokeStyle = 'rgba(52,211,153,0.65)'
    ctx.lineWidth = 2
    ctx.setLineDash([5, 5])
    ctx.beginPath()
    ctx.moveTo(bowX, bowY - 18)
    ctx.lineTo(ax, ay)
    ctx.stroke()
    ctx.setLineDash([])

    // Glowing reticle on target
    ctx.strokeStyle = draw.tension >= 0.55 ? '#fde047' : '#34d399'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(ax, ay, 14 - draw.tension * 4, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(ax - 18, ay); ctx.lineTo(ax + 18, ay)
    ctx.moveTo(ax, ay - 18); ctx.lineTo(ax, ay + 18)
    ctx.stroke()

    // Tension power badge next to bow
    const pct = Math.round(draw.tension * 100)
    drawText(ctx, `LỰC KÉO: ${pct}%`, bowX, bowY + 56, 13, pct >= 60 ? '#fde047' : '#34d399')
  }

  // Recurve bow in bottom foreground
  ctx.save()
  ctx.translate(bowX, bowY)
  ctx.rotate(draw.angle)

  const bend = 16 + draw.tension * 24
  const pullPx = 12 + draw.tension * 48

  // Bow grip & curved limbs
  ctx.strokeStyle = '#d97706'
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-bowSpan / 2, bend)
  ctx.quadraticCurveTo(-bowSpan * 0.22, -26, 0, -18)
  ctx.quadraticCurveTo(bowSpan * 0.22, -26, bowSpan / 2, bend)
  ctx.stroke()

  // Center riser handle
  ctx.strokeStyle = '#38bdf8'
  ctx.lineWidth = 9
  ctx.beginPath()
  ctx.moveTo(-16, -19)
  ctx.lineTo(16, -19)
  ctx.stroke()

  // Elastic bowstring (V-shape when drawn)
  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = 2.2
  ctx.beginPath()
  ctx.moveTo(-bowSpan / 2, bend)
  ctx.lineTo(0, bend + pullPx - 12)
  ctx.lineTo(bowSpan / 2, bend)
  ctx.stroke()

  // Nocked arrow on bow when not currently flying
  if (!shot && playing && left > 0) {
    drawVectorArrow(ctx, 0, pullPx - 16, 68, 0, 1)
  }
  ctx.restore()

  // Flying arrow in 2.5D perspective
  if (shot) {
    const u = Math.min(1, (now - shot.start) / SHOOT_FLIGHT_MS)
    const lx = shot.landing.x * width
    const ly = shot.landing.y * height
    const x = bowX + (lx - bowX) * u
    const groundY = bowY + (ly - bowY) * u
    const arcLift = Math.sin(Math.PI * u) * height * 0.12
    const y = groundY - arcLift
    const flightAngle = Math.atan2(lx - bowX, -(bowY - ly)) * 0.45
    const scale = 1 - u * 0.48
    drawVectorArrow(ctx, x, y, 64, flightAngle, scale)
  } else if (playing && left > 0 && !swipe) {
    drawText(ctx, '⬇ Kéo dây cung xuống (hoặc vuốt lên) để ngắm & thả bắn', bowX, bowY - 64, 13, '#fde047')
  }

  ctx.restore()
}

/**
 * Helper to draw an articulated vector athlete for High Jump & Gymnastics.
 */
function drawArticulatedAthlete(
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

  // Torso (curves backward when arch > 0 for Fosbury Flop)
  ctx.strokeStyle = jerseyColor
  ctx.lineWidth = 9
  ctx.beginPath()
  ctx.moveTo(0, -16)
  ctx.quadraticCurveTo(arch * 16, 0, 0, 14)
  ctx.stroke()

  // Head
  ctx.fillStyle = '#fde68a'
  ctx.beginPath()
  ctx.arc(-arch * 4, -25, 8, 0, Math.PI * 2)
  ctx.fill()

  // Arms
  const armSwing = arch > 0.2 ? -2.3 : Math.sin(runPhase) * 0.85
  ctx.strokeStyle = '#fde68a'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(0, -12)
  ctx.lineTo(Math.sin(armSwing) * 18, -12 + Math.cos(armSwing) * 18)
  ctx.moveTo(0, -12)
  ctx.lineTo(-Math.sin(armSwing) * 16, -12 + Math.cos(-armSwing) * 16)
  ctx.stroke()

  // Legs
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

/**
 * Sport 2: HIGH JUMP ("Jumper" & "Olympic High Jump Fosbury Flop Filter")
 * 2.5D blue foam landing mat, uprights, red-white crossbar, J-curve approach track,
 * and articulated athlete who runs the approach and leaps over the bar (or knocks it off on miss).
 */
export function drawHighJumpScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  now: number,
  streak: number,
  markerPosNorm: number,
  action: ActionAnim | null,
): void {
  const barY = height * 0.41
  const matX = width * 0.2
  const matW = width * 0.6
  const matH = height * 0.14

  ctx.save()

  // 2.5D Blue Olympic foam landing mat behind the uprights
  ctx.fillStyle = '#0369a1'
  ctx.strokeStyle = '#38bdf8'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.roundRect(matX, barY + 6, matW, matH, 12)
  ctx.fill()
  ctx.stroke()

  // Mat top cushion grid lines
  ctx.fillStyle = '#0284c7'
  ctx.beginPath()
  ctx.roundRect(matX + 8, barY + 12, matW - 16, matH * 0.58, 8)
  ctx.fill()
  drawText(ctx, 'OLYMPIC HIGH JUMP', width * 0.5, barY + matH * 0.45, 11, 'rgba(255,255,255,0.6)', 'center', false)

  // Curved J-approach dashed footsteps on track
  ctx.strokeStyle = 'rgba(253,224,71,0.45)'
  ctx.lineWidth = 2.5
  ctx.setLineDash([6, 6])
  ctx.beginPath()
  ctx.moveTo(width * 0.16, height * 0.58)
  ctx.quadraticCurveTo(width * 0.28, height * 0.57, width * 0.42, barY + 34)
  ctx.stroke()
  ctx.setLineDash([])

  // Left and right aluminum uprights
  const leftPostX = width * 0.23
  const rightPostX = width * 0.77
  ctx.strokeStyle = '#cbd5e1'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(leftPostX, barY + matH + 10)
  ctx.lineTo(leftPostX, barY - 26)
  ctx.moveTo(rightPostX, barY + matH + 10)
  ctx.lineTo(rightPostX, barY - 26)
  ctx.stroke()

  // Compute jump animation state (if player just tapped within the last 700ms)
  const animActive = action !== null && now - action.at < 700
  const animProgress = animActive && action ? (now - action.at) / 700 : 0
  const jumpFrame = animActive && action ? highJumpTakeoffFrame(animProgress, action.grade) : null

  // Draw athlete BEFORE crossbar if behind it, or AFTER crossbar if soaring over it
  const drawCrossbar = () => {
    ctx.save()
    const dropPx = (jumpFrame?.barDrop ?? 0) * height
    const tilt = jumpFrame?.barTilt ?? 0
    const wobble = animActive && action?.grade === 'good' ? Math.sin(now * 0.08) * 3 : 0
    ctx.translate(width * 0.5, barY + dropPx + wobble)
    ctx.rotate(tilt)

    // Red-white striped crossbar
    ctx.strokeStyle = '#ef4444'
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.moveTo(-width * 0.28, 0)
    ctx.lineTo(width * 0.28, 0)
    ctx.stroke()

    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 5
    ctx.setLineDash([12, 16])
    ctx.beginPath()
    ctx.moveTo(-width * 0.28, 0)
    ctx.lineTo(width * 0.28, 0)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.restore()
  }

  // Digital stadium height board at top of uprights
  const barMeters = highJumpBarHeight(streak).toFixed(2)
  ctx.fillStyle = 'rgba(2,6,23,0.82)'
  ctx.strokeStyle = '#fde047'
  ctx.lineWidth = 1.8
  ctx.beginPath()
  ctx.roundRect(width * 0.5 - 74, barY - 54, 148, 28, 8)
  ctx.fill()
  ctx.stroke()
  drawText(ctx, `MỨC XÀ: ${barMeters} m`, width * 0.5, barY - 40, 14, '#fde047')

  if (jumpFrame) {
    // Active jump animation: Fosbury Flop over bar or crashing into bar
    if (jumpFrame.knockedOff) {
      drawArticulatedAthlete(
        ctx,
        jumpFrame.x * width,
        jumpFrame.y * height,
        1.15,
        jumpFrame.rotation,
        jumpFrame.arch,
        now * 0.02,
        '#ef4444',
      )
      drawCrossbar()
    } else {
      drawCrossbar()
      // Shadow on mat
      ctx.fillStyle = 'rgba(0,0,0,0.28)'
      ctx.beginPath()
      ctx.ellipse(jumpFrame.x * width, barY + 26, 20, 7, 0, 0, Math.PI * 2)
      ctx.fill()
      drawArticulatedAthlete(
        ctx,
        jumpFrame.x * width,
        jumpFrame.y * height,
        1.22,
        jumpFrame.rotation,
        jumpFrame.arch,
        0,
        '#34d399',
      )
    }
  } else {
    // Approach run along the J-curve synchronized with the timing marker
    drawCrossbar()
    const runU = markerPosNorm
    const runX = width * (0.16 + runU * 0.28)
    const runY = height * 0.57 - Math.pow(runU, 1.5) * (height * 0.57 - (barY + 30))
    const bounce = Math.abs(Math.sin(now * 0.018)) * 8
    drawArticulatedAthlete(ctx, runX, runY - bounce, 0.95 + runU * 0.2, 0.08, 0, now * 0.022, '#38bdf8')
  }

  ctx.restore()
}

/**
 * Renders the foreground weapon/equipment and 2.5D arena details for the other 6 `shoot` sports:
 * american football, golf, hockey, field hockey, polo, volleyball.
 */
export function drawShootSportForeground(
  ctx: CanvasRenderingContext2D,
  sport: string,
  cfg: SportGameConfig,
  width: number,
  height: number,
  now: number,
  swipe: SwipeTrace | null,
  shot: ShotFlight | null,
  txNorm: number,
  hasKeeper: boolean,
  playing: boolean,
  left: number,
  reduced: boolean,
): void {
  const radiusNorm = cfg.targetRadius ?? 0.18
  const r = radiusNorm * width
  const tx = txNorm * width
  const ty = TARGET_Y * height
  const sx = width * 0.5
  const sy = height * 0.86
  const bob = reduced ? 0 : Math.sin(now * 0.005) * 5

  // Sport-specific 2.5D court/target enhancements
  if (sport === 'volleyball') {
    // High volleyball net across center with red-white side antennas
    const netY = ty + r * 0.95
    ctx.save()
    ctx.fillStyle = 'rgba(255,255,255,0.16)'
    ctx.fillRect(width * 0.1, netY, width * 0.8, 34)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(width * 0.1, netY)
    ctx.lineTo(width * 0.9, netY)
    ctx.stroke()
    // Red-white antennas
    ctx.strokeStyle = '#ef4444'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(width * 0.12, netY - 26); ctx.lineTo(width * 0.12, netY + 34)
    ctx.moveTo(width * 0.88, netY - 26); ctx.lineTo(width * 0.88, netY + 34)
    ctx.stroke()
    // Opponent blocker hands moving along net
    const bx = keeperX(now / 1000, txNorm, radiusNorm, 0.7) * width
    drawEmoji(ctx, '🙌', bx, netY - 8, 38)
    ctx.restore()
  } else if (sport === 'golf') {
    // Contoured green fairway + sand bunker on left/right + wind indicator
    ctx.save()
    ctx.fillStyle = 'rgba(22,163,74,0.28)'
    ctx.beginPath()
    ctx.ellipse(tx, ty + 10, r * 2.1, r * 0.95, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(253,224,71,0.35)'
    ctx.beginPath()
    ctx.ellipse(tx - r * 1.45, ty + 18, r * 0.55, r * 0.25, 0.2, 0, Math.PI * 2)
    ctx.fill()
    drawText(ctx, '🌬️ GIÓ: ↗ 3.2 m/s · PAR 3', width * 0.5, height * 0.19, 12, '#86efac')
    ctx.restore()
  } else if (sport === 'american football') {
    // Wind flags on top of yellow Y-uprights
    const flagWave = Math.sin(now * 0.01) * 8
    ctx.save()
    ctx.fillStyle = '#ef4444'
    ctx.beginPath()
    ctx.moveTo(tx - r, ty - r * 1.1)
    ctx.lineTo(tx - r + 18, ty - r * 1.1 + 5 + flagWave * 0.3)
    ctx.lineTo(tx - r, ty - r * 1.1 + 10)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(tx + r, ty - r * 1.1)
    ctx.lineTo(tx + r + 18, ty - r * 1.1 + 5 + flagWave * 0.3)
    ctx.lineTo(tx + r, ty - r * 1.1 + 10)
    ctx.fill()
    ctx.restore()
  } else if (sport === 'hockey') {
    // Red & Blue ice hockey faceoff markings and blue Goal Crease D-zone
    ctx.save()
    ctx.fillStyle = 'rgba(56,189,248,0.25)'
    ctx.beginPath()
    ctx.arc(tx, ty + r * 0.6, r * 0.7, Math.PI, 0)
    ctx.fill()
    ctx.strokeStyle = 'rgba(239,68,68,0.45)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(width * 0.24, height * 0.54, 28, 0, Math.PI * 2)
    ctx.arc(width * 0.76, height * 0.54, 28, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  } else if (sport === 'field hockey') {
    // 14.63m D-Shooting Circle & TikTok "SHOOT-OUT 8s 1v1" badge
    ctx.save()
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'
    ctx.lineWidth = 2.5
    ctx.setLineDash([8, 6])
    ctx.beginPath()
    ctx.arc(tx, ty + r * 0.5, r * 1.65, 0, Math.PI)
    ctx.stroke()
    ctx.setLineDash([])
    drawText(ctx, 'SHOOT-OUT · 1 ON 1 (VÒNG D 14.63m)', width * 0.5, height * 0.19, 11.5, '#fde047')
    ctx.restore()
  } else if (sport === 'polo') {
    // Horse ears & mane silhouette bobbing at bottom center (POV horseback)
    const gallop = reduced ? 0 : Math.sin(now * 0.014) * 7
    ctx.save()
    ctx.fillStyle = '#451a03'
    ctx.beginPath()
    ctx.moveTo(width * 0.18, height)
    ctx.quadraticCurveTo(width * 0.25, height * 0.85 + gallop, width * 0.34, height)
    ctx.fill()
    drawEmoji(ctx, '🐴', width * 0.26, height * 0.91 + gallop, 48)
    ctx.restore()
  }

  if (hasKeeper) {
    const kx = keeperX(now / 1000, txNorm, radiusNorm) * width
    drawEmoji(ctx, '🧤', kx, ty + r * 0.18, Math.min(width * 0.095, 42))
  }

  // Live aim arc dots while dragging/swiping
  if (swipe && playing && !shot) {
    const dx = swipe.curX - swipe.x
    const dy = swipe.curY - swipe.y
    const dt = Math.max(now - swipe.t, 45)
    const dots = aimArcPoints(dx, dy, dt, 8)
    ctx.save()
    dots.forEach((pt, idx) => {
      const frac = (idx + 1) / dots.length
      ctx.beginPath()
      ctx.arc(pt.x * width, pt.y * height, Math.max(2.5, 6 * (1 - frac * 0.5)), 0, Math.PI * 2)
      ctx.fillStyle = idx === dots.length - 1 ? 'rgba(253,224,71,0.95)' : `rgba(52,211,153,${0.88 - frac * 0.45})`
      ctx.fill()
    })
    ctx.restore()
  }

  const size = Math.min(width * 0.13, 70)

  // Foreground striking weapon (Golf putter, Hockey stick, Polo mallet, Volleyball spike hand, Football tee)
  const swingAngle = shot
    ? -0.65 * Math.max(0, 1 - (now - shot.start) / 220)
    : swipe
      ? 0.35
      : 0

  if (sport === 'golf') {
    drawEmoji(ctx, '🏌️', sx - 36, sy - 6, 46, swingAngle)
  } else if (sport === 'hockey') {
    drawEmoji(ctx, '🏒', sx + 34, sy - 4, 52, swingAngle)
  } else if (sport === 'field hockey') {
    drawEmoji(ctx, '🏑', sx + 34, sy - 4, 52, swingAngle)
  } else if (sport === 'polo') {
    drawEmoji(ctx, '🏑', sx + 40, sy - 10, 56, swingAngle - 0.2)
  } else if (sport === 'volleyball') {
    drawEmoji(ctx, '✋', sx + 28, sy + 12, 42, swingAngle)
  } else if (sport === 'american football') {
    // Orange kicking tee under the football
    ctx.fillStyle = '#ea580c'
    ctx.beginPath()
    ctx.moveTo(sx - 16, sy + 24)
    ctx.lineTo(sx + 16, sy + 24)
    ctx.lineTo(sx + 9, sy + 12)
    ctx.lineTo(sx - 9, sy + 12)
    ctx.closePath()
    ctx.fill()
  }

  if (shot) {
    const u = Math.min(1, (now - shot.start) / SHOOT_FLIGHT_MS)
    const x = sx + (shot.landing.x * width - sx) * u
    const groundY = sy + (shot.landing.y * height - sy) * u
    const arcLift = Math.sin(Math.PI * u) * height * (sport === 'golf' ? 0.06 : 0.13)
    const y = groundY - arcLift

    // Ice / Turf motion trail
    if (sport === 'hockey' || sport === 'field hockey' || sport === 'volleyball') {
      ctx.save()
      ctx.strokeStyle = sport === 'hockey' ? 'rgba(186,230,253,0.75)' : 'rgba(253,224,71,0.65)'
      ctx.lineWidth = 6 * (1 - u * 0.5)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(sx, sy)
      ctx.lineTo(x, y)
      ctx.stroke()
      ctx.restore()
    }

    ctx.save()
    ctx.beginPath()
    ctx.ellipse(x, groundY + size * 0.2 * (1 - 0.5 * u), size * 0.32 * (1 - 0.5 * u), size * 0.1 * (1 - 0.5 * u), 0, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(0,0,0,0.35)'
    ctx.fill()
    ctx.restore()
    drawEmoji(ctx, cfg.prop, x, y, size * (1 - 0.52 * u), reduced ? 0 : u * Math.PI * 4)
  } else if (playing && left > 0) {
    drawEmoji(ctx, cfg.prop, sx, sy + bob, size)
    if (!swipe) {
      drawText(ctx, '⬆ Vuốt lên để nhắm & dứt điểm', sx, sy - size * 0.9, 13, 'rgba(255,255,255,0.9)')
    }
  }
}

/**
 * Renders the custom TikTok AR action scenes for the remaining 4 `timing` sports:
 * baseball, tennis, uneven bars, figure skating women.
 */
export function drawTimingSportAction(
  ctx: CanvasRenderingContext2D,
  sport: string,
  width: number,
  height: number,
  now: number,
  streak: number,
  markerPosNorm: number,
  zoneCenter: number,
  zoneWidth: number,
  action: ActionAnim | null,
): void {
  const animActive = action !== null && now - action.at < 700
  const animU = animActive && action ? (now - action.at) / 700 : 0
  const cx = width * 0.5
  const cy = height * 0.36

  ctx.save()

  if (sport === 'baseball') {
    // TikTok #baseballfilter: double concentric Strike Zone bullseye + incoming 3D baseball + distance counter
    const distFromZone = Math.abs(markerPosNorm - zoneCenter)
    const outerR = Math.min(width * 0.18, 72)
    const innerR = Math.max(14, outerR * (0.35 + distFromZone * 0.9))

    // Strike zone frame & concentric rings
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(cx, cy + 16, outerR, 0, Math.PI * 2)
    ctx.stroke()

    ctx.strokeStyle = distFromZone <= zoneWidth / 2 ? '#22c55e' : '#ef4444'
    ctx.lineWidth = 3.5
    ctx.beginPath()
    ctx.arc(cx, cy + 16, innerR, 0, Math.PI * 2)
    ctx.stroke()

    if (animActive && action) {
      if (action.grade !== 'miss') {
        // Home run ball soaring high into the sky + live ft / m distance counter
        const hitDistFt = Math.round((action.grade === 'perfect' ? 428 : 342) * Math.min(1, animU * 1.35))
        const hitDistM = Math.round(hitDistFt * 0.3048)
        const ballY = cy + 16 - animU * height * 0.26
        const ballX = cx + (action.grade === 'perfect' ? 1 : -1) * animU * width * 0.18
        drawEmoji(ctx, '⚾', ballX, ballY, Math.max(14, 48 * (1 - animU * 0.72)), animU * 10)
        drawText(
          ctx,
          `🚀 KHOẢNG CÁCH: ${hitDistFt} FT (${hitDistM} M)`,
          cx,
          height * 0.25,
          14,
          '#fde047',
        )
      } else {
        drawEmoji(ctx, '⚾', cx, cy + 28, 44)
      }
      // Swinging wooden bat
      drawEmoji(ctx, '🏏', cx + 44, cy + 48, 64, -1.2 + animU * 2.1)
    } else {
      // Baseball approaching from pitcher's mound (scales 18px -> 54px as marker nears zoneCenter)
      const closeness = 1 - Math.min(1, distFromZone / 0.5)
      const ballSize = 18 + closeness * 38
      const ballY = height * 0.22 + closeness * (cy + 16 - height * 0.22)
      drawEmoji(ctx, '⚾', cx, ballY, ballSize, now * 0.01)
      drawEmoji(ctx, '🏏', cx + 52, cy + 54, 60, 0.35)
    }
  } else if (sport === 'tennis') {
    // TikTok #tennisfilter: 2.5D court + net + center Rally Counter + swinging tennis racket
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(width * 0.14, cy + 6); ctx.lineTo(width * 0.86, cy + 6)
    ctx.stroke()
    drawText(ctx, `RALLY: ${streak} 🔥`, cx, height * 0.21, 16, '#fde047')

    const closeness = 1 - Math.min(1, Math.abs(markerPosNorm - zoneCenter) / 0.5)
    const ballX = animActive && action && action.grade !== 'miss'
      ? cx + (animU - 0.2) * width * 0.24
      : width * (0.25 + markerPosNorm * 0.5)
    const ballY = animActive && action && action.grade !== 'miss'
      ? cy + 44 - animU * height * 0.22
      : height * 0.25 + closeness * (cy + 40 - height * 0.25)
    const ballSize = animActive ? Math.max(18, 44 * (1 - animU * 0.5)) : 20 + closeness * 26

    drawEmoji(ctx, '🎾', ballX, ballY, ballSize, now * 0.012)
    const racketRot = animActive ? -0.9 + animU * 1.8 : 0.25
    drawEmoji(ctx, '🎾', cx + 46, cy + 56, 56, racketRot)
  } else if (sport === 'uneven bars') {
    // TikTok #unevenbars: Twin staggered horizontal bars + articulated gymnast 360 Giant Swing & Release flip
    const highBarX = width * 0.42
    const highBarY = height * 0.29
    const lowBarX = width * 0.64
    const lowBarY = height * 0.43

    // Steel uprights
    ctx.strokeStyle = '#94a3b8'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(highBarX, height * 0.54); ctx.lineTo(highBarX, highBarY)
    ctx.moveTo(lowBarX, height * 0.54); ctx.lineTo(lowBarX, lowBarY)
    ctx.stroke()

    // Bars
    ctx.fillStyle = '#fde68a'
    ctx.beginPath()
    ctx.arc(highBarX, highBarY, 6, 0, Math.PI * 2)
    ctx.arc(lowBarX, lowBarY, 6, 0, Math.PI * 2)
    ctx.fill()

    drawText(ctx, `FIG D-SCORE: ${(5.8 + streak * 0.2).toFixed(1)}`, cx, height * 0.2, 13, '#c4b5fd')

    if (animActive && action) {
      if (action.grade !== 'miss') {
        // Mid-air Tkatchev/Jaeger release flight from high bar to low bar!
        const gx = highBarX + (lowBarX - highBarX) * animU
        const gy = highBarY + (lowBarY - highBarY) * animU - Math.sin(Math.PI * animU) * 65
        drawArticulatedAthlete(ctx, gx, gy, 1.05, animU * Math.PI * 2.5, 0.7, 0, '#a855f7')
      } else {
        // Missed release: drops onto mat
        drawArticulatedAthlete(ctx, highBarX + 20, highBarY + animU * 95, 1.0, animU * 1.5, 0, 0, '#ef4444')
      }
    } else {
      // 360-degree Giant Swing rotation around the high bar synchronized with markerPosNorm
      const swingAngle = markerPosNorm * Math.PI * 2
      const radius = 34
      const gx = highBarX + Math.cos(swingAngle) * radius
      const gy = highBarY + Math.sin(swingAngle) * radius
      drawArticulatedAthlete(ctx, gx, gy, 1.0, swingAngle + Math.PI / 2, 0.2, 0, '#ec4899')
    }
  } else if (sport === 'figure skating women') {
    // TikTok #figureskating: ISU TES box + sparkling ice rink + Triple Axel 3.5x mid-air spin
    ctx.fillStyle = 'rgba(15,23,42,0.78)'
    ctx.strokeStyle = '#38bdf8'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.roundRect(width * 0.5 - 92, height * 0.18, 184, 26, 7)
    ctx.fill()
    ctx.stroke()
    drawText(ctx, `ISU TES: 3A Triple Axel · GOE +${Math.min(5, streak + 1)}`, cx, height * 0.18 + 13, 11.5, '#7dd3fc', 'center', false)

    // Ice rink ellipse
    ctx.strokeStyle = 'rgba(186,230,253,0.4)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.ellipse(cx, cy + 48, width * 0.32, 34, 0, 0, Math.PI * 2)
    ctx.stroke()

    if (animActive && action) {
      const lift = action.grade !== 'miss' ? Math.sin(Math.PI * animU) * 74 : 14
      const spinRot = action.grade !== 'miss' ? animU * Math.PI * 7 : 0.8
      // Sparkling ice ribbon spiral
      ctx.strokeStyle = 'rgba(125,211,252,0.8)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(cx, cy + 28 - lift * 0.5, 28 + animU * 20, 0, Math.PI * 1.5)
      ctx.stroke()
      drawEmoji(ctx, '⛸️', cx, cy + 32 - lift, 78, spinRot)
      if (action.grade !== 'miss') {
        drawText(ctx, '✨ 3.5x TRIPLE AXEL ✨', cx, cy - 52, 13, '#fde047')
      }
    } else {
      const glideX = width * (0.28 + markerPosNorm * 0.44)
      drawEmoji(ctx, '⛸️', glideX, cy + 32, 72)
    }
  }

  ctx.restore()
}

/**
 * Renders the custom TikTok AR arena for the 6 `mash` sports:
 * boxing, olympic wrestling, swimming, canoe slamon, roller derby, formula 1 racing.
 */
export function drawMashSportArena(
  ctx: CanvasRenderingContext2D,
  sport: string,
  cfg: SportGameConfig,
  width: number,
  height: number,
  now: number,
  startedAt: number,
  taps: number,
  lastTapAt: number,
  punchHand: 'left' | 'right',
  snap: MashSnapshot,
): void {
  const cx = width * 0.5
  const recentTap = now - lastTapAt < 160
  const tapPulse = recentTap ? 1 - (now - lastTapAt) / 160 : 0

  ctx.save()

  if (sport === 'boxing') {
    // TikTok #boxingfilter: 1v1 Opponent with K.O. Health Bar, Dizzy Stars, X-COMBO, and POV Left/Right Boxing Gloves
    const rivalHp = Math.max(0, 1 - snap.you)
    const shakeX = recentTap ? (punchHand === 'left' ? 7 : -7) * tapPulse : 0

    // Opponent K.O. Health Bar
    const barW = width * 0.66
    const barX = (width - barW) / 2
    const barY = height * 0.25
    ctx.fillStyle = 'rgba(0,0,0,0.6)'
    ctx.fillRect(barX, barY, barW, 15)
    ctx.fillStyle = rivalHp > 0.35 ? '#ef4444' : '#facc15'
    ctx.fillRect(barX, barY, barW * rivalHp, 15)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2
    ctx.strokeRect(barX, barY, barW, 15)
    drawText(ctx, `K.O. GAUGE · ĐỐI THỦ ${Math.round(rivalHp * 100)}%`, cx, barY - 12, 12, '#fde047')

    // Opponent boxer in center ring
    const oppX = cx + Math.sin(now * 0.005) * 22 + shakeX
    const oppY = height * 0.39
    drawEmoji(ctx, '🥊', oppX, oppY, 82)

    // Spinning dizzy stars around opponent head when combo >= 4
    if (taps >= 4) {
      for (let i = 0; i < 3; i += 1) {
        const a = now * 0.008 + (i * Math.PI * 2) / 3
        drawEmoji(ctx, '⭐', oppX + Math.cos(a) * 44, oppY - 42 + Math.sin(a) * 12, 20)
      }
      drawText(ctx, `X${taps} COMBO! 🔥`, cx, height * 0.51, 16, '#fde047')
    }

    // Impact flash
    if (recentTap) {
      drawText(ctx, punchHand === 'left' ? '💥 POW!' : '💥 BAM!', oppX + (punchHand === 'left' ? -24 : 24), oppY - 12, 20, '#fde047')
    }

    // Foreground POV Left & Right Red Boxing Gloves
    const leftThrust = recentTap && punchHand === 'left' ? tapPulse * 78 : 0
    const rightThrust = recentTap && punchHand === 'right' ? tapPulse * 78 : 0
    drawEmoji(ctx, '🥊', width * 0.31 + leftThrust * 0.25, height * 0.72 - leftThrust, 74 + leftThrust * 0.25, -0.35)
    drawEmoji(ctx, '🥊', width * 0.69 - rightThrust * 0.25, height * 0.72 - rightThrust, 74 + rightThrust * 0.25, 0.35)
  } else if (sport === 'olympic wrestling') {
    // TikTok #olympicwrestling: 9m Circular UWW Mat (Yellow center + Red Step-out Ring) + Push-out clash
    const matY = height * 0.43
    const matR = Math.min(width * 0.32, 118)

    ctx.beginPath()
    ctx.arc(cx, matY, matR, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(234,179,8,0.22)'
    ctx.fill()
    ctx.lineWidth = 12
    ctx.strokeStyle = 'rgba(239,68,68,0.75)'
    ctx.stroke()

    // Push balance: >0 pushes rival right toward red ring
    const netPush = (snap.you - snap.rival) * matR * 0.85
    if (recentTap) {
      ctx.strokeStyle = 'rgba(52,211,153,0.8)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(cx + netPush, matY, 24 + (1 - tapPulse) * 36, 0, Math.PI * 2)
      ctx.stroke()
    }
    drawEmoji(ctx, '🤼', cx + netPush, matY, 68)
    drawText(ctx, `UWW 9m MAT · ĐẨY RA VẠCH ĐỎ (STEP-OUT)`, cx, matY - matR - 22, 12, '#fde047')
  } else if (sport === 'formula 1 racing') {
    // TikTok #f1filter: 5-Red-Lights-Out Gantry + Scrolling Kerbs + 0-340 km/h Telemetry + DRS Flame
    const prepLeft = startedAt - now
    if (prepLeft > -450) {
      // 5 F1 Starting Lights Gantry
      const gantryW = 190
      const gx = cx - gantryW / 2
      const gy = height * 0.19
      ctx.fillStyle = 'rgba(2,6,23,0.88)'
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.roundRect(gx, gy, gantryW, 42, 10)
      ctx.fill()
      ctx.stroke()

      const litCount = prepLeft > 0 ? Math.min(5, Math.ceil(((700 - prepLeft) / 700) * 5)) : 5
      for (let i = 0; i < 5; i += 1) {
        ctx.beginPath()
        ctx.arc(gx + 25 + i * 35, gy + 21, 10, 0, Math.PI * 2)
        ctx.fillStyle = prepLeft <= 0 ? '#22c55e' : i < litCount ? '#ef4444' : '#334155'
        ctx.fill()
      }
      if (prepLeft <= 0) {
        drawText(ctx, '🟢 LIGHTS OUT AND AWAY WE GO!', cx, gy + 58, 13, '#4ade80')
      }
    }

    // Telemetry speedometer HUD
    const kmh = Math.min(344, Math.round(110 + snap.you * 234 + tapPulse * 18))
    const drsOn = snap.you >= snap.rival || recentTap
    ctx.fillStyle = 'rgba(2,6,23,0.82)'
    ctx.strokeStyle = drsOn ? '#22c55e' : '#94a3b8'
    ctx.lineWidth = 1.8
    ctx.beginPath()
    ctx.roundRect(cx - 105, height * 0.65, 210, 34, 10)
    ctx.fill()
    ctx.stroke()
    drawText(
      ctx,
      `🏎️ ${kmh} KM/H · ${drsOn ? 'DRS ACTIVE 🔥' : 'GEAR 7'}`,
      cx,
      height * 0.65 + 17,
      13.5,
      drsOn ? '#4ade80' : '#f8fafc',
      'center',
      false,
    )
  } else if (sport === 'swimming') {
    // TikTok #swimmingfilter: Translucent rippling water overlay + rising air bubbles + pool lane ropes
    ctx.fillStyle = 'rgba(14,116,144,0.22)'
    ctx.fillRect(0, height * 0.24, width, height * 0.44)

    for (let i = 0; i < 10; i += 1) {
      const bx = ((i * 97 + now * 0.03) % (width * 0.8)) + width * 0.1
      const by = height * 0.66 - (((now * 0.06 + i * 43) % 180) / 180) * (height * 0.4)
      ctx.beginPath()
      ctx.arc(bx, by, 3 + (i % 3) * 2, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(186,230,253,0.65)'
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
    if (recentTap) {
      drawEmoji(ctx, '💦', width * (0.1 + snap.you * 0.76), height * 0.34, 28)
    }
  } else if (sport === 'canoe slamon') {
    // TikTok #canoeslalom: Overhead Green (downstream) and Red (upstream) striped slalom gates
    const gates = [0.28, 0.5, 0.72]
    gates.forEach((gFrac, idx) => {
      const gx = width * (0.1 + gFrac * 0.8)
      const isRed = idx === 1
      ctx.strokeStyle = isRed ? '#ef4444' : '#22c55e'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(gx, height * 0.23); ctx.lineTo(gx, height * 0.39)
      ctx.stroke()
      drawText(ctx, isRed ? `CỔNG ${idx + 1} ↑` : `CỔNG ${idx + 1} ↓`, gx, height * 0.2, 10.5, isRed ? '#fca5a5' : '#86efac')
    })
  } else if (sport === 'roller derby') {
    // TikTok #rollerderby: Oval track rails + Star-helmet Jammer callout
    ctx.strokeStyle = 'rgba(244,114,182,0.35)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(width * 0.07, height * 0.24, width * 0.86, height * 0.42, 46)
    ctx.stroke()
    if (snap.you > snap.rival) {
      drawText(ctx, '⭐ LEAD JAMMER · STAR PASS!', cx, height * 0.21, 13, '#fde047')
    }
  }

  // Standard 2-lane progress race bar (kept crystal-clear for all 6 mash sports)
  const lanes = cfg.lanes ?? ['Bạn', 'Đối thủ']
  const x0 = width * 0.1
  const bw = width * 0.8
  const rows: Array<[string, number, string, string]> = [
    [lanes[0], snap.you, cfg.prop, '#22c55e'],
    [lanes[1], snap.rival, cfg.rivalIcon ?? cfg.prop, '#ef4444'],
  ]
  rows.forEach(([laneName, value, icon, color], i) => {
    const y = height * (sport === 'boxing' ? 0.58 + i * 0.08 : 0.35 + i * 0.19)
    drawText(ctx, laneName, x0, y - 16, 13, '#ffffff', 'left')
    ctx.fillStyle = 'rgba(0,0,0,0.48)'
    ctx.fillRect(x0, y, bw, 13)
    ctx.fillStyle = color
    ctx.fillRect(x0, y, bw * Math.max(0, Math.min(1, value)), 13)
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'
    ctx.lineWidth = 1.5
    ctx.strokeRect(x0, y, bw, 13)

    const px = x0 + value * bw
    if (sport === 'formula 1 racing' && i === 0 && recentTap) {
      drawEmoji(ctx, '🔥', px - 22, y - 10, 22)
    }
    drawEmoji(ctx, icon, px, y - 12, Math.min(width * 0.095, 42))
  })

  if (sport !== 'boxing') {
    ctx.strokeStyle = '#fde047'
    ctx.lineWidth = 3
    ctx.setLineDash([6, 6])
    ctx.beginPath()
    ctx.moveTo(x0 + bw, height * 0.24)
    ctx.lineTo(x0 + bw, height * 0.61)
    ctx.stroke()
    ctx.setLineDash([])
    drawText(ctx, '🏁', x0 + bw, height * 0.21, 18, '#ffffff', 'center', false)
  }

  ctx.restore()
}

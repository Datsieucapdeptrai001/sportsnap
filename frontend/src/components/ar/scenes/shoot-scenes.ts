import {
  SHOOT_FLIGHT_MS,
  TARGET_Y,
  aimArcPoints,
  archeryDrawState,
  archeryWindOffset,
  footballKickYardage,
  golfGreenSlope,
  golfPuttRoll,
  keeperX,
  landingFromSwipe,
  volleyballSetPos,
  type SportGameConfig,
  type TargetKind,
} from '../../../lib/interactive-ar/games'
import { drawEmoji, drawText, drawVectorArrow, type PinnedArrow, type ShotFlight, type SwipeTrace } from './shared'

function drawPaddedHockeyGoalie(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, fieldMode: boolean): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)

  // Leg pads
  ctx.fillStyle = fieldMode ? '#facc15' : '#e2e8f0'
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.roundRect(-14, 4, 11, 20, 4)
  ctx.roundRect(3, 4, 11, 20, 4)
  ctx.fill()
  ctx.stroke()

  // Padded chest protector
  ctx.fillStyle = fieldMode ? '#059669' : '#1d4ed8'
  ctx.beginPath()
  ctx.roundRect(-15, -14, 30, 20, 6)
  ctx.fill()
  ctx.stroke()

  // Goalie helmet & cage
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(0, -21, 9, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.strokeStyle = '#334155'
  ctx.beginPath()
  ctx.moveTo(-5, -20); ctx.lineTo(5, -20)
  ctx.moveTo(-4, -17); ctx.lineTo(4, -17)
  ctx.stroke()

  // Stick held across crease
  ctx.strokeStyle = '#92400e'
  ctx.lineWidth = 3.2
  ctx.beginPath()
  ctx.moveTo(12, -4)
  ctx.lineTo(22, 22)
  ctx.lineTo(6, 25)
  ctx.stroke()

  ctx.restore()
}

function drawSportTarget(
  ctx: CanvasRenderingContext2D,
  sport: string,
  kind: TargetKind,
  cx: number,
  cy: number,
  r: number,
): void {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineWidth = Math.max(3, r * 0.08)

  if (kind === 'polo') {
    // Authentic Polo open goal: TWO tall red/white posts, NO crossbar, NO soccer net
    const postH = r * 1.45
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.moveTo(cx - r, cy - postH * 0.72); ctx.lineTo(cx - r, cy + postH * 0.45)
    ctx.moveTo(cx + r, cy - postH * 0.72); ctx.lineTo(cx + r, cy + postH * 0.45)
    ctx.stroke()
    ctx.strokeStyle = '#ef4444'
    ctx.lineWidth = 6
    ctx.setLineDash([10, 12])
    ctx.beginPath()
    ctx.moveTo(cx - r, cy - postH * 0.72); ctx.lineTo(cx - r, cy + postH * 0.45)
    ctx.moveTo(cx + r, cy - postH * 0.72); ctx.lineTo(cx + r, cy + postH * 0.45)
    ctx.stroke()
    ctx.setLineDash([])
    // Faint grass goal-line connecting the open posts
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(cx - r, cy + postH * 0.45)
    ctx.lineTo(cx + r, cy + postH * 0.45)
    ctx.stroke()
  } else if (kind === 'goal') {
    const w = r * 2
    const h = r * 1.15
    ctx.fillStyle = sport === 'hockey' ? 'rgba(186,230,253,0.18)' : 'rgba(255,255,255,0.14)'
    ctx.fillRect(cx - w / 2, cy - h / 2, w, h)
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'
    ctx.lineWidth = 1
    for (let i = 1; i < 8; i++) {
      ctx.beginPath(); ctx.moveTo(cx - w / 2 + (w * i) / 8, cy - h / 2); ctx.lineTo(cx - w / 2 + (w * i) / 8, cy + h / 2); ctx.stroke()
    }
    for (let i = 1; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(cx - w / 2, cy - h / 2 + (h * i) / 4); ctx.lineTo(cx + w / 2, cy - h / 2 + (h * i) / 4); ctx.stroke()
    }

    if (sport === 'field hockey') {
      // Lower wooden backboard inside field hockey goal (+3 DRAG-FLICK/BACKBOARD zone)
      ctx.fillStyle = 'rgba(180,83,9,0.82)'
      ctx.fillRect(cx - w / 2 + 2, cy + h * 0.22, w - 4, h * 0.28)
    }

    // Outer frame
    ctx.strokeStyle = sport === 'hockey' ? '#ef4444' : '#ffffff'
    ctx.lineWidth = Math.max(3.5, r * 0.08)
    ctx.strokeRect(cx - w / 2, cy - h / 2, w, h)

    if (sport === 'hockey') {
      // Glowing NHL top-corner sniper discs (+4 TOP-SHELF)
      for (const sx of [-1, 1]) {
        ctx.beginPath()
        ctx.arc(cx + sx * (w * 0.36), cy - h * 0.28, r * 0.14, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(239,68,68,0.85)'
        ctx.fill()
        ctx.strokeStyle = '#fef08a'
        ctx.lineWidth = 2
        ctx.stroke()
      }
    }
  } else if (kind === 'uprights') {
    ctx.strokeStyle = '#fde047'
    ctx.beginPath()
    ctx.moveTo(cx - r, cy - r * 1.0); ctx.lineTo(cx - r, cy + r * 0.85)
    ctx.lineTo(cx + r, cy + r * 0.85); ctx.lineTo(cx + r, cy - r * 1.0)
    ctx.moveTo(cx, cy + r * 0.85); ctx.lineTo(cx, cy + r * 1.48)
    ctx.stroke()
  } else if (kind === 'hole') {
    ctx.beginPath(); ctx.ellipse(cx, cy, r * 0.9, r * 0.62, 0, 0, Math.PI * 2)
    ctx.fillStyle = '#0b0f19'; ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.82)'; ctx.stroke()
    // Tall pin & flapping flagstick
    ctx.strokeStyle = '#f8fafc'
    ctx.lineWidth = 2.6
    ctx.beginPath()
    ctx.moveTo(cx + 2, cy)
    ctx.lineTo(cx + 2, cy - r * 1.45)
    ctx.stroke()
    ctx.fillStyle = '#ef4444'
    ctx.beginPath()
    ctx.moveTo(cx + 2, cy - r * 1.45)
    ctx.lineTo(cx + 2 + r * 0.55, cy - r * 1.25)
    ctx.lineTo(cx + 2, cy - r * 1.05)
    ctx.closePath()
    ctx.fill()
  } else {
    // Volleyball open orange/green target zone across net
    const w = r * 1.9
    const h = r * 1.15
    ctx.fillStyle = 'rgba(249,115,22,0.28)'
    ctx.fillRect(cx - w / 2, cy - h / 2, w, h)
    ctx.strokeStyle = '#fde047'
    ctx.setLineDash([6, 5])
    ctx.strokeRect(cx - w / 2, cy - h / 2, w, h)
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.arc(cx, cy, r * 0.25, 0, Math.PI * 2)
    ctx.strokeStyle = '#34d399'
    ctx.stroke()
  }
  ctx.restore()
}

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
  roundIndex: number,
): void {
  const r = (cfg.targetRadius ?? 0.14) * width
  const tx = txNorm * width
  const ty = TARGET_Y * height
  const wind = archeryWindOffset(roundIndex)

  ctx.save()
  ctx.strokeStyle = '#92400e'
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(tx - r * 0.6, ty + r * 1.35)
  ctx.lineTo(tx, ty - r * 0.2)
  ctx.lineTo(tx + r * 0.6, ty + r * 1.35)
  ctx.stroke()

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

  // Wind pennant next to target starting round 4
  if (wind !== 0) {
    const dir = wind > 0 ? 1 : -1
    const flagX = width * 0.84
    const flagY = ty + 8
    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(flagX, flagY + 28)
    ctx.lineTo(flagX, flagY - 18)
    ctx.stroke()
    ctx.fillStyle = '#38bdf8'
    ctx.beginPath()
    ctx.moveTo(flagX, flagY - 18)
    ctx.lineTo(flagX + dir * (16 + Math.sin(now * 0.012) * 3), flagY - 12)
    ctx.lineTo(flagX, flagY - 5)
    ctx.closePath()
    ctx.fill()
    drawText(ctx, dir > 0 ? '💨 GIÓ PHẢI' : '💨 GIÓ TRÁI', flagX - 8, flagY + 40, 10.5, '#7dd3fc')
  }

  for (const pin of pinnedArrows) {
    const px = tx + pin.dxNorm * r
    const py = ty + pin.dyNorm * r
    ctx.fillStyle = 'rgba(0,0,0,0.45)'
    ctx.beginPath()
    ctx.arc(px, py, 3.5, 0, Math.PI * 2)
    ctx.fill()
    drawVectorArrow(ctx, px, py + 11, 22, 0.18, 0.72)
  }

  const bowX = width * 0.5
  const bowY = height * 0.84
  const bowSpan = Math.min(width * 0.36, 152)

  const swipeDx = swipe ? swipe.curX - swipe.x : 0
  const swipeDy = swipe ? swipe.curY - swipe.y : 0
  const draw = swipe
    ? archeryDrawState(swipeDx, swipeDy)
    : { tension: 0, aim: { x: 0.5, y: TARGET_Y }, angle: 0, isPullDown: true }
  const swipeUpLanding = swipe && swipeDy < -20
    ? landingFromSwipe(swipeDx, swipeDy, Math.max(now - swipe.t, 45))
    : null
  const sightPoint = swipeUpLanding ?? draw.aim

  if (swipe && playing && !shot && (draw.isPullDown ? draw.tension >= 0.14 : swipeUpLanding !== null)) {
    const ax = Math.max(0.06, Math.min(0.94, sightPoint.x + wind)) * width
    const ay = sightPoint.y * height

    ctx.strokeStyle = 'rgba(52,211,153,0.65)'
    ctx.lineWidth = 2
    ctx.setLineDash([5, 5])
    ctx.beginPath()
    ctx.moveTo(bowX, bowY - 18)
    ctx.lineTo(ax, ay)
    ctx.stroke()
    ctx.setLineDash([])

    ctx.strokeStyle = draw.tension >= 0.55 || swipeUpLanding !== null ? '#fde047' : '#34d399'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(ax, ay, 14 - draw.tension * 4, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(ax - 18, ay); ctx.lineTo(ax + 18, ay)
    ctx.moveTo(ax, ay - 18); ctx.lineTo(ax, ay + 18)
    ctx.stroke()
  }

  ctx.save()
  ctx.translate(bowX, bowY)
  ctx.rotate(draw.angle)
  const visualTension = draw.isPullDown ? draw.tension : Math.min(1, draw.tension * 0.65)
  const bend = 16 + visualTension * 22
  const pullPx = 12 + visualTension * 44
  const stringVertexY = bend + pullPx - 12

  ctx.strokeStyle = '#d97706'
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-bowSpan / 2, bend)
  ctx.quadraticCurveTo(-bowSpan * 0.22, -26, 0, -18)
  ctx.quadraticCurveTo(bowSpan * 0.22, -26, bowSpan / 2, bend)
  ctx.stroke()

  ctx.strokeStyle = '#38bdf8'
  ctx.lineWidth = 9
  ctx.beginPath()
  ctx.moveTo(-16, -19); ctx.lineTo(16, -19)
  ctx.stroke()

  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = 2.2
  ctx.beginPath()
  ctx.moveTo(-bowSpan / 2, bend)
  ctx.lineTo(0, stringVertexY)
  ctx.lineTo(bowSpan / 2, bend)
  ctx.stroke()

  if (!shot && playing && left > 0) {
    drawVectorArrow(ctx, 0, stringVertexY - 34, 68, 0, 1)
  }
  ctx.restore()

  if (shot) {
    const u = Math.min(1, (now - shot.start) / SHOOT_FLIGHT_MS)
    const lx = shot.landing.x * width
    const ly = shot.landing.y * height
    const x = bowX + (lx - bowX) * u
    const groundY = bowY + (ly - bowY) * u
    const arcAmp = height * 0.12
    const y = groundY - Math.sin(Math.PI * u) * arcAmp
    const vx = lx - bowX
    const vy = (ly - bowY) - Math.PI * Math.cos(Math.PI * u) * arcAmp
    drawVectorArrow(ctx, x, y, 64, Math.atan2(vx, Math.max(1, -vy)), 1 - u * 0.48)
  } else if (playing && left > 0 && !swipe) {
    drawText(ctx, '⬇ Kéo dây cung xuống & thả bắn', bowX, bowY - 62, 12.5, '#fde047')
  }

  ctx.restore()
}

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
  roundIndex: number,
): void {
  const radiusNorm = cfg.targetRadius ?? 0.18
  const r = radiusNorm * width
  const tx = txNorm * width
  const ty = TARGET_Y * height
  const sx = width * 0.5
  const sy = height * 0.86
  const bob = reduced ? 0 : Math.sin(now * 0.005) * 5

  // Bottom dark pad only subtle for shooter contrast
  ctx.fillStyle = 'rgba(0,0,0,0.2)'
  ctx.fillRect(0, height * 0.74, width, height * 0.26)

  drawSportTarget(ctx, sport, cfg.targetKind ?? 'goal', tx, ty, r)

  if (sport === 'volleyball') {
    const netY = ty + r * 0.92
    ctx.save()
    ctx.fillStyle = 'rgba(255,255,255,0.16)'
    ctx.fillRect(width * 0.08, netY, width * 0.84, 34)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(width * 0.08, netY); ctx.lineTo(width * 0.92, netY)
    ctx.stroke()
    ctx.strokeStyle = '#ef4444'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(width * 0.1, netY - 26); ctx.lineTo(width * 0.1, netY + 34)
    ctx.moveTo(width * 0.9, netY - 26); ctx.lineTo(width * 0.9, netY + 34)
    ctx.stroke()

    const bx = keeperX(now / 1000, txNorm, radiusNorm) * width
    drawEmoji(ctx, '🙌', bx, ty + r * 0.22, Math.min(width * 0.095, 40))

    // Setter ball tossed in high arc waiting to be spiked
    if (!shot && playing && left > 0) {
      const set = volleyballSetPos(now / 1000)
      drawText(ctx, set.inStrikeWindow ? '⚡ ĐẬP NGAY!' : 'CHUYỀN HAI BÓNG LÊN…', width * 0.5, height * 0.58, 12, set.inStrikeWindow ? '#fde047' : '#cbd5e1')
      drawEmoji(ctx, '🏐', set.x * width, set.y * height, Math.min(width * 0.11, 44))
    }
    ctx.restore()
  } else if (sport === 'golf') {
    const slope = golfGreenSlope(roundIndex)
    ctx.save()
    ctx.fillStyle = 'rgba(22,163,74,0.3)'
    ctx.beginPath()
    ctx.ellipse(tx, ty + 12, r * 2.2, r * 1.0, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(253,224,71,0.34)'
    ctx.beginPath()
    ctx.ellipse(tx - r * 1.45, ty + 18, r * 0.55, r * 0.25, 0.2, 0, Math.PI * 2)
    ctx.fill()
    const slopeLabel = slope === 0 ? 'MẶT CỎ PHẲNG' : slope > 0 ? '↗ DỐC PHẢI' : '↖ DỐC TRÁI'
    drawText(ctx, `⛳ ${slopeLabel} · Căn lực gạt lăn vào lỗ`, width * 0.5, height * 0.52, 12, '#86efac')
    ctx.restore()
  } else if (sport === 'american football') {
    const { yards, wind } = footballKickYardage(roundIndex)
    ctx.save()
    drawText(ctx, `🏈 CỰ LY: ${yards} YARD${wind === 0 ? '' : wind > 0 ? ' · 💨 PHẢI' : ' · 💨 TRÁI'}`, width * 0.5, height * 0.53, 12, '#fde047')
    const flagWave = Math.sin(now * 0.01) * 7
    ctx.fillStyle = '#ef4444'
    for (const px of [tx - r, tx + r]) {
      ctx.beginPath()
      ctx.moveTo(px, ty - r)
      ctx.lineTo(px + (wind >= 0 ? 18 : -18), ty - r + 5 + flagWave * 0.3)
      ctx.lineTo(px, ty - r + 10)
      ctx.fill()
    }
    ctx.restore()
  } else if (sport === 'hockey') {
    ctx.save()
    ctx.fillStyle = 'rgba(56,189,248,0.28)'
    ctx.beginPath()
    ctx.arc(tx, ty + r * 0.58, r * 0.72, Math.PI, 0)
    ctx.fill()
    ctx.strokeStyle = 'rgba(239,68,68,0.45)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(width * 0.24, height * 0.56, 26, 0, Math.PI * 2)
    ctx.arc(width * 0.76, height * 0.56, 26, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  } else if (sport === 'field hockey') {
    ctx.save()
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'
    ctx.lineWidth = 2.5
    ctx.setLineDash([8, 6])
    ctx.beginPath()
    ctx.arc(tx, ty + r * 0.5, r * 1.45, 0, Math.PI)
    ctx.stroke()
    ctx.setLineDash([])
    drawText(ctx, 'VÒNG D 14.63m · DRAG-FLICK GÓC CAO +3đ', width * 0.5, height * 0.53, 11.5, '#fde047')
    ctx.restore()
  } else if (sport === 'polo') {
    const gallop = reduced ? 0 : Math.sin(now * 0.014) * 6
    ctx.save()
    ctx.fillStyle = '#451a03'
    ctx.beginPath()
    ctx.moveTo(width * 0.14, height)
    ctx.quadraticCurveTo(width * 0.22, height * 0.85 + gallop, width * 0.31, height)
    ctx.fill()
    drawEmoji(ctx, '🐴', width * 0.23, height * 0.91 + gallop, 42)
    ctx.restore()
  }

  // Sport-specific defenders (zero soccer gloves on non-soccer sports!)
  if (hasKeeper && sport !== 'volleyball') {
    const kx = keeperX(now / 1000, txNorm, radiusNorm) * width
    if (sport === 'polo') {
      drawEmoji(ctx, '🏇', kx, ty + r * 0.18, Math.min(width * 0.1, 44))
    } else if (sport === 'hockey' || sport === 'field hockey') {
      drawPaddedHockeyGoalie(ctx, kx, ty + r * 0.22, 0.95, sport === 'field hockey')
    }
  }

  if (swipe && playing && !shot) {
    const dx = swipe.curX - swipe.x
    const dy = swipe.curY - swipe.y
    const dt = Math.max(now - swipe.t, 45)
    const dots = aimArcPoints(dx, dy, dt, 8)
    const extraSlope = sport === 'golf' ? golfGreenSlope(roundIndex) : 0
    ctx.save()
    dots.forEach((pt, idx) => {
      const frac = (idx + 1) / dots.length
      const brokenX = pt.x + extraSlope * 0.45 * frac * frac
      ctx.beginPath()
      ctx.arc(brokenX * width, pt.y * height, Math.max(2.5, 6 * (1 - frac * 0.5)), 0, Math.PI * 2)
      ctx.fillStyle = idx === dots.length - 1 ? 'rgba(253,224,71,0.95)' : `rgba(52,211,153,${0.88 - frac * 0.45})`
      ctx.fill()
    })
    ctx.restore()
  }

  const size = Math.min(width * 0.13, 68)
  const swingAngle = shot ? -0.65 * Math.max(0, 1 - (now - shot.start) / 220) : swipe ? 0.35 : 0

  if (sport === 'golf') {
    drawEmoji(ctx, '🏌️', sx - 36, sy - 6, 46, swingAngle)
  } else if (sport === 'hockey') {
    drawEmoji(ctx, '🏒', sx + 34, sy - 4, 52, swingAngle)
  } else if (sport === 'field hockey') {
    drawEmoji(ctx, '🏑', sx + 34, sy - 4, 52, swingAngle)
  } else if (sport === 'polo') {
    ctx.save()
    ctx.translate(sx + 40, sy + 6)
    ctx.rotate(swingAngle - 0.35)
    ctx.strokeStyle = '#d97706'
    ctx.lineWidth = 4.5
    ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(0, 14); ctx.stroke()
    ctx.fillStyle = '#fde68a'; ctx.strokeStyle = '#92400e'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.roundRect(-16, 10, 32, 11, 4); ctx.fill(); ctx.stroke()
    ctx.restore()
  } else if (sport === 'volleyball') {
    drawEmoji(ctx, '✋', sx + 28, sy + 12, 42, swingAngle)
  } else if (sport === 'american football') {
    ctx.fillStyle = '#ea580c'
    ctx.beginPath()
    ctx.moveTo(sx - 16, sy + 24); ctx.lineTo(sx + 16, sy + 24)
    ctx.lineTo(sx + 9, sy + 12); ctx.lineTo(sx - 9, sy + 12)
    ctx.closePath(); ctx.fill()
  }

  if (shot) {
    const u = Math.min(1, (now - shot.start) / SHOOT_FLIGHT_MS)
    if (sport === 'golf') {
      const rolled = golfPuttRoll(0.5, 0.86, shot.landing.x, shot.landing.y, shot.slope ?? 0, u)
      const x = rolled.x * width
      const y = rolled.y * height
      ctx.fillStyle = 'rgba(0,0,0,0.35)'
      ctx.beginPath()
      ctx.ellipse(x, y + 7, 10 * (1 - u * 0.4), 4 * (1 - u * 0.4), 0, 0, Math.PI * 2)
      ctx.fill()
      drawEmoji(ctx, cfg.prop, x, y, size * 0.72 * (1 - 0.42 * u), 0)
    } else {
      const startPt = sport === 'volleyball' ? { x: width * 0.5, y: height * 0.38 } : { x: sx, y: sy }
      const x = startPt.x + (shot.landing.x * width - startPt.x) * u
      const groundY = startPt.y + (shot.landing.y * height - startPt.y) * u
      const arcLift = sport === 'volleyball' ? Math.sin(Math.PI * u) * height * 0.05 : Math.sin(Math.PI * u) * height * 0.13
      const y = groundY - arcLift

      if (sport === 'hockey' || sport === 'field hockey' || sport === 'volleyball') {
        ctx.save()
        ctx.strokeStyle = sport === 'hockey' ? 'rgba(186,230,253,0.75)' : 'rgba(253,224,71,0.65)'
        ctx.lineWidth = 6 * (1 - u * 0.5)
        ctx.lineCap = 'round'
        ctx.beginPath(); ctx.moveTo(startPt.x, startPt.y); ctx.lineTo(x, y); ctx.stroke()
        ctx.restore()
      }

      ctx.fillStyle = 'rgba(0,0,0,0.35)'
      ctx.beginPath()
      ctx.ellipse(x, groundY + size * 0.2 * (1 - 0.5 * u), size * 0.32 * (1 - 0.5 * u), size * 0.1 * (1 - 0.5 * u), 0, 0, Math.PI * 2)
      ctx.fill()
      drawEmoji(ctx, cfg.prop, x, y, size * (1 - 0.52 * u), reduced ? 0 : u * Math.PI * 4)
    }
  } else if (playing && left > 0 && sport !== 'volleyball') {
    drawEmoji(ctx, cfg.prop, sx, sy + bob, size)
    if (!swipe) {
      drawText(ctx, sport === 'golf' ? '⬆ Vuốt hướng cờ để gạt bóng' : '⬆ Vuốt lên để nhắm & dứt điểm', sx, sy - size * 0.86, 13, 'rgba(255,255,255,0.92)')
    }
  } else if (playing && left > 0 && sport === 'volleyball' && !swipe) {
    drawText(ctx, '⬆ Vuốt lên vào ô đích để đập bóng qua lưới', sx, sy - 20, 12.5, 'rgba(255,255,255,0.92)')
  }
}

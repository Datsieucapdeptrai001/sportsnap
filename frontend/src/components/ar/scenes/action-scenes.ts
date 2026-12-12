import {
  type ReflexPad,
  type SteerHazard,
  type TennisTarget,
} from '../../../lib/interactive-ar/games'
import { drawEmoji, drawText } from './shared'

/**
 * Mode 3: STEER (`formula 1 racing`, `canoe slamon`, `roller derby`)
 * Perspective vertical scrolling course where the player steers smoothly left/right with 1 finger.
 */
export function drawSteerScene(
  ctx: CanvasRenderingContext2D,
  sport: string,
  width: number,
  height: number,
  now: number,
  playerX: number,
  hazards: readonly SteerHazard[],
  playing: boolean,
): void {
  const cx = width * 0.5
  const horizonY = height * 0.2
  const bottomY = height * 0.92
  const laneSpanHorizon = width * 0.34
  const laneSpanBottom = width * 0.84

  const projectX = (normX: number, z: number) => {
    const scale = 0.4 + Math.max(0, z) * 0.6
    const w = laneSpanHorizon + (laneSpanBottom - laneSpanHorizon) * scale
    return cx + (normX - 0.5) * w
  }
  const projectY = (z: number) => horizonY + Math.max(0, z) * (bottomY - horizonY)

  ctx.save()

  // Sport-authentic perspective track surface
  if (sport === 'formula 1 racing') {
    ctx.fillStyle = 'rgba(15,23,42,0.52)'
    ctx.beginPath()
    ctx.moveTo(cx - laneSpanHorizon * 0.52, horizonY)
    ctx.lineTo(cx + laneSpanHorizon * 0.52, horizonY)
    ctx.lineTo(cx + laneSpanBottom * 0.52, bottomY)
    ctx.lineTo(cx - laneSpanBottom * 0.52, bottomY)
    ctx.closePath()
    ctx.fill()

    // Scrolling F1 curbs & lane dividers
    const dashOff = (now * 0.004) % 0.16
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'
    ctx.lineWidth = 2
    for (const laneEdge of [0.38, 0.62]) {
      ctx.beginPath()
      ctx.moveTo(projectX(laneEdge, 0), horizonY)
      ctx.lineTo(projectX(laneEdge, 1), bottomY)
      ctx.stroke()
    }
    for (let z = dashOff; z <= 1; z += 0.16) {
      const y1 = projectY(z)
      const lx = projectX(0.11, z)
      const rx = projectX(0.89, z)
      ctx.fillStyle = Math.floor((z - dashOff) * 12) % 2 === 0 ? 'rgba(239,68,68,0.85)' : 'rgba(255,255,255,0.8)'
      ctx.fillRect(lx - 4, y1, 8, 12)
      ctx.fillRect(rx - 4, y1, 8, 12)
    }
    drawText(ctx, '🏎️ 295 KM/H · Kéo/chạm trái-phải chuyển làn', cx, height * 0.17, 11.5, '#cbd5e1')
  } else if (sport === 'canoe slamon') {
    ctx.fillStyle = 'rgba(14,116,144,0.34)'
    ctx.beginPath()
    ctx.moveTo(cx - laneSpanHorizon * 0.56, horizonY)
    ctx.lineTo(cx + laneSpanHorizon * 0.56, horizonY)
    ctx.lineTo(cx + laneSpanBottom * 0.56, bottomY)
    ctx.lineTo(cx - laneSpanBottom * 0.56, bottomY)
    ctx.closePath()
    ctx.fill()

    const waveOff = (now * 0.003) % 0.2
    ctx.strokeStyle = 'rgba(186,230,253,0.36)'
    ctx.lineWidth = 2
    for (let z = waveOff; z <= 1; z += 0.2) {
      const y = projectY(z)
      ctx.beginPath()
      ctx.moveTo(projectX(0.2, z), y)
      ctx.quadraticCurveTo(cx, y + 7, projectX(0.8, z), y)
      ctx.stroke()
    }
    drawText(ctx, '🛶 Lái qua giữa cổng Xanh (+4đ) & cổng Đỏ (+5đ)', cx, height * 0.17, 11.5, '#99f6e4')
  } else {
    // Roller derby oval banked track
    ctx.fillStyle = 'rgba(88,28,135,0.35)'
    ctx.beginPath()
    ctx.moveTo(cx - laneSpanHorizon * 0.52, horizonY)
    ctx.lineTo(cx + laneSpanHorizon * 0.52, horizonY)
    ctx.lineTo(cx + laneSpanBottom * 0.52, bottomY)
    ctx.lineTo(cx - laneSpanBottom * 0.52, bottomY)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = '#f472b6'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(projectX(0.1, 0), horizonY); ctx.lineTo(projectX(0.1, 1), bottomY)
    ctx.moveTo(projectX(0.9, 0), horizonY); ctx.lineTo(projectX(0.9, 1), bottomY)
    ctx.stroke()
    drawText(ctx, '🛼 Tìm khe hở vượt Pack Blocker (+4đ) & ăn sao ⭐', cx, height * 0.17, 11.5, '#fbcfe8')
  }

  // Draw oncoming hazards back-to-front
  const visible = [...hazards].filter((h) => h.z > 0.02 && h.z < 1.02).sort((a, b) => a.z - b.z)
  for (const h of visible) {
    const scale = 0.42 + h.z * 0.72
    const hx = projectX(h.x, h.z)
    const hy = projectY(h.z)

    if (h.kind === 'drs') {
      ctx.fillStyle = 'rgba(16,185,129,0.52)'
      ctx.strokeStyle = '#4ade80'
      ctx.lineWidth = 2.5
      const pw = 54 * scale
      ctx.beginPath(); ctx.roundRect(hx - pw / 2, hy - 14 * scale, pw, 28 * scale, 6); ctx.fill(); ctx.stroke()
      drawText(ctx, '⚡DRS', hx, hy, Math.max(10, 13 * scale), '#fef08a')
    } else if (h.kind === 'car') {
      drawEmoji(ctx, '🚙', hx, hy, 42 * scale)
    } else if (h.kind === 'star') {
      drawEmoji(ctx, '⭐', hx, hy, 38 * scale)
    } else if (h.kind === 'gate-green' || h.kind === 'gate-red') {
      const halfGap = Math.max(24, width * h.width * 0.5 * scale * 0.85)
      const poleColor = h.kind === 'gate-red' ? '#ef4444' : '#22c55e'
      ctx.strokeStyle = poleColor
      ctx.lineWidth = Math.max(3, 5 * scale)
      for (const px of [hx - halfGap, hx + halfGap]) {
        ctx.beginPath(); ctx.moveTo(px, hy - 34 * scale); ctx.lineTo(px, hy + 8 * scale); ctx.stroke()
      }
      ctx.fillStyle = h.kind === 'gate-red' ? 'rgba(239,68,68,0.22)' : 'rgba(34,197,94,0.2)'
      ctx.fillRect(hx - halfGap, hy - 26 * scale, halfGap * 2, 26 * scale)
    } else if (h.kind === 'pack') {
      // Wall of blockers across track with an open glowing lane centered at `hx`
      const halfGap = Math.max(24, width * h.width * 0.52 * scale)
      const leftEdge = projectX(0.16, h.z)
      const rightEdge = projectX(0.84, h.z)
      ctx.fillStyle = 'rgba(34,197,94,0.25)'
      ctx.fillRect(hx - halfGap, hy - 14 * scale, halfGap * 2, 24 * scale)
      for (const bx of [leftEdge + 18 * scale, hx - halfGap - 18 * scale, hx + halfGap + 18 * scale, rightEdge - 18 * scale]) {
        if (Math.abs(bx - hx) > halfGap) {
          drawEmoji(ctx, '🛡️', bx, hy, 30 * scale)
        }
      }
    }
  }

  // Player craft at bottom steering line
  const px = projectX(playerX, 0.84)
  const py = projectY(0.84)
  const tilt = (playerX - 0.5) * 0.28
  const flipCraft = sport === 'formula 1 racing' || sport === 'canoe slamon'
  drawEmoji(ctx, sport === 'formula 1 racing' ? '🏎️' : sport === 'canoe slamon' ? '🛶' : '🛼', px, py, 52, tilt, flipCraft)
  if (playing) {
    drawText(ctx, '◀ Kéo / chạm 1 ngón ▶', cx, height * 0.94, 12, 'rgba(255,255,255,0.85)')
  }

  ctx.restore()
}

/**
 * Mode 4: RALLY (`tennis`)
 * Grand Slam court where opponent hits balls onto glowing baseline target rings.
 */
export function drawRallyScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  now: number,
  target: TennisTarget,
  ballPhase: number,
  returningAnim: number,
  hitX: number,
  hitY: number,
  playing: boolean,
): void {
  const cx = width * 0.5
  const netY = height * 0.44
  const rx = target.x * width
  const ry = target.y * height

  ctx.save()

  // Crisp Grand Slam court lines
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(width * 0.22, height * 0.2); ctx.lineTo(width * 0.78, height * 0.2)
  ctx.lineTo(width * 0.92, height * 0.88); ctx.lineTo(width * 0.08, height * 0.88)
  ctx.closePath()
  ctx.stroke()

  // Service line + net
  ctx.beginPath(); ctx.moveTo(width * 0.16, netY); ctx.lineTo(width * 0.84, netY); ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,0.16)'
  ctx.fillRect(width * 0.16, netY - 10, width * 0.68, 20)

  // Opponent silhouette across the net
  drawEmoji(ctx, '🏃', cx + Math.sin(now * 0.004) * 28, height * 0.23, 30)

  if (returningAnim > 0) {
    const u = Math.min(1, returningAnim)
    const bx = hitX * width + (cx - hitX * width) * u
    const by = hitY * height + (height * 0.23 - hitY * height) * u - Math.sin(Math.PI * u) * 55
    drawEmoji(ctx, '🎾', bx, by, Math.max(16, 38 * (1 - u * 0.5)), u * 8)
    drawEmoji(ctx, '🎾', hitX * width + 22, hitY * height + 16, 30, -0.5 + u)
  } else {
    // Active bounce ring + shrinking hit timing circle directly on the court
    const inWindow = ballPhase >= 0.55 && ballPhase <= 0.96
    const ringR = 26
    const haloScale = Math.max(0.75, 1 + (0.82 - ballPhase) * 2.2)

    ctx.strokeStyle = inWindow ? '#4ade80' : '#f8fafc'
    ctx.lineWidth = 3
    ctx.beginPath(); ctx.ellipse(rx, ry, ringR, ringR * 0.62, 0, 0, Math.PI * 2); ctx.stroke()

    ctx.strokeStyle = inWindow ? '#fde047' : 'rgba(253,224,71,0.65)'
    ctx.lineWidth = inZoneWidth(ballPhase)
    ctx.beginPath(); ctx.ellipse(rx, ry, ringR * haloScale, ringR * 0.62 * haloScale, 0, 0, Math.PI * 2); ctx.stroke()

    // Incoming yellow tennis ball parabolic arc from opponent to target ring
    const bx = cx + (rx - cx) * ballPhase
    const by = height * 0.24 + (ry - height * 0.24) * ballPhase - Math.sin(Math.PI * ballPhase) * 52
    drawEmoji(ctx, '🎾', bx, by, 18 + ballPhase * 22, now * 0.015)

    if (playing) {
      drawText(ctx, inWindow ? '🔥 CHẠM VÒNG BÓNG NẢY!' : 'Chờ bóng rơi gần vòng rồi chạm đánh trả', cx, height * 0.88, 13, inWindow ? '#fde047' : '#e2e8f0')
    }
  }

  ctx.restore()
}

function inZoneWidth(phase: number): number {
  return phase >= 0.7 && phase <= 0.92 ? 4 : 2.2
}

/**
 * Mode 5: REFLEX (`boxing`, `olympic wrestling`)
 * Combat / mat target rings with K.O. / Step-Out meter.
 */
export function drawReflexScene(
  ctx: CanvasRenderingContext2D,
  sport: string,
  width: number,
  height: number,
  now: number,
  activePad: ReflexPad | null,
  padRemainingSec: number,
  koMeter: number,
  playing: boolean,
): void {
  const cx = width * 0.5

  ctx.save()

  // Top K.O. / Step-Out Progress Gauge
  const meterFrac = Math.max(0, Math.min(1, koMeter / 100))
  const barW = width * 0.68
  const barX = (width - barW) / 2
  const barY = height * 0.2
  ctx.fillStyle = 'rgba(0,0,0,0.6)'
  ctx.fillRect(barX, barY, barW, 14)
  ctx.fillStyle = sport === 'boxing' ? '#ef4444' : '#f59e0b'
  ctx.fillRect(barX, barY, barW * meterFrac, 14)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2
  ctx.strokeRect(barX, barY, barW, 14)
  drawText(
    ctx,
    sport === 'boxing' ? `K.O. METER: ${Math.round(koMeter)}%` : `ĐẨY RA VẠCH ĐỎ: ${Math.round(koMeter)}%`,
    cx,
    barY - 12,
    12,
    '#fde047',
  )

  if (sport === 'boxing') {
    for (let i = 0; i < 3; i += 1) {
      const ry = height * (0.29 + i * 0.14)
      ctx.strokeStyle = i === 0 ? 'rgba(239,68,68,0.4)' : 'rgba(255,255,255,0.22)'
      ctx.lineWidth = 2.5
      ctx.beginPath(); ctx.moveTo(0, ry); ctx.lineTo(width, ry); ctx.stroke()
    }
    const oppX = cx + Math.sin(now * 0.005) * 24
    const oppY = height * 0.45
    ctx.fillStyle = '#1d4ed8'
    ctx.beginPath(); ctx.roundRect(oppX - 28, oppY - 4, 56, 58, 14); ctx.fill()
    ctx.fillStyle = '#fde68a'
    ctx.beginPath(); ctx.arc(oppX, oppY - 22, 18, 0, Math.PI * 2); ctx.fill()
    drawEmoji(ctx, '🥊', oppX - 28, oppY + 6, 36, 0.25)
    drawEmoji(ctx, '🥊', oppX + 28, oppY + 6, 36, -0.25, true)
  } else {
    // UWW 9m yellow/red circular wrestling mat
    const matY = height * 0.49
    const matR = Math.min(width * 0.3, 110)
    const pushShift = meterFrac * matR * 0.72
    ctx.beginPath()
    ctx.arc(cx, matY, matR, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(234,179,8,0.24)'
    ctx.fill()
    ctx.lineWidth = 11
    ctx.strokeStyle = 'rgba(239,68,68,0.78)'
    ctx.stroke()
    drawEmoji(ctx, '🤼', cx + pushShift, matY, 64)
  }

  // Active illuminated combat/grapple pad with countdown ring
  if (activePad && playing) {
    const px = activePad.x * width
    const py = activePad.y * height
    const isDanger = activePad.kind === 'guard'
    const isPower = activePad.kind === 'uppercut' || activePad.kind === 'takedown'
    const padColor = isDanger ? '#64748b' : isPower ? '#facc15' : '#34d399'
    const ttlFrac = Math.max(0, Math.min(1, padRemainingSec / activePad.ttlSec))

    ctx.fillStyle = isDanger ? 'rgba(51,65,85,0.85)' : isPower ? 'rgba(234,179,8,0.28)' : 'rgba(16,185,129,0.28)'
    ctx.beginPath(); ctx.arc(px, py, 34, 0, Math.PI * 2); ctx.fill()

    ctx.strokeStyle = padColor
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.arc(px, py, 34, -Math.PI / 2, -Math.PI / 2 + ttlFrac * Math.PI * 2)
    ctx.stroke()

    const icon = activePad.kind === 'guard' ? '🛡️' : isPower ? '⚡' : activePad.kind === 'hook' ? '💥' : activePad.kind === 'grapple' ? '🔥' : '🎯'
    const label = activePad.kind === 'guard' ? 'NÉ KHIÊN!' : activePad.kind === 'uppercut' ? 'UPPER +4' : activePad.kind === 'takedown' ? 'QUẬT +4' : activePad.kind === 'grapple' ? 'ÉP SÁT +2' : activePad.kind === 'hook' ? 'HOOK +3' : 'JAB +2'
    drawEmoji(ctx, icon, px, py - 4, 28)
    drawText(ctx, label, px, py + 44, 11.5, padColor)
  }

  ctx.restore()
}

/**
 * Mode 6: RHYTHM (`swimming`)
 * 50m Olympic pool with alternating Left / Right stroke pads + 25m flip-turn boost.
 */
export function drawRhythmScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  now: number,
  playerProgress: number,
  rivalProgress: number,
  nextHand: 'left' | 'right',
  inFlipWindow: boolean,
  playing: boolean,
): void {
  const x0 = width * 0.09
  const bw = width * 0.82
  const poolTop = height * 0.24
  const poolH = height * 0.34

  ctx.save()

  // Olympic pool lanes & 25m turn line
  ctx.fillStyle = 'rgba(14,116,144,0.34)'
  ctx.fillRect(x0, poolTop, bw, poolH)
  ctx.strokeStyle = 'rgba(186,230,253,0.55)'
  ctx.lineWidth = 2
  ctx.strokeRect(x0, poolTop, bw, poolH)

  // Center lane rope
  ctx.strokeStyle = '#fde047'
  ctx.setLineDash([10, 8])
  ctx.beginPath(); ctx.moveTo(x0, poolTop + poolH * 0.5); ctx.lineTo(x0 + bw, poolTop + poolH * 0.5); ctx.stroke()
  ctx.setLineDash([])

  // 25m Flip-turn banner line in middle of pool
  const midX = x0 + bw * 0.5
  ctx.strokeStyle = inFlipWindow ? '#4ade80' : 'rgba(248,113,113,0.65)'
  ctx.lineWidth = inFlipWindow ? 4 : 2
  ctx.beginPath(); ctx.moveTo(midX, poolTop); ctx.lineTo(midX, poolTop + poolH); ctx.stroke()
  drawText(ctx, 'MỐC 25M', midX, poolTop - 11, 10.5, inFlipWindow ? '#4ade80' : '#fca5a5')
  drawText(ctx, '50M 🏁', x0 + bw, poolTop - 11, 11, '#fde047')

  // Lane swimmers + water ripples
  const lanes: Array<[string, number, number, string]> = [
    ['BẠN', playerProgress, poolTop + poolH * 0.28, '#22c55e'],
    ['KÌNH NGƯ', rivalProgress, poolTop + poolH * 0.76, '#ef4444'],
  ]
  for (const [name, prog, y, color] of lanes) {
    const sx = x0 + Math.max(0, Math.min(1, prog)) * (bw - 18) + 8
    ctx.strokeStyle = color
    ctx.lineWidth = 4
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(sx, y); ctx.stroke()
    drawEmoji(ctx, '🏊', sx, y - 2 + Math.sin(now * 0.012) * 2, 34, 0, true)
    drawText(ctx, name, x0 + 6, y - 16, 10.5, '#ffffff', 'left')
  }

  // Ergonomic Left / Right alternating cadence pads (+ 25m flip button)
  if (playing) {
    const padY = height * 0.67
    const padH = height * 0.23
    const padW = width * 0.39

    const drawPad = (x: number, side: 'left' | 'right', text: string) => {
      const highlight = !inFlipWindow && nextHand === side
      ctx.fillStyle = highlight ? 'rgba(16,185,129,0.36)' : 'rgba(15,23,42,0.58)'
      ctx.strokeStyle = highlight ? '#fde047' : 'rgba(255,255,255,0.28)'
      ctx.lineWidth = highlight ? 3 : 1.5
      ctx.beginPath(); ctx.roundRect(x, padY, padW, padH, 14); ctx.fill(); ctx.stroke()
      drawText(ctx, text, x + padW / 2, padY + padH / 2, 15, highlight ? '#fde047' : '#e2e8f0')
    }

    drawPad(width * 0.08, 'left', '⬅ TAY TRÁI')
    drawPad(width * 0.53, 'right', 'TAY PHẢI ➡')

    if (inFlipWindow) {
      ctx.fillStyle = 'rgba(234,179,8,0.92)'
      ctx.beginPath(); ctx.roundRect(width * 0.28, padY - 40, width * 0.44, 32, 10); ctx.fill()
      drawText(ctx, '🔄 CHẠM BẬT TƯỜNG 25M! (+4đ)', width * 0.5, padY - 24, 12, '#020617', 'center', false)
    }
  }

  ctx.restore()
}

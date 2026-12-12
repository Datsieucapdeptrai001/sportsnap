import {
  highJumpBarHeight,
  highJumpTakeoffFrame,
  timingGrade,
  type TimingGrade,
} from '../../../lib/interactive-ar/games'
import { drawArticulatedAthlete, drawEmoji, drawText, type ActionAnim } from './shared'

function drawBaseballBat(ctx: CanvasRenderingContext2D, x: number, y: number, rotation: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rotation)
  ctx.fillStyle = '#1e293b'
  ctx.beginPath()
  ctx.roundRect(-4, 18, 8, 22, 3)
  ctx.fill()
  ctx.fillStyle = '#d97706'
  ctx.strokeStyle = '#fef3c7'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(-4, 20)
  ctx.lineTo(-9, -28)
  ctx.quadraticCurveTo(0, -36, 9, -28)
  ctx.lineTo(4, 20)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

export function drawHighJumpScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  now: number,
  streak: number,
  pos: number,
  center: number,
  zone: number,
  action: ActionAnim | null,
  playing: boolean,
): void {
  const barY = height * 0.4
  const matX = width * 0.44
  const matW = width * 0.44
  const matH = height * 0.14

  ctx.save()

  // Blue Olympic foam landing mat behind uprights
  ctx.fillStyle = '#0369a1'
  ctx.strokeStyle = '#38bdf8'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.roundRect(matX, barY + 6, matW, matH, 12)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#0284c7'
  ctx.beginPath()
  ctx.roundRect(matX + 8, barY + 12, matW - 16, matH * 0.58, 8)
  ctx.fill()

  // J-approach runway leading from left-bottom directly into golden takeoff pad at x = 0.43 * width
  const takeoffX = width * 0.42
  const takeoffY = height * 0.56
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'
  ctx.lineWidth = 2.5
  ctx.setLineDash([6, 6])
  ctx.beginPath()
  ctx.moveTo(width * 0.12, height * 0.62)
  ctx.quadraticCurveTo(width * 0.28, height * 0.61, takeoffX, takeoffY)
  ctx.stroke()
  ctx.setLineDash([])

  const inZone = timingGrade(pos, center, zone) !== 'miss'
  ctx.fillStyle = inZone ? 'rgba(250,204,21,0.9)' : 'rgba(16,185,129,0.55)'
  ctx.strokeStyle = inZone ? '#fef08a' : '#6ee7b7'
  ctx.lineWidth = inZone ? 3 : 2
  ctx.beginPath()
  ctx.ellipse(takeoffX, takeoffY + 26, inZone ? 24 : 20, 8, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Uprights
  const leftPostX = width * 0.45
  const rightPostX = width * 0.87
  ctx.strokeStyle = '#cbd5e1'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(leftPostX, barY + matH + 10); ctx.lineTo(leftPostX, barY - 26)
  ctx.moveTo(rightPostX, barY + matH + 10); ctx.lineTo(rightPostX, barY - 26)
  ctx.stroke()

  const animActive = action !== null && now - action.at < 700
  const animProgress = animActive && action ? (now - action.at) / 700 : 0
  const jumpFrame = animActive && action ? highJumpTakeoffFrame(animProgress, action.grade) : null

  const drawCrossbar = () => {
    ctx.save()
    const dropPx = (jumpFrame?.barDrop ?? 0) * height
    const tilt = jumpFrame?.barTilt ?? 0
    ctx.translate((leftPostX + rightPostX) / 2, barY + dropPx)
    ctx.rotate(tilt)
    const halfSpan = (rightPostX - leftPostX) / 2 + 4
    ctx.strokeStyle = '#ef4444'
    ctx.lineWidth = 5
    ctx.beginPath(); ctx.moveTo(-halfSpan, 0); ctx.lineTo(halfSpan, 0); ctx.stroke()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 5
    ctx.setLineDash([12, 14])
    ctx.beginPath(); ctx.moveTo(-halfSpan, 0); ctx.lineTo(halfSpan, 0); ctx.stroke()
    ctx.setLineDash([])
    ctx.restore()
  }

  const displayedMeters = (animActive && action?.barHeight !== undefined ? action.barHeight : highJumpBarHeight(streak)).toFixed(2)
  ctx.fillStyle = 'rgba(2,6,23,0.82)'
  ctx.strokeStyle = '#fde047'
  ctx.lineWidth = 1.8
  ctx.beginPath(); ctx.roundRect(14, 104, 134, 26, 8); ctx.fill(); ctx.stroke()
  drawText(ctx, `MỨC XÀ: ${displayedMeters} m`, 81, 117, 12.5, '#fde047', 'center', false)

  if (jumpFrame) {
    if (jumpFrame.knockedOff) {
      drawArticulatedAthlete(ctx, width * (0.44 + animProgress * 0.25), jumpFrame.y * height, 1.12, jumpFrame.rotation, jumpFrame.arch, now * 0.02, '#ef4444')
      drawCrossbar()
    } else {
      drawCrossbar()
      drawArticulatedAthlete(ctx, width * (0.44 + animProgress * 0.25), jumpFrame.y * height, 1.18, jumpFrame.rotation, jumpFrame.arch, 0, '#34d399')
    }
  } else {
    drawCrossbar()
    const runFrac = playing ? Math.min(1.08, pos / Math.max(0.2, center)) : 0
    const runX = width * (0.12 + runFrac * 0.30)
    const runY = height * (0.62 - runFrac * 0.06)
    drawArticulatedAthlete(ctx, runX, runY, 1.06, 0.14, 0, runFrac * Math.PI * 5, inZone ? '#fde047' : '#38bdf8')
    if (playing) {
      drawText(ctx, inZone ? '🔥 CHẠM GIẬM NHẢY!' : 'Chạm ngay khi chân vào vạch vàng', width * 0.5, height * 0.78, 13.5, inZone ? '#fde047' : '#e2e8f0')
    }
  }

  ctx.restore()
}

export function drawTimingSportAction(
  ctx: CanvasRenderingContext2D,
  sport: string,
  width: number,
  height: number,
  now: number,
  streak: number,
  pos: number,
  center: number,
  zone: number,
  action: ActionAnim | null,
  playing: boolean,
): void {
  const animActive = action !== null && now - action.at < 700
  const animU = animActive && action ? (now - action.at) / 700 : 0
  const cx = width * 0.5
  const cy = height * 0.44
  const grade: TimingGrade = timingGrade(pos, center, zone)
  const inZone = grade !== 'miss'

  ctx.save()

  if (sport === 'baseball') {
    const moundY = 126
    const plateY = cy + 44
    const outerR = Math.min(width * 0.16, 60)

    // Pitcher silhouette at mound
    drawEmoji(ctx, '🧢', cx, moundY - 12, 26)

    // Strike Zone rectangle & converging hit ring directly at Home Plate
    ctx.strokeStyle = inZone ? '#4ade80' : 'rgba(255,255,255,0.75)'
    ctx.lineWidth = inZone ? 3.5 : 2
    ctx.strokeRect(cx - outerR * 0.75, plateY - outerR * 0.85, outerR * 1.5, outerR * 1.7)

    // White home plate pentagon
    ctx.fillStyle = 'rgba(248,250,252,0.85)'
    ctx.beginPath()
    ctx.moveTo(cx - 22, plateY + outerR * 0.92)
    ctx.lineTo(cx + 22, plateY + outerR * 0.92)
    ctx.lineTo(cx + 22, plateY + outerR * 1.05)
    ctx.lineTo(cx, plateY + outerR * 1.18)
    ctx.lineTo(cx - 22, plateY + outerR * 1.05)
    ctx.closePath()
    ctx.fill()

    // Converging Strike Zone timing halo strictly synchronized with pitch arrival
    const haloScale = Math.max(0.5, 1 + Math.abs(center - pos) * 1.6)
    ctx.strokeStyle = grade === 'perfect' ? '#fde047' : inZone ? '#22c55e' : 'rgba(248,113,113,0.75)'
    ctx.lineWidth = inZone ? 4 : 2.5
    ctx.beginPath()
    ctx.arc(cx, plateY, outerR * 0.65 * haloScale, 0, Math.PI * 2)
    ctx.stroke()

    if (animActive && action) {
      if (action.grade !== 'miss') {
        const hitDistM = Math.round((action.grade === 'perfect' ? 132 : 98) * Math.min(1, animU * 1.35))
        const ballY = plateY - animU * height * 0.28
        const ballX = cx + (action.grade === 'perfect' ? 1 : -1) * animU * width * 0.2
        drawEmoji(ctx, '⚾', ballX, ballY, Math.max(14, 42 * (1 - animU * 0.65)), animU * 10)
        drawText(ctx, `🚀 ${hitDistM} MÉT!`, cx, 114, 13.5, '#fde047')
      } else {
        drawEmoji(ctx, '⚾', cx, plateY + 12, 42)
      }
      drawBaseballBat(ctx, cx + 46, plateY + 18, -1.35 + animU * 2.5)
    } else if (playing) {
      const pitchU = Math.min(1.06, pos / Math.max(0.25, center))
      const ballY = moundY + pitchU * (plateY - moundY)
      const ballSize = 15 + pitchU * 29
      drawEmoji(ctx, '⚾', cx, ballY, ballSize, now * 0.012)
      drawBaseballBat(ctx, cx + 56, plateY + 24, 0.45)
      drawText(ctx, inZone ? '🔥 VUNG GẬY NGAY!' : 'Chạm ngay khi bóng lọt vào khung trắng', cx, height * 0.78, 13.5, inZone ? '#fde047' : '#e2e8f0')
    }
  } else if (sport === 'uneven bars') {
    const highBarX = width * 0.42
    const highBarY = height * 0.42
    const lowBarX = width * 0.68
    const lowBarY = height * 0.56
    const swingR = 46

    ctx.strokeStyle = '#94a3b8'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(highBarX, height * 0.72); ctx.lineTo(highBarX, highBarY)
    ctx.moveTo(lowBarX, height * 0.72); ctx.lineTo(lowBarX, lowBarY)
    ctx.stroke()

    ctx.fillStyle = '#fde68a'
    ctx.beginPath()
    ctx.arc(highBarX, highBarY, 6, 0, Math.PI * 2)
    ctx.arc(lowBarX, lowBarY, 6, 0, Math.PI * 2)
    ctx.fill()

    drawText(ctx, `FIG D-SCORE: ${(5.8 + streak * 0.2).toFixed(1)}`, cx, 114, 12.5, '#c4b5fd')

    // Golden release zone arc rendered directly along the Giant Swing circle
    const arcStart = (center - zone / 2) * Math.PI * 2
    const arcEnd = (center + zone / 2) * Math.PI * 2
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'
    ctx.lineWidth = 7
    ctx.beginPath(); ctx.arc(highBarX, highBarY, swingR, 0, Math.PI * 2); ctx.stroke()
    ctx.strokeStyle = inZone ? '#fde047' : '#22c55e'
    ctx.lineWidth = inZone ? 11 : 8
    ctx.beginPath(); ctx.arc(highBarX, highBarY, swingR, arcStart, arcEnd); ctx.stroke()

    if (animActive && action) {
      if (action.grade !== 'miss') {
        const gx = highBarX + (lowBarX - highBarX) * Math.sin(Math.PI * animU)
        const gy = highBarY + (lowBarY - highBarY) * Math.sin(Math.PI * animU) - Math.sin(Math.PI * animU) * 52
        drawArticulatedAthlete(ctx, gx, gy, 1.0, animU * Math.PI * 2, 0.65, 0, '#a855f7')
      } else {
        drawArticulatedAthlete(ctx, highBarX + 20, highBarY + animU * 82, 1.0, animU * 1.5, 0, 0, '#ef4444')
      }
    } else {
      const swingAngle = pos * Math.PI * 2
      const gx = highBarX + Math.cos(swingAngle) * swingR
      const gy = highBarY + Math.sin(swingAngle) * swingR
      drawArticulatedAthlete(ctx, gx, gy, 0.92, swingAngle + Math.PI / 2, 0.2, 0, inZone ? '#fde047' : '#ec4899')
      if (playing) {
        drawText(ctx, inZone ? '🔥 BUÔNG TAY NGAY!' : 'Chạm khi VĐV quét qua cung vàng', cx, height * 0.78, 13.5, inZone ? '#fde047' : '#e2e8f0')
      }
    }
  } else if (sport === 'figure skating women') {
    ctx.fillStyle = 'rgba(15,23,42,0.78)'
    ctx.strokeStyle = '#38bdf8'
    ctx.lineWidth = 1.5
    ctx.beginPath(); ctx.roundRect(width * 0.5 - 92, 102, 184, 24, 7); ctx.fill(); ctx.stroke()
    drawText(ctx, `ISU TES: 3A Triple Axel · GOE +${Math.min(5, streak + 1)}`, cx, 114, 11, '#7dd3fc', 'center', false)

    ctx.strokeStyle = 'rgba(186,230,253,0.4)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.ellipse(cx, cy + 44, width * 0.34, 34, 0, 0, Math.PI * 2)
    ctx.stroke()

    const skateX = cx
    const skateY = cy + 28
    const targetR = 26
    const outerBeatR = targetR * Math.max(0.7, 1 + Math.abs(center - pos) * 1.85)

    // Converging ice rhythm circles under skate blades
    ctx.strokeStyle = inZone ? '#4ade80' : '#38bdf8'
    ctx.lineWidth = 3.5
    ctx.beginPath(); ctx.arc(skateX, skateY + 26, targetR, 0, Math.PI * 2); ctx.stroke()

    ctx.strokeStyle = grade === 'perfect' ? '#fde047' : inZone ? '#22c55e' : 'rgba(255,255,255,0.72)'
    ctx.lineWidth = inZone ? 4 : 2.5
    ctx.beginPath(); ctx.arc(skateX, skateY + 26, outerBeatR, 0, Math.PI * 2); ctx.stroke()

    if (animActive && action) {
      const lift = action.grade !== 'miss' ? Math.sin(Math.PI * animU) * 68 : 12
      const spinScaleX = action.grade !== 'miss' ? Math.cos(animU * Math.PI * 7) : 1
      ctx.save()
      ctx.translate(skateX, skateY - lift)
      ctx.scale(Math.max(0.25, Math.abs(spinScaleX)) * (spinScaleX < 0 ? -1 : 1), 1)
      drawArticulatedAthlete(ctx, 0, 0, 1.05, action.grade === 'miss' ? 0.85 : 0, 0.25, now * 0.02, '#38bdf8')
      ctx.restore()
      if (action.grade !== 'miss') {
        drawText(ctx, '✨ 3.5x TRIPLE AXEL ✨', cx, cy - 42, 13, '#fde047')
      }
    } else {
      const glideOffset = Math.sin(pos * Math.PI * 2) * 12
      drawArticulatedAthlete(ctx, skateX + glideOffset, skateY, 1.0, glideOffset * 0.015, 0.15, now * 0.01, inZone ? '#fde047' : '#38bdf8')
      if (playing) {
        drawText(ctx, inZone ? '✨ BẬT NHẢY NGAY!' : 'Chạm khi vòng ngoài chạm khít vòng chân', cx, height * 0.78, 13.5, inZone ? '#fde047' : '#e2e8f0')
      }
    }
  }

  ctx.restore()
}

import { Camera, RotateCcw, Sparkles, SwitchCamera, Trophy, Volume2, VolumeX, X } from 'lucide-react'
import { Button } from '../ui/button'
import type { useCameraBackground } from './use-camera-background'

interface GameHudProps {
  score: number
  best: number
  streak: number
  counter?: string
  soundOn: boolean
  onToggleSound: () => void
  camera: ReturnType<typeof useCameraBackground>
  onReplay: () => void
  onClose?: () => void
}

const control = 'min-h-11 min-w-11 flex-col gap-1 rounded-xl border border-white/15 bg-white/5 px-0.5 py-1 text-[11px] leading-tight text-white enabled:hover:bg-white/15'

export function GameHud({ score, best, streak, counter, soundOn, onToggleSound, camera, onReplay, onClose }: GameHudProps) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 bg-slate-950 px-2 py-2 text-white">
      <div className="flex min-h-7 min-w-0 grow basis-full flex-wrap @2xl:basis-0 items-center gap-x-2 gap-y-1 px-1 text-xs font-semibold tabular-nums">
        <span className="text-sm text-emerald-300">Điểm: {score}</span>
        {best > 0 && (
          <span className="inline-flex items-center gap-1 text-amber-300" title="Kỷ lục máy này">
            <Trophy size={14} aria-hidden="true" /><span className="sr-only">Kỷ lục máy này:</span>{best}
          </span>
        )}
        {streak > 1 && (
          <span className="inline-flex items-center gap-1 text-orange-300" title="Chuỗi ghi điểm">
            <Sparkles size={14} aria-hidden="true" /><span className="sr-only">Chuỗi:</span>{streak}
          </span>
        )}
        {counter && (
          <span data-game-counter className="ml-auto rounded-lg bg-white/10 px-2 py-1 text-right">{counter}</span>
        )}
        {onClose && (
          <Button variant="ghost" className="ml-auto size-11 p-0" onClick={onClose} aria-label="Đóng trò chơi">
            <X size={16} />
          </Button>
        )}
      </div>
      <div data-game-hud="true" className="mx-auto grid w-full max-w-xs grid-cols-4 gap-1">
        <Button variant="ghost" data-hud-round="true" className={control} onClick={onToggleSound}
          aria-label={soundOn ? 'Tắt âm thanh' : 'Bật âm thanh'}>
          {soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
          Âm thanh
        </Button>
        <Button variant="ghost" data-hud-round="true" onClick={camera.toggle}
          className={`${control} ${camera.active ? 'border-emerald-300 bg-emerald-700 enabled:hover:bg-emerald-600' : ''}`}
          aria-label={camera.active ? 'Tắt camera thực tế' : 'Bật camera thực tế'}>
          <Camera size={16} />Camera
        </Button>
        <Button variant="ghost" data-hud-round="true" className={control} onClick={camera.flip}
          disabled={!camera.active} aria-label="Đổi camera trước/sau">
          <SwitchCamera size={16} />Đổi cam
        </Button>
        <Button variant="ghost" data-hud-round="true" className={control} onClick={onReplay} aria-label="Chơi lại">
          <RotateCcw size={16} />Chơi lại
        </Button>
      </div>
    </div>
  )
}

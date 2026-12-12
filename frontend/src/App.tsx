import { Component, Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  BookOpen,
  ChartNoAxesCombined,
  Layers,
  LoaderCircle,
  LogOut,
  Moon,
  RotateCcw,
  ScanLine,
  Sun,
  TriangleAlert,
  Wrench,
} from 'lucide-react'
import { Toaster, toast } from 'sonner'
import { BrandMark } from './components/brand-mark'
import { SportCanvasBackground } from './components/sport-canvas-background'
import { SportRuleDrawer } from './components/sport-rule-drawer'
import { Button } from './components/ui/button'
import {
  getHealth,
  getModels,
  isDevAuthenticated,
  selectModel,
  setDevToken,
  type HealthResponse,
  type ModelInfo,
} from './lib/api'
import { parseAppUrl, serializeAppUrl, type AppTab, type AppUrlState, type BulkSubView } from './lib/url-state'
import { cn } from './lib/utils'
import type { RulesNavigationTarget, RulesUrlSync } from './pages/rules'
import { ScanPage } from './pages/scan'

const BulkPage = lazy(() => import('./pages/bulk').then((m) => ({ default: m.BulkPage })))
const InsightsPage = lazy(() => import('./pages/insights').then((m) => ({ default: m.InsightsPage })))
const LibraryPage = lazy(() => import('./pages/library').then((m) => ({ default: m.LibraryPage })))
const RulesPage = lazy(() => import('./pages/rules').then((m) => ({ default: m.RulesPage })))
const SportExperiencePage = lazy(() => import('./components/sport-experience-page').then((m) => ({ default: m.SportExperiencePage })))

class LazyPage extends Component<{ label: string; children: ReactNode }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      // A failed import stays rejected in React.lazy until the document reloads.
      return (
        <div role="alert" className="space-y-4 rounded-3xl border border-border bg-card p-6 text-center">
          <p>Không tải được nội dung. Hãy kiểm tra kết nối rồi tải lại trang.</p>
          <Button onClick={() => window.location.reload()}>
            <RotateCcw size={16} aria-hidden="true" /> Tải lại trang
          </Button>
        </div>
      )
    }
    const fallback = (
      <div role="status" className="flex min-h-48 items-center justify-center gap-2 rounded-3xl border border-border bg-card/85 p-6 text-sm text-muted-foreground">
        <LoaderCircle size={18} className="motion-safe:animate-spin text-primary" aria-hidden="true" />
        <span>{this.props.label}</span>
      </div>
    )
    return <Suspense fallback={fallback}>{this.props.children}</Suspense>
  }
}

const tabs = [
  { id: 'scan', label: 'Phân loại & Giải thích', mobileLabel: 'Phân loại', icon: ScanLine },
  { id: 'bulk', label: 'Hàng loạt & Kho ảnh', mobileLabel: 'Kho ảnh', icon: Layers },
  { id: 'insights', label: 'Thống kê thực nghiệm', mobileLabel: 'Thống kê', icon: ChartNoAxesCombined },
  { id: 'explore', label: 'Khám phá', mobileLabel: 'Khám phá', icon: BookOpen },
] as const

type ThemeMode = 'light' | 'dark'
const THEME_KEY = 'sportsnap.theme'

function readTheme(): ThemeMode {
  try {
    const v = localStorage.getItem(THEME_KEY)
    if (v === 'dark') return 'dark'
  } catch { /* ignore */ }
  return 'light'
}

const THEME_LABELS: Record<ThemeMode, string> = {
  light: 'Sáng',
  dark: 'Tối',
}

function targetFromUrlState(parsed: AppUrlState, nonce: number): RulesNavigationTarget | null {
  if (parsed.tab !== 'explore') return null
  if (parsed.compare) {
    return { mode: 'compare', sportA: parsed.compare[0], sportB: parsed.compare[1], nonce }
  }
  if (parsed.sport) {
    return { mode: 'detail', sportKey: parsed.sport, nonce }
  }
  return { mode: 'browse', nonce }
}

function pushAppUrl(next: AppUrlState) {
  if (typeof window === 'undefined') return
  const targetUrl = serializeAppUrl(next)
  const currentUrl = `${window.location.pathname}${window.location.search}`
  if (currentUrl !== targetUrl) {
    window.history.pushState(next, '', targetUrl)
  }
}

function readInitialUrl(): AppUrlState {
  return typeof window === 'undefined'
    ? { tab: 'scan', sport: null, compare: null }
    : parseAppUrl(window.location.search)
}

export interface GameExperienceRequest {
  sport: string
  confidence?: number
  predictedLabel?: string
  top3?: ReadonlyArray<{ label: string; confidence: number }>
  classes?: readonly string[]
  onSelectSport?: (newLabel: string) => void
  onMarkNotSport?: () => void
}

function App() {
  const [isDevMode, setIsDevMode] = useState<boolean>(() => isDevAuthenticated())
  const [activeTab, setActiveTab] = useState<AppTab>(() => readInitialUrl().tab)
  const [bulkView, setBulkView] = useState<BulkSubView>(() => readInitialUrl().bulkView ?? 'bulk')
  const [theme, setTheme] = useState<ThemeMode>(readTheme)
  const [health, setHealth] = useState<{ status: 'checking' | 'ok' | 'degraded' | 'offline'; detail?: HealthResponse }>({ status: 'checking' })
  const [healthAttempt, setHealthAttempt] = useState(0)
  const [reconnectKey, setReconnectKey] = useState(0)
  const wasOfflineRef = useRef(false)
  const [models, setModels] = useState<ModelInfo[]>([])
  const [activeModelId, setActiveModelId] = useState<string | null>(null)
  const [loadingModels, setLoadingModels] = useState(true)
  const [switchingModel, setSwitchingModel] = useState(false)
  const [modelsError, setModelsError] = useState('')
  const [modelsAttempt, setModelsAttempt] = useState(0)
  const [ruleDrawerSport, setRuleDrawerSport] = useState<string | null>(null)
  const [rulesTarget, setRulesTarget] = useState<RulesNavigationTarget | null>(() => targetFromUrlState(readInitialUrl(), 1))
  const [pendingBulkFiles, setPendingBulkFiles] = useState<{ files: File[]; nonce: number } | null>(null)
  const [gameExperience, setGameExperience] = useState<GameExperienceRequest | null>(null)
  const navSequence = useRef(1)

  const navigateTab = useCallback((tab: AppTab, nextBulkView?: BulkSubView) => {
    setGameExperience(null)
    setActiveTab(tab)
    if (tab === 'bulk') {
      const resolvedView = nextBulkView ?? bulkView
      if (nextBulkView) setBulkView(nextBulkView)
      pushAppUrl({ tab: 'bulk', bulkView: resolvedView, sport: null, compare: null })
      return
    }
    pushAppUrl({ tab, sport: null, compare: null })
  }, [bulkView])

  const openRulesBrowse = useCallback(() => {
    setGameExperience(null)
    setRuleDrawerSport(null)
    setRulesTarget({ mode: 'browse', nonce: ++navSequence.current })
    setActiveTab('explore')
    pushAppUrl({ tab: 'explore', sport: null, compare: null })
  }, [])

  const openRuleDetail = useCallback((sportKey: string) => {
    setGameExperience(null)
    setRuleDrawerSport(null)
    setRulesTarget({ mode: 'detail', sportKey, nonce: ++navSequence.current })
    setActiveTab('explore')
    pushAppUrl({ tab: 'explore', sport: sportKey, compare: null })
  }, [])

  const openCompareRules = useCallback((sportA: string, sportB: string) => {
    setGameExperience(null)
    setRuleDrawerSport(null)
    setRulesTarget({ mode: 'compare', sportA, sportB, nonce: ++navSequence.current })
    setActiveTab('explore')
    pushAppUrl({ tab: 'explore', sport: null, compare: [sportA, sportB] })
  }, [])

  const handleRulesUrlSync = useCallback((next: RulesUrlSync) => {
    if (next.mode === 'detail') {
      pushAppUrl({ tab: 'explore', sport: next.sportKey, compare: null })
    } else if (next.mode === 'compare') {
      pushAppUrl({ tab: 'explore', sport: null, compare: [next.sportA, next.sportB] })
    } else {
      pushAppUrl({ tab: 'explore', sport: null, compare: null })
    }
  }, [])

  const forwardFilesToBulk = useCallback((selected: File[]) => {
    if (!selected.length) return
    setGameExperience(null)
    setRuleDrawerSport(null)
    setPendingBulkFiles({ files: selected, nonce: ++navSequence.current })
    setBulkView('bulk')
    setActiveTab('bulk')
    pushAppUrl({ tab: 'bulk', bulkView: 'bulk', sport: null, compare: null })
    const isZip = selected.length === 1 && selected[0].name.toLowerCase().endsWith('.zip')
    toast.info(
      isZip
        ? `Đã chuyển tệp ZIP "${selected[0].name}" sang Hàng loạt.`
        : `Đã chuyển ${selected.length} ảnh sang Hàng loạt — bấm "Bắt đầu phân loại" để chạy.`,
    )
  }, [])

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseAppUrl(window.location.search)
      setGameExperience(null)
      setRuleDrawerSport(null)
      setActiveTab(parsed.tab)
      if (parsed.tab === 'bulk') {
        setBulkView(parsed.bulkView ?? 'bulk')
      }
      if (parsed.tab === 'explore') {
        setRulesTarget(targetFromUrlState(parsed, ++navSequence.current))
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    getHealth(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setHealth(res.model_loaded ? { status: 'ok', detail: res } : { status: 'degraded', detail: res })
        if (wasOfflineRef.current) {
          wasOfflineRef.current = false
          setModelsAttempt((prev) => prev + 1)
          setReconnectKey((prev) => prev + 1)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          wasOfflineRef.current = true
          setHealth({ status: 'offline' })
        }
      })
    return () => controller.abort()
  }, [healthAttempt])

  useEffect(() => {
    if (health.status !== 'offline') return
    const timer = window.setTimeout(() => {
      setHealthAttempt((v) => v + 1)
    }, 3000)
    return () => window.clearTimeout(timer)
  }, [health.status, healthAttempt])

  useEffect(() => {
    const root = document.documentElement
    root.setAttribute('data-theme', theme)
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch { /* ignore */ }
  }, [theme])

  function cycleTheme() {
    setTheme((cur) => (cur === 'light' ? 'dark' : 'light'))
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        if (isDevMode) {
          setDevToken(null)
          setIsDevMode(false)
          toast.info('Đã thoát Chế độ Nhà phát triển.')
          setModelsAttempt((prev) => prev + 1)
        } else {
          const token = window.prompt('Nhập mã nhà phát triển (X-Dev-Token):')
          if (token && token.trim()) {
            setDevToken(token.trim())
            setIsDevMode(true)
            toast.success('Đã bật Chế độ Nhà phát triển.')
            setModelsAttempt((prev) => prev + 1)
          }
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isDevMode])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [activeTab, gameExperience])

  useEffect(() => {
    const controller = new AbortController()
    getModels(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        setModels(data.models)
        setActiveModelId(data.active_model_id)
        setModelsError('')
        setLoadingModels(false)
      })
      .catch((error) => {
        if (controller.signal.aborted) return
        setModelsError(error instanceof Error ? error.message : 'Không thể tải danh sách mô hình.')
        setLoadingModels(false)
      })
    return () => controller.abort()
  }, [modelsAttempt])

  const handleSelectModel = useCallback(async (modelId: string) => {
    setSwitchingModel(true)
    try {
      const result = await selectModel(modelId)
      setActiveModelId(result.active_model_id)
      setModels((prev) =>
        prev.map((item) => ({ ...item, active: item.id === result.active_model_id })),
      )
      toast.success(`Đã chuyển sang ${result.model.name}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể chuyển mô hình.')
    } finally {
      setSwitchingModel(false)
    }
  }, [])

  const handleExitDevMode = () => {
    setDevToken(null)
    setIsDevMode(false)
    toast.info('Đã chuyển về giao diện người dùng tiêu chuẩn.')
    setModelsAttempt((prev) => prev + 1)
  }

  const handleTriggerDevMode = () => {
    const token = window.prompt('Nhập mã nhà phát triển (X-Dev-Token):')
    if (token && token.trim()) {
      setDevToken(token.trim())
      setIsDevMode(true)
      toast.success('Đã bật Chế độ Nhà phát triển.')
      setModelsAttempt((prev) => prev + 1)
    }
  }

  const ThemeIcon = theme === 'dark' ? Moon : Sun

  return (
    <div className="relative flex min-h-svh flex-col md:block md:pl-64">
      <SportCanvasBackground />
      <a href="#main-content" className="sr-only z-50 rounded-xl bg-card p-4 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Đến nội dung chính
      </a>
      <main id="main-content" className="order-2 relative mx-auto w-full max-w-6xl px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-8 md:order-none md:py-10">
        {(health.status === 'offline' || health.status === 'degraded') && (
          <div
            role="status"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning-line bg-warning-surface px-4 py-3 text-xs sm:text-sm"
          >
            <p className="flex items-center gap-2 font-medium text-warning">
              <TriangleAlert size={16} className="shrink-0" aria-hidden="true" />
              {health.status === 'offline'
                ? 'Chưa kết nối được máy chủ nhận diện AI. Bạn vẫn có thể xem luật các môn trong mục Khám phá.'
                : health.detail?.reason === 'model_load_failed'
                  ? 'Hệ thống đang sẵn sàng nhưng không nạp được mô hình AI — hãy cập nhật môi trường backend (pip install -r requirements.txt, cần keras ≥ 3.13.2) và kiểm tra log máy chủ.'
                  : health.detail?.reason === 'model_missing'
                    ? 'Hệ thống đang sẵn sàng nhưng chưa tìm thấy tệp mô hình AI — kiểm tra backend/models/best_model.keras và MODEL_PATH trong tệp .env.'
                    : 'Hệ thống đang sẵn sàng nhưng mô hình AI chưa được nạp — chức năng nhận diện tạm thời chưa hoạt động.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setHealth({ status: 'checking' })
                setHealthAttempt((v) => v + 1)
                setModelsAttempt((v) => v + 1)
                setReconnectKey((v) => v + 1)
              }}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-warning-line bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary"
            >
              <RotateCcw size={13} aria-hidden="true" />
              Thử kết nối lại
            </button>
          </div>
        )}

        {gameExperience && (
          <LazyPage label="Đang tải trải nghiệm 3D…">
            <SportExperiencePage
              sport={gameExperience.sport}
              confidence={gameExperience.confidence}
              predictedLabel={gameExperience.predictedLabel}
              top3={gameExperience.top3}
              classes={gameExperience.classes}
              onBack={() => setGameExperience(null)}
              onChangeSport={gameExperience.onSelectSport}
              onMarkNotSport={gameExperience.onMarkNotSport}
              onOpenFullRule={openRuleDetail}
            />
          </LazyPage>
        )}

        {activeTab === 'scan' && (
          <div hidden={Boolean(gameExperience)} aria-hidden={Boolean(gameExperience)}>
            <ScanPage
              active={!gameExperience}
              activeModelId={activeModelId}
              models={models}
              loadingModels={loadingModels}
              switchingModel={switchingModel}
              modelsError={modelsError}
              onSelectModel={(id) => void handleSelectModel(id)}
              onRetryModels={() => setModelsAttempt((value) => value + 1)}
              isDevMode={isDevMode}
              onOpenRuleDetail={openRuleDetail}
              onOpenRuleDrawer={setRuleDrawerSport}
              onCompareRules={openCompareRules}
              onOpenRulesTab={openRulesBrowse}
              onOpenBulkTab={() => navigateTab('bulk', 'bulk')}
              onOpenGamePage={(req) => setGameExperience(req)}
              onForwardToBulk={forwardFilesToBulk}
            />
          </div>
        )}

        {!gameExperience && activeTab === 'bulk' && (
          <div>
            <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card/90 p-2" role="group" aria-label="Chế độ Hàng loạt và Kho ảnh">
              <button
                type="button"
                aria-pressed={bulkView === 'bulk'}
                onClick={() => navigateTab('bulk', 'bulk')}
                className={cn(
                  'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors sm:flex-none',
                  bulkView === 'bulk' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                Hàng loạt
              </button>
              <button
                type="button"
                aria-pressed={bulkView === 'library'}
                onClick={() => navigateTab('bulk', 'library')}
                className={cn(
                  'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors sm:flex-none',
                  bulkView === 'library' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                Kho ảnh
              </button>
            </div>
            <LazyPage key={bulkView} label="Đang tải Hàng loạt & Kho ảnh…">
              {bulkView === 'bulk' ? (
                <BulkPage
                  active={true}
                  incomingFiles={pendingBulkFiles}
                  onIncomingConsumed={() => setPendingBulkFiles(null)}
                  onOpenRuleDrawer={setRuleDrawerSport}
                />
              ) : (
                <LibraryPage
                  active={true}
                  isDevMode={isDevMode}
                  onOpenRuleDrawer={setRuleDrawerSport}
                />
              )}
            </LazyPage>
          </div>
        )}

        {!gameExperience && activeTab === 'insights' && (
          <LazyPage label="Đang tải Thống kê thực nghiệm…">
            <InsightsPage isDevMode={isDevMode} reconnectKey={reconnectKey} />
          </LazyPage>
        )}

        {!gameExperience && activeTab === 'explore' && (
          <LazyPage label="Đang tải cẩm nang Khám phá…">
            <RulesPage
              active={true}
              navigationTarget={rulesTarget}
              onUrlStateChange={handleRulesUrlSync}
            />
          </LazyPage>
        )}
      </main>

      <aside className="order-1 z-20 border-b border-border bg-card px-4 py-3 md:order-none md:fixed md:inset-y-0 md:left-0 md:flex md:w-64 md:flex-col md:border-r md:border-b-0 md:bg-card/95 md:px-4 md:py-6 md:backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault()
              navigateTab('scan')
            }}
            onDoubleClick={handleTriggerDevMode}
            title="SportSnap — Phân loại & Giải thích"
            aria-label="SportSnap, trang Phân loại & Giải thích"
            className="inline-flex items-center gap-3 rounded-xl md:px-2"
          >
            <BrandMark className="size-9 shrink-0" />
            <span className="text-lg font-semibold tracking-tight">SportSnap</span>
          </a>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={cycleTheme}
              aria-label={`Đổi giao diện (hiện tại: ${THEME_LABELS[theme]})`}
              title={`Giao diện: ${THEME_LABELS[theme]}`}
              className="inline-flex size-11 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground md:hidden"
            >
              <ThemeIcon size={18} aria-hidden="true" />
            </button>
            {isDevMode && (
              <button
                type="button"
                onClick={handleExitDevMode}
                title="Thoát Chế độ Nhà phát triển"
                className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-500 hover:bg-amber-500/20 md:hidden"
              >
                <LogOut size={12} /> Thoát
              </button>
            )}
          </div>
        </div>

        {isDevMode && (
          <div className="mt-3 hidden items-center justify-between rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-700 dark:text-amber-300 md:flex">
            <span className="inline-flex items-center gap-1 font-medium">
              <Wrench size={13} /> Chế độ Dev
            </span>
            <button
              type="button"
              onClick={handleExitDevMode}
              className="rounded px-1.5 py-0.5 text-[11px] underline hover:bg-amber-500/20"
            >
              Thoát
            </button>
          </div>
        )}

        <nav aria-label="Điều hướng chính" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:static md:mt-8 md:flex-col md:gap-1 md:border-0 md:pb-0">
          {tabs.map(({ id, label, mobileLabel, icon: Icon }) => {
            const current = activeTab === id
            return (
              <button
                key={id}
                type="button"
                aria-current={current ? 'page' : undefined}
                onClick={() => {
                  if (id === 'explore' && activeTab === 'explore' && !gameExperience) {
                    openRulesBrowse()
                  } else {
                    navigateTab(id)
                  }
                }}
                className={cn(
                  'relative flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 text-[10px] font-medium transition-colors duration-150 md:min-h-11 md:flex-none md:flex-row md:justify-start md:gap-3 md:rounded-xl md:px-3 md:text-sm',
                  current ? 'text-primary md:bg-primary-soft' : 'text-muted-foreground hover:text-foreground md:hover:bg-muted',
                )}
              >
                <span aria-hidden="true" className={cn('absolute inset-x-3 top-0 h-[3px] rounded-b-full bg-primary md:inset-x-auto md:inset-y-2 md:left-0 md:h-auto md:w-[3px] md:rounded-r-full md:rounded-bl-none', !current && 'hidden')} />
                <Icon size={20} aria-hidden="true" />
                <span className="truncate md:hidden">{mobileLabel}</span>
                <span className="hidden truncate md:inline">{label}</span>
              </button>
            )
          })}
        </nav>

        <div className="mt-auto hidden space-y-3 md:block">
          <button
            type="button"
            onClick={cycleTheme}
            aria-label={`Đổi giao diện (hiện tại: ${THEME_LABELS[theme]})`}
            className="flex min-h-10 w-full items-center justify-between rounded-xl border border-border bg-card px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
          >
            <span className="inline-flex items-center gap-2">
              <ThemeIcon size={15} aria-hidden="true" />
              Giao diện
            </span>
            <span className="text-foreground">{THEME_LABELS[theme]}</span>
          </button>
          <p className="px-2 text-xs leading-relaxed text-muted-foreground">
            Ảnh chỉ được gửi đến hệ thống để nhận diện.
          </p>
        </div>
      </aside>

      <SportRuleDrawer
        sportLabel={ruleDrawerSport}
        onClose={() => setRuleDrawerSport(null)}
        onOpenFullRule={openRuleDetail}
      />
      <Toaster position="top-right" richColors theme={theme} closeButton toastOptions={{ className: 'font-sans' }} />
    </div>
  )
}

export default App

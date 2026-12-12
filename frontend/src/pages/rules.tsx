import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  Flag,
  HelpCircle,
  Lightbulb,
  Link2,
  RotateCcw,
  Scale,
  Search,
  Shuffle,
  X,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { SportDiagram } from '../components/sport-diagram'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { SelectField } from '../components/ui/select-field'
import {
  COMPARE_PRESETS,
  SPORT_RULES,
  SPORT_RULE_CATEGORIES,
  filterSportRules,
  getRuleCategoryCounts,
  getSportRule,
  resolveSportRuleKey,
  type SportRule,
  type SportRuleCategory,
} from '../lib/sport-rules'
import { cn } from '../lib/utils'

export type RulesNavigationTarget =
  | { mode: 'browse'; nonce: number }
  | { mode: 'detail'; sportKey: string; nonce: number }
  | { mode: 'compare'; sportA: string; sportB: string; nonce: number }

export type RulesUrlSync =
  | { mode: 'browse' }
  | { mode: 'detail'; sportKey: string }
  | { mode: 'compare'; sportA: string; sportB: string }

type RulesMode = 'browse' | 'detail' | 'compare'
type DetailInnerTab = 'core' | 'fouls' | 'glossary' | 'quiz'

export function RulesPage({
  active = true,
  navigationTarget = null,
  onUrlStateChange,
}: {
  active?: boolean
  navigationTarget?: RulesNavigationTarget | null
  onUrlStateChange?: (next: RulesUrlSync) => void
}) {
  const [mode, setMode] = useState<RulesMode>('browse')
  const [category, setCategory] = useState<SportRuleCategory | 'all'>('all')
  const [search, setSearch] = useState('')
  const [selectedKey, setSelectedKey] = useState<string>(SPORT_RULES[0].key)
  const [detailTab, setDetailTab] = useState<DetailInnerTab>('core')
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({})
  const [compareA, setCompareA] = useState<string>('hockey')
  const [compareB, setCompareB] = useState<string>('field hockey')
  const [appliedNonce, setAppliedNonce] = useState(0)

  if (navigationTarget && navigationTarget.nonce !== appliedNonce) {
    setAppliedNonce(navigationTarget.nonce)
    if (navigationTarget.mode === 'browse') {
      setMode('browse')
    } else if (navigationTarget.mode === 'detail') {
      const resolved = getSportRule(navigationTarget.sportKey)
      if (resolved) {
        setSelectedKey(resolved.key)
        setDetailTab('core')
        setMode('detail')
      }
    } else if (navigationTarget.mode === 'compare') {
      const a = getSportRule(navigationTarget.sportA)
      const b = getSportRule(navigationTarget.sportB)
      if (a) setCompareA(a.key)
      if (b) setCompareB(b.key)
      setMode('compare')
    }
  }

  useEffect(() => {
    if (!navigationTarget) return
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [navigationTarget])

  const counts = useMemo(() => getRuleCategoryCounts(SPORT_RULES), [])
  const filtered = useMemo(
    () => filterSportRules(SPORT_RULES, category, search),
    [category, search],
  )

  function openBrowse() {
    setMode('browse')
    onUrlStateChange?.({ mode: 'browse' })
  }

  function openDetail(sportKey: string) {
    const resolved = getSportRule(sportKey)
    if (!resolved) return
    setSelectedKey(resolved.key)
    setDetailTab('core')
    setMode('detail')
    onUrlStateChange?.({ mode: 'detail', sportKey: resolved.key })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function openCompare(labelA: string, labelB: string) {
    const keyA = resolveSportRuleKey(labelA)
    const keyB = resolveSportRuleKey(labelB)
    const resolvedA = getSportRule(keyA)?.key ?? compareA
    const resolvedB = getSportRule(keyB)?.key ?? compareB
    setCompareA(resolvedA)
    setCompareB(resolvedB)
    setMode('compare')
    onUrlStateChange?.({ mode: 'compare', sportA: resolvedA, sportB: resolvedB })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (mode === 'detail') {
    const sport = getSportRule(selectedKey) ?? SPORT_RULES[0]
    const currentIndex = SPORT_RULES.findIndex((item) => item.key === sport.key)
    const prevSport = SPORT_RULES[(currentIndex - 1 + SPORT_RULES.length) % SPORT_RULES.length]
    const nextSport = SPORT_RULES[(currentIndex + 1) % SPORT_RULES.length]

    return (
      <RuleDetailView
        active={active}
        sport={sport}
        index={currentIndex}
        total={SPORT_RULES.length}
        prevSport={prevSport}
        nextSport={nextSport}
        detailTab={detailTab}
        quizAnswers={quizAnswers}
        onChangeDetailTab={setDetailTab}
        onPickQuiz={(qIndex, optIndex) =>
          setQuizAnswers((prev) => ({ ...prev, [`${sport.key}-${qIndex}`]: optIndex }))
        }
        onResetQuiz={() => {
          setQuizAnswers((prev) => {
            const next = { ...prev }
            sport.quiz.forEach((_, qIndex) => {
              delete next[`${sport.key}-${qIndex}`]
            })
            return next
          })
        }}
        onBack={openBrowse}
        onSelectSport={openDetail}
        onCompare={openCompare}
      />
    )
  }

  if (mode === 'compare') {
    const sportA = getSportRule(compareA) ?? SPORT_RULES[0]
    const sportB = getSportRule(compareB) ?? SPORT_RULES[1]
    return (
      <RuleCompareView
        active={active}
        sportA={sportA}
        sportB={sportB}
        onChangeA={(nextA) => {
          if (nextA === sportB.key) {
            setCompareA(nextA)
            setCompareB(sportA.key)
            onUrlStateChange?.({ mode: 'compare', sportA: nextA, sportB: sportA.key })
            return
          }
          setCompareA(nextA)
          onUrlStateChange?.({ mode: 'compare', sportA: nextA, sportB: sportB.key })
        }}
        onChangeB={(nextB) => {
          if (nextB === sportA.key) {
            setCompareA(sportB.key)
            setCompareB(nextB)
            onUrlStateChange?.({ mode: 'compare', sportA: sportB.key, sportB: nextB })
            return
          }
          setCompareB(nextB)
          onUrlStateChange?.({ mode: 'compare', sportA: sportA.key, sportB: nextB })
        }}
        onSwap={() => {
          setCompareA(sportB.key)
          setCompareB(sportA.key)
          onUrlStateChange?.({ mode: 'compare', sportA: sportB.key, sportB: sportA.key })
        }}
        onSelectPreset={openCompare}
        onOpenDetail={openDetail}
        onBackToBrowse={openBrowse}
      />
    )
  }

  const HeadingTag = active ? 'h1' : 'p'

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <HeadingTag className="font-display text-2xl leading-tight font-bold tracking-tight sm:text-3xl">
            Khám phá · Cẩm nang Luật 20 Môn Thể Thao
          </HeadingTag>
          <p className="mt-1 text-sm text-muted-foreground">
            Tra cứu nhanh Luật môn thi đấu, cách tính điểm, sơ đồ sân và mẹo phân biệt cho toàn bộ 20 môn thể thao.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Chế độ xem Luật môn"
          className="inline-flex rounded-xl border border-border bg-muted/70 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={true}
            onClick={openBrowse}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-card px-3 py-1.5 text-xs font-semibold text-foreground shadow-xs"
          >
            <BookOpen size={14} aria-hidden="true" />
            Danh sách 20 môn
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={false}
            onClick={() => openCompare(compareA, compareB)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
          >
            <Scale size={14} aria-hidden="true" />
            So sánh 2 môn
          </button>
        </div>
      </header>

      <Card className="space-y-3 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-60 flex-1">
            <Search
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Tìm kiếm môn thể thao, thuật ngữ hoặc quy tắc"
              placeholder="Tìm tên môn, thuật ngữ hoặc luật (vd: việt vị, 3 điểm, bóng đá, offside, puck…)"
              className="min-h-11 w-full rounded-xl border border-border bg-background/70 pr-10 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute top-1/2 right-2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc theo nhóm môn">
          {SPORT_RULE_CATEGORIES.map((cat) => {
            const active = category === cat.id
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(cat.id)}
                className={cn(
                  'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors',
                  active
                    ? 'border-primary bg-primary font-semibold text-primary-foreground'
                    : 'border-border bg-card text-muted-foreground hover:border-primary/60 hover:text-foreground',
                )}
              >
                <span>{cat.label}</span>
                <span className="tabular-nums opacity-80">({counts[cat.id]})</span>
              </button>
            )
          })}
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card className="rounded-2xl py-10 text-center">
          <p className="text-base font-semibold">Không tìm thấy môn phù hợp với &ldquo;{search}&rdquo;</p>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Thử từ khóa ngắn hơn như &ldquo;bóng&rdquo;, &ldquo;băng&rdquo;, &ldquo;gậy&rdquo;, &ldquo;penalty&rdquo; hoặc đặt lại bộ lọc.
          </p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => {
              setSearch('')
              setCategory('all')
            }}
          >
            Hiện toàn bộ 20 môn
          </Button>
        </Card>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Hiển thị <strong className="text-foreground tabular-nums">{filtered.length}</strong> / 20 môn thể thao ·
            Bấm vào thẻ bất kỳ để xem sơ đồ sân, luật đầy đủ &amp; quiz nhanh.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((sport) => (
              <button
                key={sport.key}
                type="button"
                onClick={() => openDetail(sport.key)}
                className="group flex h-full flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-primary hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <span
                    aria-hidden="true"
                    className="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-primary/25 bg-primary-soft text-2xl"
                  >
                    {sport.icon}
                  </span>
                  <span className="rounded-full bg-lane px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
                    {sport.catLabel}
                  </span>
                </div>

                <div className="w-full min-w-0">
                  <h2 className="text-base font-bold tracking-tight text-foreground group-hover:text-primary">
                    {sport.name}
                  </h2>
                  <p className="mt-0.5 truncate text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    {sport.federation}
                  </p>
                </div>

                <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                  {sport.summary}
                </p>

                <div className="mt-auto flex w-full flex-wrap gap-1.5 border-t border-border/60 pt-3">
                  <span className="max-w-full truncate rounded-md bg-lane px-2 py-1 text-[11px] font-medium text-foreground">
                    {sport.facts.players}
                  </span>
                  <span className="max-w-full truncate rounded-md bg-lane px-2 py-1 text-[11px] font-medium text-foreground">
                    {sport.facts.duration}
                  </span>
                </div>

                <div className="flex w-full items-center justify-between text-xs font-semibold text-primary">
                  <span>Xem sơ đồ &amp; luật chi tiết</span>
                  <ArrowRight
                    size={15}
                    aria-hidden="true"
                    className="transition-transform group-hover:translate-x-0.5"
                  />
                </div>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function RuleDetailView({
  active = true,
  sport,
  index,
  total,
  prevSport,
  nextSport,
  detailTab,
  quizAnswers,
  onChangeDetailTab,
  onPickQuiz,
  onResetQuiz,
  onBack,
  onSelectSport,
  onCompare,
}: {
  active?: boolean
  sport: SportRule
  index: number
  total: number
  prevSport: SportRule
  nextSport: SportRule
  detailTab: DetailInnerTab
  quizAnswers: Record<string, number>
  onChangeDetailTab: (tab: DetailInnerTab) => void
  onPickQuiz: (qIndex: number, optIndex: number) => void
  onResetQuiz: () => void
  onBack: () => void
  onSelectSport: (key: string) => void
  onCompare: (keyA: string, keyB: string) => void
}) {
  const answeredCount = sport.quiz.filter((_, qIdx) => quizAnswers[`${sport.key}-${qIdx}`] !== undefined).length
  const DetailHeadingTag = active ? 'h1' : 'p'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <Button variant="outline" onClick={onBack} className="min-h-10 px-3 text-xs">
          <ArrowLeft size={15} aria-hidden="true" />
          Danh sách 20 môn
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => onSelectSport(prevSport.key)}
            className="min-h-10 px-3 text-xs"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span aria-hidden="true">{prevSport.icon}</span>
            <span className="hidden sm:inline">{prevSport.name}</span>
          </Button>
          <span className="rounded-full bg-lane px-3 py-1 text-xs font-semibold text-muted-foreground tabular-nums">
            {index + 1} / {total}
          </span>
          <Button
            variant="outline"
            onClick={() => onSelectSport(nextSport.key)}
            className="min-h-10 px-3 text-xs"
          >
            <span className="hidden sm:inline">{nextSport.name}</span>
            <span aria-hidden="true">{nextSport.icon}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Button>
        </div>
      </div>

      <section className="rounded-3xl border border-border bg-gradient-to-br from-primary-soft/80 via-card to-card p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <span
              aria-hidden="true"
              className="flex size-16 shrink-0 items-center justify-center rounded-2xl border border-primary/25 bg-card text-4xl shadow-xs"
            >
              {sport.icon}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-primary/25 bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary">
                  {sport.catLabel}
                </span>
                <span className="rounded-full bg-lane px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                  Liên đoàn: {sport.federation}
                </span>
              </div>
              <DetailHeadingTag className="mt-1 font-display text-3xl leading-tight font-bold tracking-wide sm:text-4xl">
                {sport.name}
              </DetailHeadingTag>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => onCompare(sport.key, sport.confusedWith[0] ?? 'soccer')}
              className="min-h-10 px-3.5 text-xs"
            >
              <Scale size={15} aria-hidden="true" />
              So sánh môn
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                  void navigator.clipboard.writeText(window.location.href)
                    .then(() => toast.success('Đã sao chép liên kết luật môn!'))
                    .catch(() => toast.error('Không sao chép được liên kết.'))
                }
              }}
              className="min-h-10 px-3 text-xs"
              aria-label={`Sao chép liên kết luật môn ${sport.name}`}
            >
              <Link2 size={15} aria-hidden="true" />
              <span className="hidden sm:inline">Chia sẻ</span>
            </Button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {[
            { label: 'Đội hình / VĐV', value: sport.facts.players },
            { label: 'Thời lượng / Thể thức', value: sport.facts.duration },
            { label: 'Sân bãi / Môi trường', value: sport.facts.venue },
            { label: 'Dụng cụ thi đấu', value: sport.facts.equipment },
          ].map((fact) => (
            <div key={fact.label} className="rounded-2xl border border-border/70 bg-card/95 px-3.5 py-3">
              <span className="block text-[11px] font-medium text-muted-foreground">{fact.label}</span>
              <span className="mt-1 block text-xs font-bold text-foreground sm:text-sm">{fact.value}</span>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.95fr)]">
        <Card className="rounded-3xl p-5 sm:p-6">
          <div
            role="tablist"
            aria-label="Mục nội dung luật môn"
            className="mb-5 flex flex-wrap gap-1.5 border-b border-border/60 pb-4"
          >
            {(
              [
                { id: 'core', label: 'Luật & Tính điểm', icon: BookOpen },
                { id: 'fouls', label: `Lỗi & Phạt (${sport.fouls.length})`, icon: Flag },
                { id: 'glossary', label: 'Thuật ngữ & AI', icon: Lightbulb },
                { id: 'quiz', label: `Quiz nhanh (${sport.quiz.length})`, icon: HelpCircle },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const activeTab = detailTab === id
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab}
                  onClick={() => onChangeDetailTab(id)}
                  className={cn(
                    'inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors',
                    activeTab
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-lane/80 text-muted-foreground hover:border-primary/50 hover:text-foreground',
                  )}
                >
                  <Icon size={13} aria-hidden="true" />
                  {label}
                </button>
              )
            })}
          </div>

          {detailTab === 'core' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-sm font-bold">Mục tiêu thi đấu</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{sport.objective}</p>
              </div>

              <div>
                <h2 className="mb-2.5 text-sm font-bold">Hệ thống tính điểm</h2>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {sport.scoring.map((sc) => (
                    <div
                      key={sc.label}
                      className="rounded-2xl border border-primary/25 bg-primary-soft/60 p-3.5"
                    >
                      <span className="block text-xs font-medium text-muted-foreground">{sc.label}</span>
                      <span className="mt-0.5 block text-base font-extrabold text-primary tabular-nums">
                        {sc.value}
                      </span>
                      <p className="mt-1 text-xs leading-relaxed text-foreground/85">{sc.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h2 className="mb-2.5 text-sm font-bold">5 quy tắc quan trọng nhất</h2>
                <ol className="space-y-2.5">
                  {sport.rules.map((r, i) => (
                    <li
                      key={r.title}
                      className="flex items-start gap-3 rounded-2xl border border-border/60 bg-lane/70 p-3.5"
                    >
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground tabular-nums">
                        {i + 1}
                      </span>
                      <div>
                        <h3 className="text-sm font-bold text-foreground">{r.title}</h3>
                        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
                          {r.desc}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          )}

          {detailTab === 'fouls' && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Các lỗi vi phạm và hình thức xử phạt phổ biến trong thi đấu chính thức:
              </p>
              {sport.fouls.map((foul) => (
                <div key={foul.name} className="rounded-2xl border border-border bg-lane/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground">{foul.name}</h3>
                    <span
                      className={cn(
                        'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                        foul.severity === 'danger'
                          ? 'border-destructive/30 bg-destructive-surface text-destructive'
                          : foul.severity === 'warn'
                            ? 'border-warning-line bg-warning-surface text-warning'
                            : 'border-border bg-lane text-muted-foreground',
                      )}
                    >
                      {foul.severity === 'danger'
                        ? 'Lỗi nặng'
                        : foul.severity === 'warn'
                          ? 'Cảnh cáo / Phạt'
                          : 'Lỗi kỹ thuật'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
                    {foul.desc}
                  </p>
                </div>
              ))}
            </div>
          )}

          {detailTab === 'glossary' && (
            <div className="space-y-5">
              <div>
                <h2 className="mb-3 text-sm font-bold">Thuật ngữ thường gặp</h2>
                <dl className="grid gap-2.5 sm:grid-cols-2">
                  {sport.glossary.map((item) => (
                    <div key={item.term} className="rounded-2xl border border-border/60 bg-lane/70 p-3.5">
                      <dt className="text-sm font-bold text-primary">{item.term}</dt>
                      <dd className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.def}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div>
                <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold">
                  <Eye size={16} className="text-primary" aria-hidden="true" />
                  Đặc trưng thị giác (Góc nhìn Computer Vision)
                </h2>
                <div className="rounded-2xl border border-dashed border-primary/35 bg-primary-soft/45 p-4 text-sm leading-relaxed text-foreground">
                  {sport.aiCues}
                </div>
              </div>
            </div>
          )}

          {detailTab === 'quiz' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">
                  Kiểm tra nhanh kiến thức luật <strong className="text-foreground">{sport.name}</strong>:
                </p>
                {answeredCount > 0 && (
                  <Button variant="outline" onClick={onResetQuiz} className="min-h-9 px-3 py-1 text-xs">
                    <RotateCcw size={13} aria-hidden="true" />
                    Làm lại
                  </Button>
                )}
              </div>

              {sport.quiz.map((item, qIdx) => {
                const picked = quizAnswers[`${sport.key}-${qIdx}`]
                const answered = picked !== undefined
                return (
                  <div key={item.q} className="rounded-2xl border border-border/70 bg-lane/60 p-4">
                    <p className="text-sm font-bold text-foreground">
                      Câu {qIdx + 1}: {item.q}
                    </p>
                    <div className="mt-3 space-y-2">
                      {item.options.map((opt, optIdx) => {
                        const isCorrect = answered && optIdx === item.answer
                        const isWrong = answered && optIdx === picked && optIdx !== item.answer
                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={answered}
                            onClick={() => onPickQuiz(qIdx, optIdx)}
                            className={cn(
                              'flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium transition-colors sm:text-sm',
                              !answered &&
                                'border-border bg-card text-foreground hover:border-primary hover:bg-primary-soft/60',
                              isCorrect && 'border-primary bg-primary-soft font-semibold text-primary',
                              isWrong && 'border-destructive/50 bg-destructive-surface text-destructive',
                              answered && !isCorrect && !isWrong && 'border-border/50 bg-card/60 text-muted-foreground',
                            )}
                          >
                            <span>
                              {String.fromCharCode(65 + optIdx)}. {opt}
                            </span>
                            {isCorrect && <CheckCircle2 size={16} className="shrink-0" aria-hidden="true" />}
                            {isWrong && <XCircle size={16} className="shrink-0" aria-hidden="true" />}
                          </button>
                        )
                      })}
                    </div>
                    {answered && (
                      <div className="mt-3 rounded-xl border-l-4 border-primary bg-card p-3 text-xs leading-relaxed text-muted-foreground">
                        <strong className="text-foreground">
                          {picked === item.answer ? 'Chính xác!' : 'Chưa đúng:'}
                        </strong>{' '}
                        {item.explain}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </Card>

        <div className="space-y-4 lg:sticky lg:top-6">
          <Card className="rounded-3xl p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold">Sơ đồ khu vực thi đấu</h2>
              <span className="rounded-full bg-lane px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                Minh họa vạch sân
              </span>
            </div>
            <SportDiagram type={sport.diagramType} sportName={sport.name} />
            <div className="mt-3 flex flex-wrap gap-1.5">
              {sport.diagramLegend.map((item) => (
                <span key={item} className="rounded-lg bg-lane px-2.5 py-1 text-[11px] text-muted-foreground">
                  {item}
                </span>
              ))}
            </div>
          </Card>

          <Card className="rounded-3xl p-5">
            <h2 className="flex items-center gap-1.5 text-sm font-bold">
              <Shuffle size={15} className="text-primary" aria-hidden="true" />
              Môn dễ nhầm lẫn khi xem ảnh
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              So sánh nhanh luật và sân bãi với các môn có hình ảnh tương đồng:
            </p>
            <div className="mt-3 space-y-2">
              {sport.confusedWith.map((otherKey) => {
                const other = getSportRule(otherKey)
                if (!other) return null
                return (
                  <div
                    key={other.key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-lane/70 px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span aria-hidden="true" className="text-xl">
                        {other.icon}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-foreground">{other.name}</p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {other.facts.players} · {other.facts.venue}
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      onClick={() => onCompare(sport.key, other.key)}
                      className="min-h-8 shrink-0 px-2.5 py-1 text-xs"
                    >
                      So sánh
                    </Button>
                  </div>
                )
              })}
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

function RuleCompareView({
  active = true,
  sportA,
  sportB,
  onChangeA,
  onChangeB,
  onSwap,
  onSelectPreset,
  onOpenDetail,
  onBackToBrowse,
}: {
  active?: boolean
  sportA: SportRule
  sportB: SportRule
  onChangeA: (key: string) => void
  onChangeB: (key: string) => void
  onSwap: () => void
  onSelectPreset: (a: string, b: string) => void
  onOpenDetail: (key: string) => void
  onBackToBrowse: () => void
}) {
  const CompareHeadingTag = active ? 'h1' : 'p'
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <CompareHeadingTag className="font-display text-2xl leading-tight font-bold tracking-tight sm:text-3xl">
            So Sánh Luật 2 Môn Thể Thao
          </CompareHeadingTag>
          <p className="mt-1 text-sm text-muted-foreground">
            Đặt hai môn cạnh nhau để phân biệt nhanh đội hình, cách tính điểm và dấu hiệu nhận diện qua ảnh.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Chế độ xem Luật môn"
          className="inline-flex rounded-xl border border-border bg-muted/70 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={false}
            onClick={onBackToBrowse}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
          >
            <BookOpen size={14} aria-hidden="true" />
            Danh sách 20 môn
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={true}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-card px-3 py-1.5 text-xs font-semibold text-foreground shadow-xs"
          >
            <Scale size={14} aria-hidden="true" />
            So sánh 2 môn
          </button>
        </div>
      </header>

      <Card className="space-y-4 rounded-3xl p-5 sm:p-6">
        <div>
          <p className="mb-2 text-xs font-semibold text-muted-foreground">Các cặp dễ nhầm phổ biến:</p>
          <div className="flex flex-wrap gap-2">
            {COMPARE_PRESETS.map((preset) => {
              const active = sportA.key === preset.a && sportB.key === preset.b
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onSelectPreset(preset.a, preset.b)}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                    active
                      ? 'border-primary bg-primary-soft font-semibold text-primary'
                      : 'border-border bg-card text-foreground hover:border-primary/60',
                  )}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-[1fr_auto_1fr]">
          <SelectField
            ariaLabel="Chọn môn thứ nhất"
            value={sportA.key}
            onChange={onChangeA}
            options={SPORT_RULES.map((s) => ({
              value: s.key,
              label: `${s.icon} ${s.name}`,
            }))}
            className="h-11 w-full text-sm font-semibold"
          />

          <button
            type="button"
            onClick={onSwap}
            title="Hoán đổi hai môn"
            aria-label="Hoán đổi hai môn đang so sánh"
            className="mx-auto flex size-10 items-center justify-center rounded-full border border-primary/25 bg-primary-soft font-display text-sm font-bold text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
          >
            ⇄
          </button>

          <SelectField
            ariaLabel="Chọn môn thứ hai"
            value={sportB.key}
            onChange={onChangeB}
            options={SPORT_RULES.map((s) => ({
              value: s.key,
              label: `${s.icon} ${s.name}`,
            }))}
            className="h-11 w-full text-sm font-semibold"
          />
        </div>

        <p className="text-[11px] text-muted-foreground sm:hidden">
          Vuốt ngang bảng bên dưới để so sánh đầy đủ 2 cột →
        </p>
        <div className="overflow-x-auto rounded-2xl border border-border" tabIndex={0} role="region" aria-label="Bảng so sánh 2 môn thể thao">
          <table className="w-full min-w-[440px] border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="bg-primary-soft/75">
                <th scope="col" className="w-28 p-3 font-semibold text-muted-foreground sm:w-40 sm:p-3.5">
                  Tiêu chí
                </th>
                <th scope="col" className="p-3.5 font-bold text-foreground">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <span aria-hidden="true">{sportA.icon}</span> {sportA.name}
                    </span>
                    <Button
                      variant="outline"
                      onClick={() => onOpenDetail(sportA.key)}
                      className="min-h-8 px-2.5 py-1 text-xs"
                    >
                      Chi tiết →
                    </Button>
                  </div>
                </th>
                <th scope="col" className="p-3.5 font-bold text-foreground">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <span aria-hidden="true">{sportB.icon}</span> {sportB.name}
                    </span>
                    <Button
                      variant="outline"
                      onClick={() => onOpenDetail(sportB.key)}
                      className="min-h-8 px-2.5 py-1 text-xs"
                    >
                      Chi tiết →
                    </Button>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              <tr>
                <th scope="row" className="bg-lane/70 p-3.5 font-semibold text-muted-foreground">
                  Liên đoàn / Nhóm
                </th>
                <td className="p-3.5">{sportA.federation} · {sportA.catLabel}</td>
                <td className="p-3.5">{sportB.federation} · {sportB.catLabel}</td>
              </tr>
              <tr>
                <th scope="row" className="bg-lane/70 p-3.5 font-semibold text-muted-foreground">
                  Đội hình / Số người
                </th>
                <td className="p-3.5 font-bold">{sportA.facts.players}</td>
                <td className="p-3.5 font-bold">{sportB.facts.players}</td>
              </tr>
              <tr>
                <th scope="row" className="bg-lane/70 p-3.5 font-semibold text-muted-foreground">
                  Thời lượng / Thể thức
                </th>
                <td className="p-3.5">{sportA.facts.duration}</td>
                <td className="p-3.5">{sportB.facts.duration}</td>
              </tr>
              <tr>
                <th scope="row" className="bg-lane/70 p-3.5 font-semibold text-muted-foreground">
                  Sân bãi / Bề mặt
                </th>
                <td className="p-3.5">{sportA.facts.venue}</td>
                <td className="p-3.5">{sportB.facts.venue}</td>
              </tr>
              <tr>
                <th scope="row" className="bg-lane/70 p-3.5 font-semibold text-muted-foreground">
                  Dụng cụ chính
                </th>
                <td className="p-3.5">{sportA.facts.equipment}</td>
                <td className="p-3.5">{sportB.facts.equipment}</td>
              </tr>
              <tr>
                <th scope="row" className="bg-lane/70 p-3.5 font-semibold text-muted-foreground">
                  Cách tính điểm
                </th>
                <td className="space-y-1 p-3.5">
                  {sportA.scoring.map((sc) => (
                    <div key={sc.label}>
                      <strong className="text-primary">{sc.value}</strong> ({sc.label})
                    </div>
                  ))}
                </td>
                <td className="space-y-1 p-3.5">
                  {sportB.scoring.map((sc) => (
                    <div key={sc.label}>
                      <strong className="text-primary">{sc.value}</strong> ({sc.label})
                    </div>
                  ))}
                </td>
              </tr>
              <tr>
                <th scope="row" className="bg-lane/70 p-3.5 font-semibold text-muted-foreground">
                  Lỗi phạt tiêu biểu
                </th>
                <td className="p-3.5">
                  <strong>{sportA.fouls[0].name}:</strong>{' '}
                  <span className="text-muted-foreground">{sportA.fouls[0].desc}</span>
                </td>
                <td className="p-3.5">
                  <strong>{sportB.fouls[0].name}:</strong>{' '}
                  <span className="text-muted-foreground">{sportB.fouls[0].desc}</span>
                </td>
              </tr>
              <tr>
                <th scope="row" className="bg-lane/70 p-3.5 font-semibold text-muted-foreground">
                  Phân biệt qua ảnh
                </th>
                <td className="bg-primary-soft/45 p-3.5 leading-relaxed">{sportA.aiCues}</td>
                <td className="bg-primary-soft/45 p-3.5 leading-relaxed">{sportB.aiCues}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

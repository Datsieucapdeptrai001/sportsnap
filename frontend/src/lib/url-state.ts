export type AppTab = 'scan' | 'bulk' | 'insights' | 'explore'
export type BulkSubView = 'bulk' | 'library'

export interface AppUrlState {
  tab: AppTab
  sport: string | null
  compare: [string, string] | null
  bulkView?: BulkSubView
}

const VALID_TABS = new Set<AppTab>(['scan', 'bulk', 'insights', 'explore'])

export function parseAppUrl(search: string): AppUrlState {
  const params = new URLSearchParams(search)
  const rawTab = params.get('tab')

  if (rawTab === 'library') {
    return { tab: 'bulk', sport: null, compare: null, bulkView: 'library' }
  }

  let tab: AppTab = 'scan'
  if (rawTab === 'rules') {
    tab = 'explore'
  } else if (rawTab && VALID_TABS.has(rawTab as AppTab)) {
    tab = rawTab as AppTab
  }

  if (tab === 'bulk') {
    const rawView = params.get('view')
    if (rawView === 'library') {
      return { tab: 'bulk', sport: null, compare: null, bulkView: 'library' }
    }
    return { tab: 'bulk', sport: null, compare: null }
  }

  if (tab !== 'explore') {
    return { tab, sport: null, compare: null }
  }

  const rawCompare = params.get('compare')?.trim()
  if (rawCompare) {
    const parts = rawCompare.split(',').map((s) => s.trim()).filter(Boolean)
    if (parts.length >= 2 && parts[0] !== parts[1]) {
      return { tab: 'explore', sport: null, compare: [parts[0], parts[1]] }
    }
  }

  const rawSport = params.get('sport')?.trim()
  if (rawSport) {
    return { tab: 'explore', sport: rawSport, compare: null }
  }

  return { tab: 'explore', sport: null, compare: null }
}

export function serializeAppUrl(state: AppUrlState): string {
  if (state.tab === 'scan') {
    return '/'
  }
  const params = new URLSearchParams()
  params.set('tab', state.tab)
  if (state.tab === 'bulk' && state.bulkView === 'library') {
    params.set('view', 'library')
  }
  if (state.tab === 'explore') {
    if (state.compare && state.compare[0] && state.compare[1] && state.compare[0] !== state.compare[1]) {
      params.set('compare', `${state.compare[0]},${state.compare[1]}`)
    } else if (state.sport) {
      params.set('sport', state.sport)
    }
  }
  return `/?${params.toString()}`
}

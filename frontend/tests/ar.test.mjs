import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import {
  UNCERTAIN_AR_MESSAGE,
  createViewerLoader,
  getArAvailability,
  getCameraOverlayAsset,
  modelLoadProgress,
  modelSource,
  readAutoOpenArPreference,
  resolvePredictionForAr,
  saveAutoOpenArPreference,
  topSportSuggestions,
} from '../src/lib/ar.ts'
import { splitSportLabel, sportNamesVi, sportNameVi } from '../src/lib/sport-names.ts'

const manifest = JSON.parse(readFileSync(new URL('../public/models/manifest.json', import.meta.url), 'utf8'))
const assets = Object.fromEntries(Object.entries(manifest.models).map(([label, model]) => [label, { glb: `/models/${model.file}` }]))

test('Vietnamese display names cover all 26 manifest and training labels', () => {
  const labels = JSON.parse(readFileSync(new URL('../../backend/models/labels.json', import.meta.url), 'utf8'))
  assert.equal(labels.length, 20)
  for (const label of labels) assert.ok(Object.hasOwn(sportNamesVi, label), label)
  assert.deepEqual(Object.keys(sportNamesVi).sort(), Object.keys(manifest.models).sort())
  for (const label of Object.keys(manifest.models)) {
    assert.ok(sportNameVi(label).length > 0)
    assert.notEqual(sportNameVi(label), label)
  }
  assert.equal(sportNameVi('american football'), 'Bóng bầu dục Mỹ')
  assert.equal(sportNameVi('archery'), 'Bắn cung')
  assert.equal(sportNameVi('boxing'), 'Quyền anh')
  assert.equal(sportNameVi('tennis'), 'Quần vợt')
  assert.equal(sportNameVi('volleyball'), 'Bóng chuyền')
  assert.equal(sportNameVi('baseball'), 'Bóng chày')
  assert.equal(sportNameVi('basketball'), 'Bóng rổ')
  assert.equal(sportNameVi('football'), 'Bóng bầu dục Mỹ')
  assert.equal(sportNameVi('rugby'), 'Bóng bầu dục')
  assert.deepEqual(splitSportLabel('football'), { display: 'Bóng bầu dục Mỹ', raw: 'football' })
  assert.deepEqual(splitSportLabel('unknown sport'), { display: 'unknown sport', raw: null })
  assert.equal(sportNameVi('unknown sport'), 'unknown sport')
  assert.equal(sportNameVi('constructor'), 'constructor')
})

test('camera overlay shows the model only for certain results while the switch is on', () => {
  for (const label of Object.keys(assets)) {
    assert.equal(getCameraOverlayAsset({ label, is_uncertain: false }, true, assets), assets[label])
    assert.equal(getCameraOverlayAsset({ label, is_uncertain: true }, true, assets), null)
    assert.equal(getCameraOverlayAsset({ label, is_uncertain: false }, false, assets), null)
  }
  assert.deepEqual(getCameraOverlayAsset({ label: 'unknown sport', is_uncertain: false }, true, assets), { glb: '/models/unknown_sport.glb' })
  assert.equal(getCameraOverlayAsset({ label: 'unknown sport', is_uncertain: true }, true, assets), null)
  assert.equal(getCameraOverlayAsset(null, true, assets), null)
})

test('rescan clears the result; uncertain results stay hidden until user confirms a sport', () => {
  let result = { label: 'baseball', is_uncertain: false }
  assert.ok(getCameraOverlayAsset(result, true, assets))
  assert.equal(getCameraOverlayAsset(result, false, assets), null)
  assert.ok(getCameraOverlayAsset(result, true, assets))
  result = null // The scanner's reset callback clears the parent result without unmounting video.
  assert.equal(getCameraOverlayAsset(result, false, assets), null)
  assert.equal(getCameraOverlayAsset(result, true, assets), null)
  result = { label: 'field hockey', is_uncertain: true }
  assert.equal(getCameraOverlayAsset(result, true, assets), null)
  const confirmed = resolvePredictionForAr(result, 'soccer')
  assert.equal(getCameraOverlayAsset(confirmed, true, assets), assets.soccer)
})

test('resolvePredictionForAr keeps uncertain results gated until confirmed and unlocks chosen sport', () => {
  assert.equal(resolvePredictionForAr(null, null), null)
  assert.equal(resolvePredictionForAr(null, 'soccer'), null)

  const uncertain = { label: 'field hockey', is_uncertain: true }
  assert.deepEqual(resolvePredictionForAr(uncertain, null), {
    label: 'field hockey',
    is_uncertain: true,
    needsConfirmation: true,
    confirmedByUser: false,
  })
  assert.deepEqual(resolvePredictionForAr(uncertain, '   '), {
    label: 'field hockey',
    is_uncertain: true,
    needsConfirmation: true,
    confirmedByUser: false,
  })

  // Selecting suggestion #2 (soccer) unlocks AR for soccer.
  const pickedSecond = resolvePredictionForAr(uncertain, 'soccer')
  assert.deepEqual(pickedSecond, {
    label: 'soccer',
    is_uncertain: false,
    needsConfirmation: false,
    confirmedByUser: true,
  })
  assert.deepEqual(getArAvailability(pickedSecond.label, pickedSecond.is_uncertain, assets), {
    enabled: true,
    asset: assets.soccer,
    message: '',
  })

  // Confirming suggestion #1 also unlocks AR.
  const confirmedFirst = resolvePredictionForAr(uncertain, 'field hockey')
  assert.deepEqual(confirmedFirst, {
    label: 'field hockey',
    is_uncertain: false,
    needsConfirmation: false,
    confirmedByUser: true,
  })

  // Certain predictions do not require confirmation.
  assert.deepEqual(resolvePredictionForAr({ label: 'basketball', is_uncertain: false }, null), {
    label: 'basketball',
    is_uncertain: false,
    needsConfirmation: false,
    confirmedByUser: false,
  })
})

test('topSportSuggestions returns up to 3 deduplicated suggestions with top-1 fallback', () => {
  assert.deepEqual(
    topSportSuggestions({
      label: 'field hockey',
      confidence: 0.3809,
      top3: [
        { label: 'field hockey', confidence: 0.3809 },
        { label: 'soccer', confidence: 0.1196 },
        { label: 'high jump', confidence: 0.1019 },
        { label: 'golf', confidence: 0.05 },
      ],
    }),
    [
      { label: 'field hockey', confidence: 0.3809 },
      { label: 'soccer', confidence: 0.1196 },
      { label: 'high jump', confidence: 0.1019 },
    ],
  )
  assert.deepEqual(
    topSportSuggestions({
      label: 'soccer',
      confidence: 0.42,
      top3: [
        { label: 'soccer', confidence: 0.42 },
        { label: 'soccer', confidence: 0.42 },
        { label: 'field hockey', confidence: 0.2 },
      ],
    }),
    [
      { label: 'soccer', confidence: 0.42 },
      { label: 'field hockey', confidence: 0.2 },
    ],
  )
  assert.deepEqual(
    topSportSuggestions({ label: 'archery', confidence: 0.51 }),
    [{ label: 'archery', confidence: 0.51 }],
  )
})

test('auto-open preference defaults on, persists both choices and tolerates blocked storage', () => {
  const entries = new Map()
  const storage = { getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
  assert.equal(readAutoOpenArPreference(storage), true)
  saveAutoOpenArPreference(false, storage)
  assert.equal(readAutoOpenArPreference(storage), false)
  saveAutoOpenArPreference(true, storage)
  assert.equal(readAutoOpenArPreference(storage), true)
  const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  assert.equal(readAutoOpenArPreference(blocked), true)
  assert.doesNotThrow(() => saveAutoOpenArPreference(false, blocked))
})

for (const [label, model] of Object.entries(manifest.models)) {
  test(`${label}: a certain result enables AR at the exact manifest GLB path`, () => {
    const state = getArAvailability(label, false, assets)
    assert.equal(state.enabled, true)
    assert.equal(state.asset.glb, `/models/${model.file}`)
    assert.ok(existsSync(new URL(`../public${state.asset.glb}`, import.meta.url)))
    assert.equal(state.message, '')
  })
  test(`${label}: an uncertain result disables AR with a Vietnamese explanation`, () => {
    const state = getArAvailability(label, true, assets)
    assert.equal(state.enabled, false)
    assert.equal(state.message, UNCERTAIN_AR_MESSAGE)
  })
}

test('a label without a mapped model uses /models/<label>.glb when certain, and blocks AR when uncertain', () => {
  assert.equal(getArAvailability('unknown sport', true, assets).enabled, false)
  assert.equal(getArAvailability('unknown sport', false, assets).asset.glb, '/models/unknown_sport.glb')
  assert.equal(getArAvailability('Canoe  Slamon', false, {}).asset.glb, '/models/canoe_slamon.glb')
  for (const label of ['', 'constructor', 'toString', '__proto__', '../secrets']) {
    const state = getArAvailability(label, false, assets)
    assert.equal(state.enabled, true)
    assert.match(state.asset.glb, /^\/models\/[a-z0-9_]+\.glb$/)
  }
  assert.equal(getArAvailability('', false, assets).asset.glb, '/models/trophy.glb')
  assert.equal(getArAvailability('../secrets', false, assets).asset.glb, '/models/trophy.glb')
})

test('unsafe mapped paths are ignored in favour of the local convention path', () => {
  for (const glb of ['/models/../secrets.glb', 'https://example.com/model.glb', '/models/missing.usdz']) {
    assert.equal(getArAvailability('sport', false, { sport: { glb } }).asset.glb, '/models/sport.glb')
  }
  assert.equal(getArAvailability('sport', false, Object.create({ sport: { glb: 'https://x/y.glb' } })).asset.glb, '/models/sport.glb')
})

test('viewer library is lazy and shares one in-flight and successful import', async () => {
  let imports = 0
  let finish
  const loader = createViewerLoader(() => {
    imports++
    return new Promise((resolve) => { finish = resolve })
  })
  assert.equal(imports, 0)
  const first = loader()
  const second = loader()
  assert.equal(first, second)
  await Promise.resolve()
  assert.equal(imports, 1)
  finish()
  await first
  await loader()
  assert.equal(imports, 1)
})

test('a network/import error can be retried instead of poisoning later dialogs', async () => {
  let imports = 0
  const loader = createViewerLoader(async () => {
    if (++imports === 1) throw new Error('simulated network failure')
  })
  await assert.rejects(loader(), /network failure/)
  await loader()
  assert.equal(imports, 2)
})

test('a synchronous importer failure also permits retry', async () => {
  let imports = 0
  const loader = createViewerLoader(() => {
    if (++imports === 1) throw new Error('simulated import failure')
    return Promise.resolve()
  })
  await assert.rejects(loader(), /import failure/)
  await loader()
  assert.equal(imports, 2)
})

test('progress uses the real event fraction and clamps malformed/out-of-range values', () => {
  for (const [value, expected] of [[0, 0], [.427, 43], [1, 100], [-1, 0], [2, 100], [NaN, 0], [Infinity, 0], [undefined, 0], ['.5', 0]]) {
    assert.equal(modelLoadProgress(value), expected)
  }
})

test('GLB retries bypass cached failures while keeping the exact manifest file path', () => {
  const glb = assets[Object.keys(assets)[0]].glb
  assert.equal(modelSource(glb, 0), glb)
  const first = new URL(modelSource(glb, 1), 'https://sportsnap.example')
  const second = new URL(modelSource(glb, 2), 'https://sportsnap.example')
  assert.equal(first.pathname, glb)
  assert.equal(second.pathname, glb)
  assert.notEqual(first.href, second.href)
})

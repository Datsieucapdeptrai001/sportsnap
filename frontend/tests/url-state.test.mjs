import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveDefaultScanMode } from '../src/lib/scan-mode.ts'
import { parseAppUrl, serializeAppUrl } from '../src/lib/url-state.ts'

test('resolveDefaultScanMode opens camera on touch devices and gallery on desktop pointers', () => {
  assert.equal(resolveDefaultScanMode(true), 'camera')
  assert.equal(resolveDefaultScanMode(false), 'gallery')
})

test('parseAppUrl parses 4 tabs, legacy ?tab=rules/?tab=library/?tab=retrain fallbacks, sport detail, and rule comparison', () => {
  assert.deepEqual(parseAppUrl(''), { tab: 'scan', sport: null, compare: null })
  assert.deepEqual(parseAppUrl('?tab=unknown'), { tab: 'scan', sport: null, compare: null })
  assert.deepEqual(parseAppUrl('?tab=retrain'), { tab: 'scan', sport: null, compare: null })
  assert.deepEqual(parseAppUrl('?tab=bulk'), { tab: 'bulk', sport: null, compare: null })
  assert.deepEqual(parseAppUrl('?tab=bulk&view=library'), {
    tab: 'bulk',
    sport: null,
    compare: null,
    bulkView: 'library',
  })
  assert.deepEqual(parseAppUrl('?tab=library'), {
    tab: 'bulk',
    sport: null,
    compare: null,
    bulkView: 'library',
  })
  assert.deepEqual(parseAppUrl('?tab=insights'), { tab: 'insights', sport: null, compare: null })
  assert.deepEqual(parseAppUrl('?tab=explore'), { tab: 'explore', sport: null, compare: null })
  assert.deepEqual(parseAppUrl('?tab=rules'), { tab: 'explore', sport: null, compare: null })
  assert.deepEqual(parseAppUrl('?tab=explore&sport=basketball'), {
    tab: 'explore',
    sport: 'basketball',
    compare: null,
  })
  assert.deepEqual(parseAppUrl('?tab=rules&sport=basketball'), {
    tab: 'explore',
    sport: 'basketball',
    compare: null,
  })
  assert.deepEqual(parseAppUrl('?tab=explore&compare=hockey,field+hockey'), {
    tab: 'explore',
    sport: null,
    compare: ['hockey', 'field hockey'],
  })
  // Identical compare pair is ignored and falls back to explore browse
  assert.deepEqual(parseAppUrl('?tab=explore&compare=soccer,soccer'), {
    tab: 'explore',
    sport: null,
    compare: null,
  })
  // Non-explore tab ignores sport/compare params
  assert.deepEqual(parseAppUrl('?tab=scan&sport=basketball'), {
    tab: 'scan',
    sport: null,
    compare: null,
  })
})

test('serializeAppUrl produces clean shareable URLs and round-trips through parseAppUrl', () => {
  assert.equal(serializeAppUrl({ tab: 'scan', sport: null, compare: null }), '/')
  assert.equal(serializeAppUrl({ tab: 'bulk', sport: null, compare: null }), '/?tab=bulk')
  assert.equal(
    serializeAppUrl({ tab: 'bulk', bulkView: 'library', sport: null, compare: null }),
    '/?tab=bulk&view=library',
  )
  assert.equal(serializeAppUrl({ tab: 'insights', sport: null, compare: null }), '/?tab=insights')
  assert.equal(serializeAppUrl({ tab: 'explore', sport: null, compare: null }), '/?tab=explore')
  assert.equal(
    serializeAppUrl({ tab: 'explore', sport: 'archery', compare: null }),
    '/?tab=explore&sport=archery',
  )
  const compareUrl = serializeAppUrl({
    tab: 'explore',
    sport: null,
    compare: ['hockey', 'field hockey'],
  })
  assert.deepEqual(parseAppUrl(compareUrl.slice(1)), {
    tab: 'explore',
    sport: null,
    compare: ['hockey', 'field hockey'],
  })
})

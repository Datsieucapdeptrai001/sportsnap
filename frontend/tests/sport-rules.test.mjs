import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  COMPARE_PRESETS,
  SPORT_RULES,
  filterSportRules,
  getRuleCategoryCounts,
  getSportRule,
  resolveSportRuleKey,
  stripVietnameseDiacritics,
} from '../src/lib/sport-rules.ts'

const labelsFile = new URL('../../backend/models/labels.json', import.meta.url)
const trainingLabels = JSON.parse(readFileSync(labelsFile, 'utf8').replace(/^\uFEFF/, ''))

test('SPORT_RULES covers all 20 official training labels exactly once', () => {
  const ruleKeys = SPORT_RULES.map((rule) => rule.key).sort()
  assert.equal(SPORT_RULES.length, 20)
  assert.deepEqual(ruleKeys, [...trainingLabels].sort())
})

test('every sport rule has complete structured content, valid quiz answers, and valid confusedWith links', () => {
  for (const rule of SPORT_RULES) {
    assert.ok(rule.name.length > 0, rule.key)
    assert.ok(rule.federation.length > 0, rule.key)
    assert.ok(rule.summary.length > 10, rule.key)
    assert.ok(rule.objective.length > 10, rule.key)
    assert.ok(rule.scoring.length >= 2, `${rule.key} scoring`)
    assert.ok(rule.rules.length >= 5, `${rule.key} rules`)
    assert.ok(rule.fouls.length >= 3, `${rule.key} fouls`)
    assert.ok(rule.glossary.length >= 4, `${rule.key} glossary`)
    assert.ok(rule.aiCues.length > 15, `${rule.key} aiCues`)
    assert.ok(rule.diagramLegend.length >= 3, `${rule.key} diagramLegend`)
    assert.equal(rule.quiz.length, 2, `${rule.key} quiz length`)

    for (const q of rule.quiz) {
      assert.equal(q.options.length, 3, `${rule.key} quiz options`)
      assert.ok(q.answer >= 0 && q.answer <= 2, `${rule.key} quiz answer index`)
      assert.ok(q.explain.length > 10, `${rule.key} quiz explain`)
    }

    assert.ok(rule.confusedWith.length >= 1, `${rule.key} confusedWith`)
    for (const other of rule.confusedWith) {
      assert.ok(getSportRule(other), `${rule.key} broken confusedWith: ${other}`)
      assert.notEqual(other, rule.key, `${rule.key} self confusedWith`)
    }
  }
})

test('legacy football alias resolves to american football rule', () => {
  assert.equal(resolveSportRuleKey('football'), 'american football')
  assert.equal(getSportRule('football')?.key, 'american football')
  assert.equal(getSportRule('  BASKETBALL  ')?.key, 'basketball')
  assert.equal(getSportRule('unknown_sport'), null)
  assert.equal(getSportRule(null), null)
})

test('category counts add up to all 20 sports and filterSportRules filters cleanly', () => {
  const counts = getRuleCategoryCounts(SPORT_RULES)
  assert.equal(counts.all, 20)
  assert.equal(counts.team + counts['combat-speed'] + counts.individual, 20)
  assert.equal(filterSportRules(SPORT_RULES, 'team', '').length, counts.team)
  assert.equal(filterSportRules(SPORT_RULES, 'combat-speed', '').length, counts['combat-speed'])
  assert.equal(filterSportRules(SPORT_RULES, 'individual', '').length, counts.individual)
})

test('diacritic-insensitive Vietnamese and English rule search matches names, rules, and glossary', () => {
  assert.equal(stripVietnameseDiacritics('Đánh gôn & Bóng đá'), 'danh gon & bong da')

  const soccerHits = filterSportRules(SPORT_RULES, 'all', 'bong da')
  assert.ok(soccerHits.some((r) => r.key === 'soccer'))

  const offsideHits = filterSportRules(SPORT_RULES, 'all', 'viet vi')
  assert.ok(offsideHits.some((r) => r.key === 'soccer'))
  assert.ok(offsideHits.some((r) => r.key === 'hockey'))

  const puckHits = filterSportRules(SPORT_RULES, 'all', 'puck')
  assert.ok(puckHits.some((r) => r.key === 'hockey'))

  const fosburyHits = filterSportRules(SPORT_RULES, 'all', 'fosbury')
  assert.deepEqual(fosburyHits.map((r) => r.key), ['high jump'])

  assert.equal(filterSportRules(SPORT_RULES, 'all', 'khongtontai12345').length, 0)
})

test('compare presets reference valid distinct sports', () => {
  assert.ok(COMPARE_PRESETS.length >= 4)
  for (const preset of COMPARE_PRESETS) {
    assert.ok(getSportRule(preset.a), preset.a)
    assert.ok(getSportRule(preset.b), preset.b)
    assert.notEqual(preset.a, preset.b)
  }
})

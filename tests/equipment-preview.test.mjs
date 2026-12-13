import assert from 'node:assert/strict'
import test from 'node:test'
import { previewEffects, previewPlacement } from '../src/equipment-preview.ts'
import ordinary from '../src/equipment.json' with { type: 'json' }
import midway from '../src/midway.json' with { type: 'json' }

test('preview groups both kinds of effects without changing the description', () => {
  const { effects } = ordinary.items.item_abyssal_blade.details
  assert.deepEqual(previewEffects(effects), { active: [effects[0]], passive: [effects[1]], other: [] })
  const { effects: switchEffects } = ordinary.items.item_radiance.details
  assert.deepEqual(previewEffects(switchEffects).active, switchEffects)
  const { effects: upgrade } = ordinary.items.item_travel_boots.details
  assert.deepEqual(previewEffects(upgrade).passive, upgrade)
  const { effects: summon } = midway.items.item_necronomicon.details
  assert.deepEqual(previewEffects(summon).active, summon)
  assert.deepEqual(previewEffects(undefined), { active: [], passive: [], other: [] })
})

test('placement flips to the left by the right boundary and keeps the tooltip clear of the anchor', () => {
  const screen = { width: 1280, height: 720 }
  const card = { width: 340, height: 410 }
  const right = { left: 1130, right: 1230, top: 580, bottom: 660 }
  const placement = previewPlacement(right, card, screen)
  assert.ok(placement.left + card.width < right.left)
  assert.ok(placement.top + card.height <= screen.height - 10)
  const left = { ...right, left: 30, right: 130 }
  assert.ok(previewPlacement(left, card, screen).left > left.right)
})

test('a tall tooltip in a narrow viewport takes the larger vertical space and can scroll', () => {
  const screen = { width: 390, height: 600 }
  const card = { width: 362, height: 500 }
  const anchor = { left: 152, top: 405, right: 230, bottom: 475 }
  const result = previewPlacement(anchor, card, screen)
  assert.ok(result.left >= 10 && result.left + card.width <= screen.width - 10)
  assert.ok(result.top >= 10)
  assert.ok(result.top + result.maxHeight < anchor.top)
  assert.ok(result.maxHeight > 300 && result.maxHeight < card.height)
})

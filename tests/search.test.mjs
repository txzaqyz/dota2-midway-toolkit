import assert from 'node:assert/strict'
import { test } from 'node:test'
import ordinary from '../src/equipment.json' with { type: 'json' }
import midway from '../src/midway.json' with { type: 'json' }
import { buildSearchKeys, createEquipmentSearch } from '../src/search.ts'
import { createIndexedSearch } from '../src/search-index.ts'

const items = [...Object.values(ordinary.items), ...Object.values(midway.items)]
const search = createEquipmentSearch(items)

test('预生成索引保留每件装备的中文、拼音、等级和排序', () => {
  const keys = JSON.parse(JSON.stringify(buildSearchKeys(items.toReversed())))
  const indexed = createIndexedSearch(items, keys)
  for (const item of items) {
    const terms = keys[item.name]
    assert.equal(terms.length, 3)
    for (const query of terms) assert.ok(indexed(query).includes(item))
  }
  for (const query of ['辉耀', 'hy', 'huiyao', 'h', '达贡之神力(5级)']) {
    const rank = (terms) => terms.includes(query) ? 3 : terms.some((key) => key.startsWith(query)) ? 2
      : terms.some((key) => key.includes(query)) ? 1 : 0
    const expected = items.filter(({ name }) => rank(keys[name]))
      .sort((a, b) => rank(keys[b.name]) - rank(keys[a.name]))
    assert.deepEqual(indexed(query), expected)
  }
})

test('Chinese, full pinyin and initials rank the matching item ahead of its recipe', () => {
  for (const query of ['辉耀', 'huiyao', 'hy', 'Hui YaO', ' H Y ']) {
    assert.equal(search(query)[0]?.name, 'item_radiance', query)
  }
})

test('partial pinyin matches both prefixes and syllables in the middle of a name', () => {
  assert.equal(search('shanbi')[0]?.name, 'item_talisman_of_evasion')
  assert.ok(search('bihufu').some(({ name }) => name === 'item_talisman_of_evasion'))
})

test('search indexes mode items and preserves Chinese equipment level labels', () => {
  assert.equal(search('Mo Gui Yi Zhi')[0]?.name, 'item_dc_devils_will')
  assert.equal(search('达贡之神力 (5级)')[0]?.name, 'item_dagon_5')
})

test('clearing the query restores the full inventory in its original order', () => {
  assert.deepEqual(search('zzzzzz'), [])
  assert.deepEqual(search(''), items)
  assert.deepEqual(search(' \t '), items)
})

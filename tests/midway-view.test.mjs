import test from 'node:test'
import assert from 'node:assert/strict'
import { graph as raw, midwayHeroes as sourceHeroes } from '../src/equipment.ts'
import { catalogGroups, graph, midwayHeroes } from '../src/midway-view.ts'
import { createCatalogIndex, filterCatalog, equipmentSeries, sortBySeriesPrice } from '../src/catalog.ts'
import { itemLabel, traceItem } from '../src/graph.ts'
import { itemModeViews } from '../src/item-mode.ts'
import { createEquipmentSearch } from '../src/search.ts'
import rules from '../src/midway-view.json' with { type: 'json' }

const items = [...graph.items.values()]
const index = createCatalogIndex(graph,items)
const keys = list => list.map(item=>item.name)
test('仅保留奇境英雄池并集，图鉴统一使用奇境资料，不影响指令图', () => {
  assert.equal(items.length,183)
  assert.equal(raw.items.size,218)
  assert.deepEqual(new Set(keys(items)), new Set(midwayHeroes.flatMap(h=>h.items)))
  assert.equal(new Set(items.map(itemLabel)).size,items.length)
  for (const item of items) {
    const original = raw.items.get(item.name)
    assert.ok(!item.scroll)
    assert.equal(item.mode,'midway')
    assert.deepEqual(itemModeViews(item,['midway']),itemModeViews(original,['midway']))
    assert.equal(item.details,original.midway ? original.midway.details : original.details)
    assert.ok(Number.isFinite(item.details.cost))
    traceItem(graph,item.name)
  }
  const search = createEquipmentSearch(items)
  assert.deepEqual(keys(search('kuanrongzhixue')),['item_dc_boots_of_bearing'])
  assert.equal(search('远行鞋').length,0)
  assert.ok(graph.incoming.get('item_dc_boots_of_bearing').some(e=>e.source==='item_dc_tranquil_boots'))
  for (const key of ['item_buckler','item_headdress','item_ring_of_basilius']) {
    assert.ok(raw.incoming.get(key).length)
    assert.equal(graph.incoming.get(key).length,0)
  }
})
test('31 位英雄在筛选后分区互斥且完整，价格按可见系列降序', () => {
  const series = equipmentSeries(graph)
  assert.equal(rules.antiques.length,36)
  assert.equal(midwayHeroes.length,31)
  for (const hero of midwayHeroes) {
    const source = sourceHeroes.find(h=>h.id===hero.id)
    const names = new Set(source.items.map(k=>rules.aliases[k]??k))
    assert.deepEqual(new Set(hero.items), names)
    for (const stages of [[],['final'],['base','intermediate']]) {
      const matches = filterCatalog(index,{hero,modes:['midway'],stages,uses:[]})
      if (!stages.length) assert.deepEqual(new Set(keys(matches)),names)
      const groups = catalogGroups(matches,true)
      assert.deepEqual(keys(groups.flatMap(g=>g.items)).sort(),keys(matches).sort())
      groups.forEach((group,i)=>{
        const seen = new Set()
        let last, peak = Infinity, cost = Infinity
        for (const item of group.items) {
          assert.equal(item.quality==='古董',i===1)
          const key = series.get(item.name) ?? item.name
          if (key!==last) {
            assert.ok(!seen.has(key))
            seen.add(key)
            assert.ok(item.details.cost<=peak)
            peak = item.details.cost
          } else assert.ok(item.details.cost<=cost)
          last=key
          cost=item.details.cost
        }
      })
    }
  }
})
test('鞋类、跳刀与对剑连续；缺少价格的独立项排在末尾',()=>{
  const list=keys(catalogGroups(items,false)[0].items)
  const series=equipmentSeries(graph)
  for (const root of ['item_boots','item_blink','item_sange']) {
    const group=list.filter(key=>series.get(key)===root)
    assert.ok(group.length>=4)
    assert.deepEqual(list.slice(list.indexOf(group[0]),list.indexOf(group[0])+group.length),group)
  }
  const rows=[{name:'x'},{name:'y',details:{cost:0}}]
  assert.deepEqual(keys(sortBySeriesPrice(rows,series)),['y','x'])
})

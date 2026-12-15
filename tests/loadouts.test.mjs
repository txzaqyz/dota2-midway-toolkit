import assert from 'node:assert/strict'
import test from 'node:test'
import { createDisplayGraph } from '../src/graph.ts'
import { captureGear, restoreGear, decodeLoadouts, moveGear, selectionGear, saveDraft } from '../src/loadouts.ts'
import { updateTabs } from '../src/tabs.ts'

const items = Object.fromEntries(['ore','gem','ring','staff','crown'].map((name,id) =>
  [name, { name, id, label:name, scroll:false }]))
const recipes = { staff: [[{ item:'ore', count:2 }],[{ item:'gem', count:1 }]], crown:[[{item:'staff',count:1}]] }
const graph = createDisplayGraph(items, recipes)
const saved = captureGear(graph, 'crown', new Map([['staff',1]]))
const ring = captureGear(graph, 'ring')
const set = { id:'one', hero:'mars', title:'出装', gear:[ring,saved] }

test('拓扑另存保留同名套装，指定覆盖只替换对应英雄的目标，保留顺序和配方', () => {
  const draft = { ...set, id:'', gear:[saved,ring] }
  const copies = saveDraft([set],draft)
  assert.equal(copies.length,2)
  assert.notEqual(copies[0].id,set.id)
  const changed = saveDraft(copies,{...draft,title:' 更新 '},set.id)
  assert.equal(changed[0],copies[0])
  assert.deepEqual(changed[1],{...set,title:'更新',gear:[saved,ring]})
  assert.equal(restoreGear(graph,changed[1].gear).targets[0].choices.get('staff'),1)
  assert.throws(()=>saveDraft([set],{...draft,hero:'axe'},set.id))
  assert.throws(()=>saveDraft([set],{...draft,gear:[]}))
})

test('同英雄多套存档往返，调整顺序不修改原记录，异常存档不静默覆盖', () => {
  const all = [set,{...set,id:'two',title:'另一套'}]
  assert.deepEqual(decodeLoadouts(JSON.stringify(all)), all)
  assert.deepEqual(moveGear(set.gear,1,0), [saved,ring])
  assert.equal(set.gear[0],ring)
  assert.throws(()=>decodeLoadouts('[{}]'))
  assert.throws(()=>decodeLoadouts('x'))
  assert.deepEqual(decodeLoadouts(null),[])
})
test('版本变化按材料找到新配方序号，移除装备和失效配方分别提示', () => {
  const changed = createDisplayGraph(items,{...recipes,staff:[...recipes.staff].reverse()})
  const {targets, warnings} = restoreGear(changed,[saved, {...ring,name:'gone'},saved])
  assert.equal(targets.length,1)
  assert.equal(targets[0].choices.get('staff'),0)
  assert.equal(warnings.length,1)
  const removed = restoreGear(createDisplayGraph(items,{...recipes,staff:[recipes.staff[0]]}),[saved])
  assert.equal(removed.targets[0].choices.size,0)
  assert.equal(removed.warnings.length,1)
})
test('恢复顺序、复用标签并还原各自配方，不改写已有融合快照', () => {
  const prev = {open:['crown','ore','ring'], choices:{crown:new Map([['staff',0]])}}
  const merged = updateTabs(prev,{type:'merge'})
  const action = {type:'restore',targets:restoreGear(graph,set.gear).targets}
  const next = updateTabs(merged,action)
  assert.deepEqual(next.open,['ore','ring','crown','fusion-1'])
  assert.equal(next.active,'ring')
  assert.equal(next.choices.crown.get('staff'),1)
  assert.equal(next.fusion[0].choices.get('staff'),0)
  assert.deepEqual(updateTabs(next,action).open,next.open)
  assert.equal(updateTabs(next,{type:'restore',targets:[]}),next)
})

test('首页多选草稿沿用套装的组件配方，新增项采用其当前标签配方，原套装不变', () => {
  const before = JSON.stringify(set)
  const gear = selectionGear(graph, new Set(['crown','staff']), set, {
    crown:new Map([['staff',0]]), staff:new Map([['staff',1]])
  })
  assert.deepEqual(gear.map(g=>g.name), ['crown','staff'])
  assert.deepEqual(restoreGear(graph,gear).targets.map(t=>t.choices.get('staff')), [1,1])
  assert.equal(JSON.stringify(set),before)
})

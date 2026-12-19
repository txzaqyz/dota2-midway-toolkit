import assert from 'node:assert/strict'
import test from 'node:test'
import { createGraph } from '../src/graph.ts'
import { graph as live } from '../src/midway-view.ts'
import { scrollFee } from '../src/equipment.ts'
import { getFusionLayout } from '../src/layout.ts'
import { purchases, emptyProgress } from '../src/purchase.ts'
import { saveMatch, readMatch } from '../src/purchase-session.ts'

const part = (item, count = 1) => ({ item, count })
const graph = createGraph(Object.fromEntries(['ore','ring','staff','a','b','upgrade'].map((name,id) =>
  [name,{ name, id, label:name, details:{cost:10} }])), {
  staff: [[part('ore',2)],[part('ore',3), part('ring')]],
  a: [[part('staff')]], b: [[part('staff')]], upgrade: [[part('a'),part('ring')]],
})
const routes = [{name:'a'}, {name:'b', choices:new Map([['staff',1]])}]
const calc = (progress=emptyProgress(), targets=routes) =>
  purchases(graph,targets,progress,(n,v)=>n==='staff'? v?7:5 : 0)
const draw = (progress) => getFusionLayout(graph,routes,JSON.parse(calc(progress).visibility))

test('两套配方逐份展开，不计额外升级，部分购买后合成与取消不重复抵扣', () => {
  const plan=calc()
  assert.equal(plan.total,72)
  assert.equal(plan.counts.get('ore').total,5)
  assert.ok(!plan.counts.has('upgrade'))
  const first=calc(plan.change('ore',1))
  assert.equal(first.total,62)
  const next=calc(first.change('staff',1))
  assert.equal(next.total,47)
  assert.equal(next.remaining[0].count,3)
  assert.equal(calc(next.change('staff',-1)).total,62)
  const done=calc(next.change('b',1))
  assert.equal(done.total,0)
  assert.equal(calc(done.change('b',-1)).total,47)
})

test('完成第二条路线优先消耗共享已购物品，保留另一条路径的需求', () => {
  const p=calc(calc().change('ore',1))
  const done=calc(p.change('b',1))
  assert.equal(done.total,25)
  assert.equal(calc(done.change('b',-1)).total,62)
  assert.equal(calc(done.change('ore',1)).total,15)
  assert.equal(calc(done.change('ore',-1)).total,25)
})

test('折叠按路线裁剪，保留共享材料，展开不改变进度，全部完成可隐藏', async () => {
  const p=calc().change('staff',1)
  const view=await draw(p)
  const edge=view.edges.find(e=>e.id==='ore:staff')
  assert.deepEqual(edge.data.uses.map(u=>u.owner.name),['b'])
  assert.equal(view.nodes.filter(n=>n.id==='ore').length,1)
  const expanded={...p,expanded:new Set(['staff'])}
  assert.equal((await draw(expanded)).edges.find(e=>e.id==='ore:staff').data.uses.length,2)
  assert.equal(calc(expanded).total,calc(p).total)
  const hidden=await draw({...p,hide:true})
  assert.ok(hidden.nodes.some(n=>n.id==='staff'))
  assert.ok(!hidden.edges.some(e=>e.id==='staff:a'))
  const both=calc(calc().change('a',1)).change('b',1)
  const all=await draw({...both,hide:true})
  assert.equal(all.nodes.length,0)
})

test('图例聚焦后只完成指定路线的配方，其他路线保持可购', async () => {
  const p=calc().change('staff',1,'b')
  assert.equal(calc(p).total,25)
  assert.equal(calc(p).countFor('staff','b').done,1)
  assert.equal(calc(p).countFor('staff','a').done,0)
  assert.equal((await draw(p)).edges.find(e=>e.id==='ore:staff').data.uses[0].owner.name,'a')
})

test('重新融合保留相同材料，剔除删除路线与已切换的配方材料', () => {
  const p=calc(calc().change('ring',1)).change('ore',1)
  assert.equal(calc(p,[routes[0]]).total,15)
  assert.equal(calc(p,[{name:'b'}]).valid.size,0)
  assert.equal(calc(p,[...routes].reverse()).total,52)
})

test('真实图纸逐层计费，购买基础材料后仍需支付图纸', () => {
  const run=p=>purchases(live,[{name:'item_bracer'}],p,scrollFee)
  let plan=run(emptyProgress())
  assert.equal(plan.fees,210)
  assert.equal(plan.total,live.items.get('item_bracer').details.cost)
  for(const row of plan.remaining) plan=run(plan.change(row.item.name,row.count))
  assert.equal(plan.total,210)
  assert.equal(run(plan.change('item_bracer',1)).total,0)
})

test('对局存储恢复配方与已购数量，重置不写永久套装', t => {
  const store=new Map()
  const old=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage')
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
    getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k),
  }})
  t.after(()=>{if(old) Object.defineProperty(globalThis,'sessionStorage',old);else delete globalThis.sessionStorage})
  const p=calc().change('ore',2)
  assert.ok(saveMatch(graph,routes,p,{hero:'ursa'}))
  const saved=readMatch(graph)
  assert.equal(saved.context.hero,'ursa')
  assert.equal(calc(saved.progress,saved.tabs.fusion).total,52)
  saveMatch(graph)
  assert.equal(readMatch(graph),undefined)
})

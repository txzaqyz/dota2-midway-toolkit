import test from 'node:test'
import assert from 'node:assert/strict'
import { optimize, evaluate, defaults } from '../src/augment-calculator.ts'

test('远古品质 1 至 7 槽的最优收益和代表排列', () => {
  const paths = ['B','BA','BAB','BABA','BABAB','BABABG','BABABAB']
  const totals = ['125','281.25','562.5','718.75','1000','1168.75','1437.5']
  paths.forEach((path, i) => {
    const result = optimize(defaults, i + 1)
    assert.equal(result.plans[0].path, path)
    assert.equal(result.plans[0].total, totals[i])
    assert.equal(result.plans.length, Math.min(10, (i+2)*(i+3)/2))
    assert.equal(result.plans[0].gap, '0')
  })
  assert.equal(optimize(defaults, 6).plans[0].factor, '12.6875')
})

test('逐槽只放大 B，首尾不连，显示值独立向上取整', () => {
  for (const [path, total] of Object.entries({
    AB:'281.25', GB:'181.25', ABA:'437.5', GBG:'237.5',
    ABG:'337.5', BAG:'337.5', BGA:'181.25', BBAB:'687.5', BBGBB:'725',
  })) assert.equal(evaluate(defaults, path).total, total, path)
  const { slots } = evaluate(defaults, 'ABG')
  assert.deepEqual(slots.map(s => s.display), ['125','338','45'])
  assert.equal(slots[1].adjacent,'125')
  assert.equal(slots[1].global,'45')
})

test('零值保留并列组合，小数精确计算，非法输入不参与排名', () => {
  const zero = optimize({B:'0',A:'0',G:'0'}, 3).plans
  assert.equal(new Set(zero.map(p => [p.b,p.a,p.g].join())).size, 10)
  assert.ok(zero.every(p => p.total === '0' && p.factor === '1'))
  const exact = evaluate({B:'.1',A:'0.01',G:'0'},'BA')
  assert.equal(exact.total,'0.10001')
  assert.equal(evaluate({B:'100',A:'10',G:'0'}, 'BA').slots[0].display, '110')
  for (const value of ['-1','',' ','.','NaN','Infinity','1.2.3','1e2']) {
    assert.throws(() => optimize({...defaults,A:value},6))
  }
  for (const n of [0,8,2.5,NaN]) assert.throws(() => optimize(defaults,n))
  for (const path of ['','BBBBBBBB','BX']) assert.throws(() => evaluate(defaults,path))
})

// 仅测试枚举所有排列，按数量组合独立保留最高收益。
test('随机百分比各槽位的前十组合与全部实际排列对照', () => {
  let seed = 42
  const random = () => String((seed = seed * 16807 % 2147483647) % 2501 / 10)
  for (let n = 1; n <= 7; n++) for (let trial = 0; trial < 10; trial++) {
    const rates = {B:random(), A:random(), G:random()}
    const best = new Map()
    function visit(path) {
      if (path.length < n) {
        for (const k of 'BAG') visit(path+k)
        return
      }
      const g = path.split('G').length-1
      let score = 0
      for (let i=0;i<n;i++) if (path[i]==='B') {
        const neighbors = Number(path[i-1]==='A') + Number(path[i+1]==='A')
        score += Number(rates.B)*(1+g*rates.G/100+neighbors*rates.A/100)
      }
      const key = [...path].sort().join('')
      best.set(key,Math.max(score,best.get(key) ?? 0))
    }
    visit('')
    const ranked = [...best.values()].sort((x,y)=>y-x)
    const { plans } = optimize(rates,n)
    plans.forEach((p,i) => {
      assert.ok(Math.abs(Number(p.total)-ranked[i]) < 1e-8)
      assert.ok(Math.abs(Number(p.total)-best.get([...p.path].sort().join(''))) < 1e-8)
      assert.equal(evaluate(rates,p.path).total,p.total)
      assert.equal(p.path.length,n)
      assert.ok(Math.abs(Number(p.gap)-(ranked[0]-ranked[i])) < 1e-8)
    })
  }
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { describeIcon, matchImage } from '../src/image-match.ts'

function render(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data.set([...paint(x, y), 255], (y * width + x) * 4)
    }
  }
  return { width, height, data }
}

const width = 44
const height = 32
const paints = [
  (x, y) => [x < 18 ? 235 : 55, 40 + y * 4, 30],
  (x, y) => [65, y < 11 ? 175 : 55, 235 - x * 4],
  (x, y) => [125, x + y < 33 ? 45 : 235, 55 + y * 3],
]
const names = ['first', 'second', 'third']
const icons = paints.map((paint, index) => describeIcon([names[index]], render(width, height, paint)))

function compose(positions) {
  return render(115, 90, (x, y) => {
    const position = positions.find(({ left, top }) => x >= left && x < left + width && y >= top && y < top + height)
    return position ? paints[position.icon](x - position.left, y - position.top) : [8, 10, 12]
  })
}

test('finds and orders icons from left to right and top to bottom', () => {
  const image = compose([{ left: 60, top: 50, icon: 0 }, { left: 60, top: 5, icon: 1 }, { left: 5, top: 7, icon: 2 }])
  const result = matchImage(image, icons)
  assert.deepEqual(result.matches.map(({ item }) => item), ['third', 'second', 'first'])
  assert.ok(result.matches.every(({ confidence }) => confidence >= 99))
})

test('非纯色背景下的多尺度滑窗匹配保持图标顺序和置信度', () => {
  const image = render(136, 72, (x, y) => {
    if (y >= 20 && y < 20 + height) {
      if (x >= 10 && x < 10 + width) return paints[1](x - 10, y - 20)
      if (x >= 75 && x < 75 + width) return paints[0](x - 75, y - 20)
    }
    return [x * 13 % 120, y * 11 % 127, (x + y) * 9 % 100]
  })
  const result = matchImage(image, icons)
  assert.deepEqual(result.matches.map(({ item }) => item), ['second', 'first'])
  assert.ok(result.matches.every(({ confidence }) => confidence >= 90))
})

test('相邻格中的同名装备保留各自的检测框', () => {
  const image = compose([{ left: 5, top: 5, icon: 1 }, { left: 52, top: 5, icon: 1 }])
  assert.deepEqual(matchImage(image, icons).matches.map(({ item }) => item), ['second', 'second'])
})

test('leaves a shared icon unconfirmed even when its image matches exactly', () => {
  const image = compose([{ left: 5, top: 5, icon: 0 }])
  const shared = { ...icons[0], names: ['first', 'another'] }
  const result = matchImage(image, [shared, ...icons.slice(1)])
  assert.equal(result.matches.length, 1)
  assert.equal(result.matches[0].item, undefined)
  assert.equal(result.matches[0].confidence, 100)
  assert.deepEqual(result.matches[0].candidates.map(c => c.item).slice(0,2), ['first', 'another'])
})

test('渐变背景的多行图标支持不同位置的文字底板，未知图标保留裁剪和候选', () => {
  const image = render(161, 94, (x,y) => {
    const col = Math.floor((x-6)/52), row = Math.floor((y-9)/42)
    const u = x-6-col*52, v = y-9-row*42
    if (col<0 || col>2 || row<0 || row>1 || u>=width || v>=height) return [12+y,8,16+y/2]
    if (col===1 && row===1) return [215,215,215]
    const left = col===0 ? 0 : 23, top = row===0 ? 0 : 21
    if (u>=left && u<left+21 && v>=top && v<top+11) {
      return u%6===1 && v%10>1 ? [255,255,255] : [5,5,5]
    }
    return paints[col](u,v)
  })
  const {matches} = matchImage(image,icons)
  assert.deepEqual(matches.map(m=>m.item),['first','second','third','first',undefined,'third'])
  assert.deepEqual(matches[4].crop,{x:58,y:51,width,height})
  assert.equal(matches[4].candidates.length,3)
  assert.ok(matches[4].candidates.every((c,i,list)=>!i || list[i-1].confidence>=c.confidence))
})

test('高分近似图标不自动勾选，保留前三个不同候选', () => {
  const near = describeIcon(['near'],render(width,height,(x,y)=>paints[0](x,y).map(v=>v+2)))
  const {matches} = matchImage(compose([{left:5,top:5,icon:0}]),[...icons,near])
  assert.equal(matches.length,1)
  assert.equal(matches[0].item,undefined)
  assert.deepEqual(matches[0].candidates.slice(0,2).map(c=>c.item),['first','near'])
})

test('外框和渐变不能让完整的一行或一列提前结束检测，空格不补图标', () => {
  for (const [cols, rows, horizontal] of [[4, 3, false], [2, 4, true]]) {
    const w = 22 + cols*50, h = 22 + rows*39
    const image = render(w, h, (x, y) => {
      const edge = Math.min(x,y,w-1-x,h-1-y)
      if (edge < 4) return [16,10,21]
      if (edge < 6) return [240,183,50]
      const col = Math.floor((x-14)/50), row = Math.floor((y-14)/39)
      const u = x-14-col*50, v = y-14-row*39
      if (col>=0 && row>=0 && col<cols && row<rows && u<width && v<height &&
          !(col===cols-1 && row===rows-1)) {
        return paints[(col+row*cols)%3](u,v)
      }
      const t = horizontal ? x/w : y/h
      return [12+36*t,10,18+22*t]
    })
    const {matches} = matchImage(image, icons)
    assert.deepEqual(matches.map(m=>m.item), Array.from({length:cols*rows-1},(_,i)=>names[i%3]))
  }
})

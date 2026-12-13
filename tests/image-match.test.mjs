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
})

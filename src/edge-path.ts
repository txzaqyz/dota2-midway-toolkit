import type { XYPosition } from '@xyflow/react'

// stops 为本条边独有的端口与通道上下沿。以向上的距离为参数求 x，端口切线竖直。
export function fusionSlopes(stops: XYPosition[], passages: [number, number][]) {
  const start = stops[0], end = stops.at(-1)!
  const span = start.y - end.y
  const ideal = (y: number) => {
    const t = (start.y - y) / span
    return start.x + (end.x - start.x) * t * t * (3 - 2 * t)
  }
  for (const [index, [left, right]] of passages.entries()) {
    const i = 2 * index + 1
    const bottom = stops[i], top = stops[i + 1]
    const a = ideal(bottom.y), b = ideal(top.y)
    if (Math.min(a, b) >= left && Math.max(a, b) <= right) {
      bottom.x = a
      if (top !== end) top.x = b
      continue
    }
    // 向前后路径柔和展开，给切线保留余量，避免两端都被截到同一侧边界。
    const center = bottom.x
    const approach = (x: number) => {
      const room = (x < center ? center - left : right - center) * 0.8
      return center + room * Math.tanh((x - center) * 0.32 / room)
    }
    bottom.x = approach(stops[i - 1].x)
    if (top !== end) top.x = approach(stops[i + 2].x)
  }

  // 非均匀三次样条的三对角方程。全程无阻时恰好重现同一条三次贝塞尔曲线。
  const slopes = new Array<number>(stops.length).fill(0)
  const upper = slopes.slice()
  for (let i = 1; i < stops.length - 1; i++) {
    const p = stops[i - 1], q = stops[i], r = stops[i + 1]
    const h = p.y - q.y, k = q.y - r.y
    const divisor = 2 * (h + k) - k * upper[i - 1]
    upper[i] = h / divisor
    slopes[i] = (3 * (k * (q.x - p.x) / h + h * (r.x - q.x) / k) - k * slopes[i - 1]) / divisor
  }
  for (let i = stops.length - 2; i > 0; i--) slopes[i] -= upper[i] * slopes[i + 1]

  // 让通道内的两个控制点也处于安全区。相邻曲段共用限幅后的斜率。
  for (const [index, [left, right]] of passages.entries()) {
    const i = 2 * index + 1
    const bottom = stops[i], top = stops[i + 1]
    const h = (bottom.y - top.y) / 3
    slopes[i] = Math.max((left - bottom.x) / h, Math.min((right - bottom.x) / h, slopes[i]))
    slopes[i + 1] = Math.max((top.x - right) / h, Math.min((top.x - left) / h, slopes[i + 1]))
  }
  return slopes
}

export function toBezierPath(points: XYPosition[]) {
  if (points.length < 4 || (points.length - 1) % 3 !== 0) return undefined

  const coordinates = points.map(({ x, y }) => `${Number(x.toFixed(3))},${Number(y.toFixed(3))}`)
  const commands = [`M ${coordinates[0]}`]
  // Each cubic supplies two controls and an endpoint after the start.
  for (let index = 1; index < coordinates.length; index += 3) {
    commands.push(`C ${coordinates[index]} ${coordinates[index + 1]} ${coordinates[index + 2]}`)
  }
  return commands.join(' ')
}

export type Pixels = { width: number; height: number; data: Uint8ClampedArray }
export type Crop = { x: number; y: number; width: number; height: number }
export type ImageMatch = { crop: Crop; item?: string; confidence: number }
export type ImageResults = { width: number; height: number; matches: ImageMatch[] }

const coarseGrid = 3
const fineColumns = 12
const fineRows = 8
const iconRatio = 88 / 64
const minimumScore = 0.79
const minimumMargin = 0.05
const inkMargin = 0.1

// Integral RGB channels make each patch average independent of the crop size.
function createSampler({ width, height, data }: Pixels) {
  const stride = width + 1
  const red = new Int32Array(stride * (height + 1))
  const green = new Int32Array(red.length)
  const blue = new Int32Array(red.length)
  for (let y = 1; y <= height; y++) {
    let r = 0, g = 0, b = 0
    for (let x = 1; x <= width; x++) {
      const pixel = ((y - 1) * width + x - 1) * 4
      const alpha = data[pixel + 3] / 255
      const cell = y * stride + x
      r += Math.round(data[pixel] * alpha)
      g += Math.round(data[pixel + 1] * alpha)
      b += Math.round(data[pixel + 2] * alpha)
      red[cell] = red[cell - stride] + r
      green[cell] = green[cell - stride] + g
      blue[cell] = blue[cell - stride] + b
    }
  }

  return (crop: Crop, columns: number, rows: number, output = new Float32Array(columns * rows * 3)) => {
    let index = 0
    for (let row = 0; row < rows; row++) {
      const y1 = Math.round(crop.y + crop.height * (inkMargin + row * (1 - 2 * inkMargin) / rows))
      const y2 = Math.min(height, Math.max(y1 + 1, Math.round(crop.y + crop.height * (inkMargin + (row + 1) * (1 - 2 * inkMargin) / rows))))
      for (let column = 0; column < columns; column++) {
        const x1 = Math.round(crop.x + crop.width * (inkMargin + column * (1 - 2 * inkMargin) / columns))
        const x2 = Math.min(width, Math.max(x1 + 1, Math.round(crop.x + crop.width * (inkMargin + (column + 1) * (1 - 2 * inkMargin) / columns))))
        const a = y1 * stride + x1, b = y1 * stride + x2
        const c = y2 * stride + x1, d = y2 * stride + x2
        const size = (x2 - x1) * (y2 - y1)
        output[index++] = (red[d] - red[b] - red[c] + red[a]) / size
        output[index++] = (green[d] - green[b] - green[c] + green[a]) / size
        output[index++] = (blue[d] - blue[b] - blue[c] + blue[a]) / size
      }
    }
    return output
  }
}

// 截图滑窗逐个比较粗特征。连续存储并在距离不可能更小时提前转到下一张图标。
function closestDistance(sample: Float32Array, library: Float32Array, best: number) {
  const size = sample.length
  for (let start = 0; start < library.length; start += size) {
    let sum = 0
    for (let i = 0; i < size; i += 3) {
      sum += (sample[i] - library[start + i]) ** 2
      sum += (sample[i + 1] - library[start + i + 1]) ** 2
      sum += (sample[i + 2] - library[start + i + 2]) ** 2
      if (sum >= best) break
    }
    if (sum < best) best = sum
  }
  return best
}

// 同一细特征会参与多次比较，平方和与均值项只计算一次。
function fineFeature(values: Float32Array) {
  let squares = 0, sum = 0
  for (let i = 0; i < values.length; i++) {
    squares += values[i] * values[i]
    sum += values[i]
  }
  return { values, squares, sum, variance: squares - sum * sum / values.length }
}

type Feature = ReturnType<typeof fineFeature>

function similarity(a: Feature, b: Feature) {
  const count = a.values.length
  let ab = 0
  for (let i = 0; i < count; i++) ab += a.values[i] * b.values[i]
  const rmse = Math.sqrt((a.squares + b.squares - 2 * ab) / count)
  const variation = Math.sqrt(Math.max(0, a.variance * b.variance))
  const correlation = variation > 0 ? Math.max(0, (ab - a.sum * b.sum / count) / variation) : 0
  return 0.55 * Math.max(0, 1 - rmse / 115) + 0.45 * correlation
}

type Reference = { names: string[]; coarse: Float32Array; fine: Feature }

export function describeIcon(names: string[], pixels: Pixels): Reference {
  const sample = createSampler(pixels)
  const crop = { x: 0, y: 0, width: pixels.width, height: pixels.height }
  return { names, coarse: sample(crop, coarseGrid, coarseGrid), fine: fineFeature(sample(crop, fineColumns, fineRows)) }
}

function backgroundRegions(image: Pixels, color: number[]) {
  const { width, height, data } = image
  const size = width * height
  const marked = new Uint8Array(size)
  const queue = new Int32Array(size)
  const crops: Crop[] = []
  for (let point = 0; point < size; point++) marked[point] = Number(matchesBackground(data, point * 4, color))
  for (let first = 0; first < size; first++) {
    if (marked[first]) continue
    marked[first] = 1
    queue[0] = first
    let length = 1, minX = width, maxX = 0, minY = height, maxY = 0
    function visit(point: number) {
      if (marked[point]) return
      marked[point] = 1
      queue[length++] = point
    }
    for (let index = 0; index < length; index++) {
      const point = queue[index]
      const x = point % width, y = Math.floor(point / width)
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
      if (x > 0) visit(point - 1)
      if (x + 1 < width) visit(point + 1)
      if (y > 0) visit(point - width)
      if (y + 1 < height) visit(point + width)
    }
    const w = maxX - minX + 1, h = maxY - minY + 1
    if (w >= 14 && h >= 10 && w / h >= 1.05 && w / h <= 1.75 && length >= w * h * 0.56) {
      crops.push({ x: minX, y: minY, width: w, height: h })
    }
  }
  return crops
}

function matchesBackground(data: Uint8ClampedArray, offset: number, color: number[]) {
  return data[offset + 3] < 30 || color.every((value, channel) => Math.abs(value - data[offset + channel]) <= 14)
}

function borderRegions(image: Pixels) {
  const { width, height, data } = image
  const perimeter: number[] = []
  for (let x = 0; x < width; x += 3) perimeter.push(x, (height - 1) * width + x)
  for (let y = 0; y < height; y += 3) perimeter.push(y * width, y * width + width - 1)
  const color = [0, 1, 2].map((channel) => {
    const samples = perimeter.map((point) => data[point * 4 + channel]).sort((a, b) => a - b)
    return samples[Math.floor(samples.length / 2)]
  })
  const flat = perimeter.filter((point) => matchesBackground(data, point * 4, color)).length >= perimeter.length * 0.82
  return { crops: flat ? backgroundRegions(image, color) : [], flat }
}

function hudBackdrops({ width, height, data }: Pixels) {
  // Repeated flat patches identify inventory panel backgrounds even when the
  // edges of the screenshot are covered by terrain, units or other UI.
  const tones = new Map<number, { color: number[]; count: number }>()
  for (let y = 0; y + 3 < height; y += 3) {
    for (let x = 0; x + 3 < width; x += 3) {
      const offset = (y * width + x) * 4
      const color = [data[offset], data[offset + 1], data[offset + 2]]
      if (color.some((value, channel) => Math.abs(data[offset + 12 + channel] - value) > 4
        || Math.abs(data[offset + width * 12 + channel] - value) > 4)) continue
      const bucket = (color[0] >> 3) * 1024 + (color[1] >> 3) * 32 + (color[2] >> 3)
      const entry = tones.get(bucket)
      if (entry) entry.count++
      else tones.set(bucket, { color, count: 1 })
    }
  }
  const colors: number[][] = []
  for (const { color, count } of [...tones.values()].sort((a, b) => b.count - a.count)) {
    if (count < 24 || colors.length >= 4) break
    if (colors.every((other) => Math.max(...other.map((value, channel) => Math.abs(color[channel] - value))) > 15)) {
      colors.push(color)
    }
  }
  return colors
}

function overlapping(a: Crop, b: Crop) {
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
  const overlap = width * height
  return overlap >= Math.min(a.width * a.height, b.width * b.height) * 0.65
}

function sameDetection(previous: ImageMatch, candidate: ImageMatch) {
  if (overlapping(previous.crop, candidate.crop)) return true
  if (!previous.item || previous.item !== candidate.item) return false
  // 多尺度搜索可能只命中图标的一部分。低分小框的中心落在高分框内时，只保留高分结果。
  const a = previous.crop
  const b = candidate.crop
  const x = b.x + b.width / 2
  const y = b.y + b.height / 2
  return x > a.x && x < a.x + a.width && y > a.y && y < a.y + a.height
}

function readingOrder(matches: ImageMatch[]) {
  const rows: ImageMatch[][] = []
  for (const match of [...matches].sort((a, b) => a.crop.y - b.crop.y)) {
    const row = rows.find(([first]) => Math.abs(first.crop.y + first.crop.height / 2 - match.crop.y - match.crop.height / 2)
      < Math.min(first.crop.height, match.crop.height) / 2)
    if (row) row.push(match)
    else rows.push([match])
  }
  return rows.flatMap((row) => row.sort((a, b) => a.crop.x - b.crop.x))
}

export function matchImage(image: Pixels, references: Reference[]): ImageResults {
  const { width, height } = image
  const sample = createSampler(image)
  const coarseBuffer = new Float32Array(coarseGrid * coarseGrid * 3)
  const coarseLimit = coarseBuffer.length * 31 ** 2
  const inside = ({ x, y, width: w, height: h }: Crop) => x >= 0 && y >= 0 && x + w <= width && y + h <= height
  function assess(crop: Crop) {
    const fine = fineFeature(sample(crop, fineColumns, fineRows))
    let score = 0, second = 0, winner: Reference | undefined
    for (const candidate of references) {
      const value = similarity(fine, candidate.fine)
      if (value > score) {
        second = score
        score = value
        winner = candidate
      } else second = Math.max(second, value)
    }
    return {
      crop, confidence: Math.min(100, Math.round(score * 100)), score,
      item: score >= minimumScore && score - second >= minimumMargin && winner?.names.length === 1
        ? winner.names[0] : undefined,
    }
  }

  function refine(crop: Crop, allowResize: boolean) {
    let best = assess(crop)
    const offset = Math.max(1, Math.round(crop.width / 22))
    for (const scale of allowResize ? [0, -offset * 2, offset * 2] : [0]) {
      const w = crop.width + scale
      const h = Math.round(crop.height * w / crop.width)
      for (const x of [-offset, 0, offset]) {
        for (const y of [-offset, 0, offset]) {
          if (!scale && !x && !y) continue
          const nearby = { x: Math.round(crop.x + x - scale / 2),
            y: Math.round(crop.y + y - (h - crop.height) / 2), width: w, height: h }
          if (!inside(nearby)) continue
          const result = assess(nearby)
          if (result.score > best.score) best = result
        }
      }
    }
    return best
  }
  const geometry = borderRegions(image)
  const found = geometry.crops.slice(0, 120).map(assess)
  if (!geometry.flat || !found.length || found.some(({ item }) => !item)) {
    if (!geometry.flat) {
      for (const color of hudBackdrops(image)) {
        for (const crop of backgroundRegions(image, color).slice(0, 40)) {
          if (found.some((previous) => previous.item && overlapping(previous.crop, crop))) continue
          const candidate = refine(crop, true)
          if (candidate.score >= 0.84) found.push(candidate)
        }
      }
    }
    // In a game screenshot the backdrop may be busy. Search several HUD scales
    // by low-resolution color patches, then verify the most promising regions.
    const coarseIcons = new Float32Array(references.length * coarseBuffer.length)
    references.forEach(({ coarse }, i) => coarseIcons.set(coarse, i * coarseBuffer.length))
    const proposals: { crop: Crop; distance: number }[] = []
    for (let w = 14; w <= Math.min(260, width, height * iconRatio); w = Math.max(w + 2, Math.round(w * 1.16))) {
      const h = Math.round(w / iconRatio)
      const step = Math.max(2, Math.round(w / 9))
      for (let y = 0; y <= height - h; y += step) {
        for (let x = 0; x <= width - w; x += step) {
          const crop = { x, y, width: w, height: h }
          sample(crop, coarseGrid, coarseGrid, coarseBuffer)
          if (!coarseBuffer.some((value, index) => Math.abs(value - coarseBuffer[index % 3]) > 20)) continue
          const best = closestDistance(coarseBuffer, coarseIcons, coarseLimit)
          if (best < coarseLimit) proposals.push({ crop, distance: best })
        }
      }
    }
    const checked: Crop[] = []
    for (const { crop } of proposals.sort((a, b) => a.distance - b.distance)) {
      if (checked.length >= 300) break
      if (checked.some((previous) => overlapping(previous, crop))
        || found.some((previous) => previous.item && overlapping(previous.crop, crop))) continue
      checked.push(crop)
      const best = refine(crop, false)
      if (best.score >= 0.84) found.push(best)
    }
  }
  const distinct: ImageMatch[] = []
  for (const { score: _score, ...result } of found.sort((a, b) => Number(Boolean(b.item)) - Number(Boolean(a.item)) || b.score - a.score)) {
    if (!distinct.some((previous) => sameDetection(previous, result))) distinct.push(result)
    if (distinct.length === 80) break
  }
  return { width, height, matches: readingOrder(distinct) }
}

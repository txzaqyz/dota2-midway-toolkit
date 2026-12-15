export type Pixels = { width: number; height: number; data: Uint8ClampedArray }
export type Crop = { x: number; y: number; width: number; height: number }
type Candidate = { item: string; confidence: number }
export type ImageMatch = { crop: Crop; item?: string; confidence: number; candidates: Candidate[] }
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

// 遮挡通常只改变局部色块。按 RGB 残差降低离群块的权重，不预设文字位置。
// 至少保留七成权重，并惩罚缺失部分，避免仅靠一小块相似颜色确认整张图标。
function robustSimilarity(a: Float32Array, b: Float32Array) {
  let weight = 0, error = 0, sumA = 0, sumB = 0, aa = 0, bb = 0, ab = 0
  for (let i = 0; i < a.length; i += 3) {
    const diff = (a[i]-b[i])**2 + (a[i+1]-b[i+1])**2 + (a[i+2]-b[i+2])**2
    const w = 1 / (1 + (diff / (3 * 45 ** 2)) ** 2)
    weight += 3 * w
    error += w * diff
    for (let k = i; k < i+3; k++) {
      sumA += w * a[k]
      sumB += w * b[k]
      aa += w * a[k] * a[k]
      bb += w * b[k] * b[k]
      ab += w * a[k] * b[k]
    }
  }
  const coverage = weight / a.length
  if (coverage < 0.7) return 0
  const variance = (aa - sumA ** 2 / weight) * (bb - sumB ** 2 / weight)
  if (variance <= 0) return 0
  const correlation = (ab - sumA * sumB / weight) / Math.sqrt(variance)
  return 0.55 * (1 - Math.sqrt(error / weight) / 115) + 0.45 * correlation - 0.4 * (1 - coverage)
}

export function describeIcon(names: string[], pixels: Pixels): Reference {
  const sample = createSampler(pixels)
  const crop = { x: 0, y: 0, width: pixels.width, height: pixels.height }
  return { names, coarse: sample(crop, coarseGrid, coarseGrid), fine: fineFeature(sample(crop, fineColumns, fineRows)) }
}

function backgroundRegions(image: Pixels, color: number[], rows?: number[][], columns?: number[][]) {
  const { width, height, data } = image
  const size = width * height
  const marked = new Uint8Array(size)
  const queue = new Int32Array(size)
  const crops: Crop[] = []
  for (let y = 0; y < height; y++) {
    const tone = rows?.[y] ?? color
    for (let point = y * width; point < (y+1) * width; point++) {
      marked[point] = Number(matchesBackground(data, point * 4, columns?.[point % width] ?? tone, rows || columns ? 10 : 14))
    }
  }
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

function matchesBackground(data: Uint8ClampedArray, offset: number, color: number[], tolerance = 14) {
  return data[offset + 3] < 30 || color.every((value, channel) => Math.abs(value - data[offset + channel]) <= tolerance)
}

// 从平滑的左右边缘估计每行底色，适应渐变面板及另一边被裁到图标边界的情况。
function panelRegions(image: Pixels) {
  const { data, width, height } = image
  if (width < 14 || height < 10) return []
  const crops: Crop[] = []
  for (const x of [0, width - 1]) {
    const rows: number[][] = []
    let smooth = 0
    for (let y = 0; y < height; y++) {
      const offset = (y * width + x) * 4
      rows.push([data[offset], data[offset+1], data[offset+2]])
      if (y && matchesBackground(data, offset, rows[y-1], 5)) smooth++
    }
    if (smooth < (height - 1) * 0.9) continue
    for (const crop of backgroundRegions(image, rows[0], rows).slice(0,120)) {
      if (!crops.some(other => overlapping(other,crop))) crops.push(crop)
    }
  }
  return crops.filter(crop => hasGridPeer(crop, crops))
}

function hasGridPeer(crop: Crop, crops: Crop[]) {
  const dx = crop.width * 0.12, dy = crop.height * 0.12
  return crops.some(other => other !== crop &&
    Math.abs(crop.width - other.width) <= dx && Math.abs(crop.height - other.height) <= dy &&
    (Math.abs(crop.x - other.x) <= dx || Math.abs(crop.y - other.y) <= dy))
}

// 从相邻图标之间取样，沿缝隙估计整行或整列底色，绕开外框。
// 仅补入真实连通域，不按网格尺寸凭空填满缺口。每个方向最多两次全图扫描。
function completeGrid(image: Pixels, anchors: Crop[]) {
  const { width, height, data } = image
  const extra: Crop[] = []
  for (const vertical of [true, false]) {
    const axis = vertical ? 'x' : 'y'
    const size = vertical ? 'width' : 'height'
    const cross = vertical ? 'y' : 'x'
    const span = vertical ? 'height' : 'width'
    const length = vertical ? height : width
    const sorted = [...anchors, ...extra].sort((a, b) => a[axis] - b[axis])
    // 同一条轨道上仅当相邻框之间或两端还能放下一个图标时才需要补扫。
    function hasSpace(crop: Crop) {
      const start = crop[cross], end = start + crop[span]
      let before = 0, after = length
      for (const other of [...sorted, ...extra]) {
        if (Math.abs(other[axis] - crop[axis]) > crop[size] * 0.12) continue
        if (other[cross] >= end) after = Math.min(after, other[cross])
        if (other[cross] + other[span] <= start) before = Math.max(before, other[cross] + other[span])
      }
      return Math.max(start - before, after - end) >= crop[span] * 0.9
    }
    const gaps = new Set<number>()
    for (const a of sorted) {
      if (gaps.size >= 2) break
      if (!hasSpace(a)) continue
      const end = a[axis] + a[size]
      const b = sorted.find(c => c[axis] > end && Math.abs(c[cross] - a[cross]) < a[span] * 0.1 &&
        Math.abs(c[size] - a[size]) < a[size] * 0.12 && Math.abs(c[span] - a[span]) < a[span] * 0.12)
      if (!b || b[axis] - end > a[size] * 0.6) continue
      const gap = Math.floor((end + b[axis] - 1) / 2)
      if (gaps.has(gap)) continue
      gaps.add(gap)
      const tones = Array.from({ length }, (_, i) => {
        const offset = (vertical ? i * width + gap : gap * width + i) * 4
        return [data[offset], data[offset + 1], data[offset + 2]]
      })
      const regions = vertical ? backgroundRegions(image, tones[0], tones)
        : backgroundRegions(image, tones[0], undefined, tones)
      for (const crop of regions) {
        if (anchors.length + extra.length >= 120) return extra
        if (!hasGridPeer(crop, sorted) || sorted.some(c => overlapping(c, crop)) ||
            extra.some(c => overlapping(c, crop))) continue
        extra.push(crop)
      }
    }
  }
  return extra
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
  function assess(crop: Crop, robust = false) {
    const fine = fineFeature(sample(crop, fineColumns, fineRows))
    const top: { item: string; score: number }[] = []
    for (const candidate of references) {
      let value = similarity(fine, candidate.fine)
      if (robust) value = Math.max(value, robustSimilarity(fine.values, candidate.fine.values))
      if (top.length === 3 && value <= top[2].score) continue
      for (const item of candidate.names) {
        const index = top.findIndex(row => row.score < value)
        top.splice(index < 0 ? top.length : index, 0, { item, score: value })
        if (top.length > 3) top.pop()
      }
    }
    const score = top[0]?.score ?? 0
    const second = top[1]?.score ?? 0
    const candidates = top.map(({ item, score }) => ({ item, confidence: Math.min(100, Math.round(score * 100)) }))
    return {
      crop, candidates, confidence: candidates[0]?.confidence ?? 0, score,
      item: score >= minimumScore && score - second >= minimumMargin ? top[0].item : undefined,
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
  const found = geometry.crops.slice(0, 120).map(crop => assess(crop, true))
  if (!geometry.flat || !found.length) {
    const panel = panelRegions(image).map(crop => assess(crop, true))
    found.push(...panel)
  }
  const anchors = found.map(row => row.crop).filter((crop, _, all) => hasGridPeer(crop, all))
  if (anchors.length >= 2) {
    // 连通域有时还包含整个外框，不能让它在重叠过滤时吞掉内部的格子。
    for (let i = found.length - 1; i >= 0; i--) {
      const box = found[i].crop
      if (anchors.filter(c => c.width * c.height * 2 < box.width * box.height && overlapping(box, c)).length >= 2) {
        found.splice(i, 1)
      }
    }
    for (const crop of completeGrid(image, anchors)) {
      if (!found.some(row => overlapping(row.crop, crop))) found.push(assess(crop, true))
    }
  }
  const coverage = found.reduce((sum, row) => sum + row.crop.width * row.crop.height, 0) / (width * height)
  // 明确的网格即使无法匹配，也保留完整裁剪，不用局部高分滑窗替换待确认项。
  if (!found.length || (coverage < 0.55 && (!geometry.flat || found.some(row => !row.item)))) {
    if (!geometry.flat) {
      for (const color of hudBackdrops(image)) {
        const regions = backgroundRegions(image, color).slice(0, 40)
        for (const crop of regions) {
          if (found.some((previous) => overlapping(previous.crop, crop))) continue
          const direct = assess(crop, true)
          if (hasGridPeer(crop, regions)) {
            found.push(direct)
          } else {
            const candidate = direct.score >= 0.84 ? direct : refine(crop, true)
            if (candidate.score >= 0.84) found.push(candidate)
          }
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
        || found.some((previous) => overlapping(previous.crop, crop))) continue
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

export const types = ['B', 'A', 'G'] as const
export type Augment = typeof types[number]
export type Rates = Record<Augment, string>
export const defaults: Rates = { B: '125', A: '125', G: '45' }
export const defaultCount = 6

export function validRate(input: string) {
  return typeof input === 'string' && /^(?:\d+\.?\d*|\.\d+)$/.test(input)
}

// 输入是十进制百分数，转为同分母比率。总加成的分母为 unit²，排序和进位均用整数。
function model(input: Rates) {
  if (!types.every(k => validRate(input[k]))) throw new RangeError('请输入非负十进制数')
  const places = Math.max(...types.map(k => input[k].split('.')[1]?.length ?? 0))
  const unit = 10n ** BigInt(places + 2)
  const [B, A, G] = types.map(k => {
    const [whole, fraction = ''] = input[k].split('.')
    return BigInt(whole + fraction.padEnd(places, '0'))
  })
  function decimal(value: bigint, digits: number) {
    const s = String(value).padStart(digits + 1, '0')
    if (!digits) return s
    const tail = s.slice(-digits).replace(/0+$/, '')
    return s.slice(0, -digits) + (tail ? '.' + tail : '')
  }
  const percent = (value: bigint) => decimal(value, 2 * places + 2)
  const factor = (value: bigint) => decimal(unit * unit + value, 2 * places + 4)
  return { B, A, G, unit, percent, factor }
}

function checkCount(n: number) {
  if (!Number.isInteger(n) || n < 1 || n > 7) throw new RangeError('槽位数量应为 1 至 7')
}

// 独立逐槽核算。A、G 行保留自身原值，仅 B 计入合计。
export function evaluate(input: Rates, path: string) {
  checkCount(path.length)
  if (/[^BAG]/.test(path)) throw new RangeError('未知强化类型')
  const rates = model(input)
  const { B, A, G, unit, percent } = rates
  const boost = BigInt(path.split('G').length - 1) * G
  let sum = 0n
  const slots = [...path].map((key, i) => {
    const type = key as Augment
    const adjacent = type === 'B' ? BigInt(Number(path[i-1] === 'A') + Number(path[i+1] === 'A')) * A : 0n
    const global = type === 'B' ? boost : 0n
    const original = rates[type] * unit
    const value = type === 'B' ? B * (unit + adjacent + global) : original
    if (type === 'B') sum += value
    return { type, original: percent(original), adjacent: percent(adjacent * unit), global: percent(global * unit),
      final: percent(value), display: String((value * 100n + unit * unit - 1n) / (unit * unit)) }
  })
  return { slots, total: percent(sum) }
}

type Combination = { b: number; a: number; g: number; edges: number; score: bigint }

function arrange({ b, a, g }: Combination) {
  const pair = b >= a ? 'BA' : 'AB'
  return pair.repeat(Math.min(b, a)) + pair[0].repeat(Math.abs(b - a)) + 'G'.repeat(g)
}

export function optimize(input: Rates, n: number) {
  checkCount(n)
  const { B, A, G, unit, percent, factor } = model(input)
  const top: Combination[] = []
  // 固定长度榜单，等收益按 B 多、再按 A 多优先，保留不同数量组合。
  for (let b = n; b >= 0; b--) {
    for (let a = n - b; a >= 0; a--) {
      const g = n - a - b
      const edges = Math.max(0, Math.min(2*b, 2*a, b+a-1))
      const score = B * (BigInt(b) * (unit + G * BigInt(g)) + A * BigInt(edges))
      const index = top.findIndex(row => row.score < score)
      top.splice(index < 0 ? top.length : index, 0, { b, a, g, edges, score })
      if (top.length > 10) top.pop()
    }
  }
  const plans = top.map(row => {
    const path = arrange(row)
    const total = percent(row.score)
    const { slots, total: actual } = evaluate(input, path)
    if (actual !== total) throw new Error('排列收益与数量组合不一致')
    return { b: row.b, a: row.a, g: row.g, edges: row.edges, path, slots, total,
      factor: factor(row.score), gap: percent(top[0].score - row.score) }
  })
  return { plans }
}

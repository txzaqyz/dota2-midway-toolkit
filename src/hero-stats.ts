import { items, type ConsoleItem } from './console-items.ts'

// 统计窗口跨版本时保留 7035 的历史词条，不能写回当前指令白名单。
const resetTime: ConsoleItem = {
  name: 'item_dark_carnival_affix_ursa_fury_swipes_dc_bonus_reset_time',
  label: '怒意狂击 · 重置时间、重置时间（首领）', kind: 'augment',
  image: 'console/ursa_fury_swipes_png-bd889cc9.png', heroes: ['npc_dota_hero_ursa'],
  details: {
    stats: ['重置时间', '重置时间（首领）'].map(label => ({ label, value: '1 / 1.5 / 2 / 2.5' })),
    notes: ['构建 7035 的历史强化，7041 已移除。'],
  },
}
export const statsItems = new Map([[resetTime.name, resetTime] as const, ...items])

export type Metrics = { runs: number; pick: number; win: number }
export type Entry = Metrics & { id: string | number; name: string; cost?: number; level?: number }
export type Sample = { runs: number; base: number; laterRuns?: number; rows: Entry[] }
export type Team = [number[], number, number]

export function rankings<T extends Metrics>(rows: T[], metric: keyof Metrics, ascending = false) {
  return [...rows].sort((a, b) => (ascending ? 1 : -1) * (a[metric] - b[metric]) || b.runs - a.runs)
}

// 先汇总同阵容的场次和获胜场次，不能直接平均胜率。
export function teammates(teams: Team[], picks: number[], known: Set<number>) {
  const counts = new Map<number, { runs: number; wins: number }>()
  for (const [ids, runs, wins] of teams) {
    if (!picks.every(id => ids.includes(id))) continue
    for (const id of ids) {
      if (picks.includes(id) || !known.has(id)) continue
      const total = counts.get(id) ?? { runs: 0, wins: 0 }
      total.runs += runs
      total.wins += wins
      counts.set(id, total)
    }
  }
  return [...counts].map(([id, { runs, wins }]) => ({ id, runs, win: wins / runs }))
    .sort((a, b) => b.win - a.win || b.runs - a.runs).slice(0, 10)
}

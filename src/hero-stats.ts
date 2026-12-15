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

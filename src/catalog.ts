import type { EquipmentGraph, Item } from './graph.ts'
import { itemModeViews } from './item-mode.ts'

export const useOptions = [
  ['movement', '鞋类与移动'], ['physical', '物理输出'], ['spell', '法术与技能'],
  ['survival', '生存与恢复'], ['support', '控制与辅助'], ['other', '属性与其他'],
] as const
export const stageOptions = [['final', '最终装备'], ['intermediate', '中间装备'], ['base', '基础组件']] as const

export type GameMode = 'original' | 'midway'
export type EquipmentUse = typeof useOptions[number][0]
export type CraftStage = typeof stageOptions[number][0]
export type MidwayHero = { id: string; label: string; items: string[] }
export type CatalogFilters = { modes: GameMode[]; stages: CraftStage[]; uses: EquipmentUse[]; hero?: MidwayHero }

const statUses: Record<EquipmentUse, RegExp> = {
  movement: /^移动速度(?:（|$)/,
  physical: /^(?:光环的)?攻击(?:力|速度|距离)|^弹道速度$/,
  spell: /技能增强|冷却时间减少|施法(?:距离|速度)|^作用范围$|^魔法(?:值|恢复|消耗)/,
  survival: /生命(?:值|恢复|回复)|护甲|魔法抗性|闪避|吸血|状态抗性|减速抗性|强制位移减少/,
  support: /移动速度减缓|负面状态持续时间/,
  other: /^(?:力量|敏捷|智力|全属性|所选属性)$/,
}

// Effects not captured by the stat labels, reviewed against the localized tooltips.
// Explicit entries distinguish effects on allies/enemies from incidental wording and drawbacks.
const effectUses: Record<EquipmentUse, ReadonlySet<string>> = {
  movement: new Set([
    'ancient_janggo', 'arcane_blink', 'blink', 'caduceus', 'consecrated_wraps', 'crellas_crozier',
    'disperser', 'force_staff', 'glimmer_cape', 'harpoon', 'hurricane_pike', 'invis_sword',
    'mask_of_madness', 'overwhelming_blink', 'silver_edge', 'swift_blink',
    'dc_arcanists_armor', 'dc_giants_ring', 'dc_ogre_seal_totem', 'necronomicon', 'necronomicon_2', 'necronomicon_3', 'necronomicon_4',
  ]),
  physical: new Set([
    'ancient_janggo', 'blight_stone', 'boots_of_bearing', 'dc_boots_of_bearing', 'diffusal_blade',
    'disperser', 'manta', 'orb_of_corrosion', 'quelling_blade', 'ristuls_devotion', 'solar_crest', 'vladmir',
    'dc_ogre_seal_totem', 'dc_trickster_cloak',
  ]),
  spell: new Set([
    'blood_grenade', 'bloodstone', 'caduceus', 'dc_force_boots', 'dc_grove_bow', 'dc_havoc_hammer', 'dc_khanda',
    'dc_vermillion_robe', 'devastator', 'ethereal_blade', 'magic_stick', 'magic_wand', 'orb_of_venom', 'phylactery', 'rapier',
    'refresher', 'skypiercer', 'soul_ring', 'ultimate_scepter', 'ultimate_scepter_2',
    'veil_of_discord', 'voodoo_mask', 'vampire_fangs',
  ]),
  survival: new Set([
    'ancient_janggo', 'arcane_blink', 'black_king_bar', 'caduceus', 'cyclone', 'ghost', 'magic_stick',
    'sange', 'solar_crest', 'vladmir', 'wind_waker', 'wand_of_the_brine',
  ]),
  support: new Set([
    'abyssal_blade', 'aeon_disk', 'ancient_janggo', 'arcane_boots', 'assault', 'basher', 'black_king_bar',
    'blood_grenade', 'bloodslinger', 'bloodstone', 'bloodthorn', 'boots_of_bearing', 'buckler', 'caduceus',
    'crellas_crozier', 'crimson_guard', 'cyclone', 'devastator', 'diffusal_blade', 'disperser', 'echo_sabre',
    'essence_distiller', 'ethereal_blade', 'force_staff', 'glimmer_cape', 'guardian_greaves', 'gungir',
    'harpoon', 'headdress', 'heavens_halberd', 'helm_of_the_dominator', 'holy_locket', 'hurricane_pike',
    'lotus_orb', 'mage_slayer', 'manta', 'mekansm', 'meteor_hammer', 'mjollnir', 'nullifier', 'orb_of_corrosion',
    'orb_of_frost', 'orchid', 'overwhelming_blink', 'pavise', 'phylactery', 'pipe', 'ring_of_basilius',
    'ristuls_devotion', 'rod_of_atos', 'satanic', 'shadow_amulet', 'sheepstick', 'shivas_guard', 'silver_edge',
    'skadi', 'skypiercer', 'solar_crest', 'sphere', 'spirit_vessel', 'starforge', 'urn_of_shadows',
    'veil_of_discord', 'vladmir', 'wind_waker', 'witch_blade',
    'dc_arcanists_armor', 'dc_ballista', 'dc_boots_of_bearing', 'dc_force_boots', 'dc_havoc_hammer', 'dc_minotaur_horn',
    'dc_ogre_seal_totem', 'dc_penta_edged_sword', 'dc_princes_knife', 'dc_telescope', 'dc_tranquil_boots',
    'dc_trickster_cloak', 'dc_vermillion_robe', 'necronomicon', 'necronomicon_2', 'necronomicon_3', 'necronomicon_4',
    'wand_of_the_brine', 'watchers_gaze',
  ]),
  other: new Set([
    'bfury', 'hand_of_midas', 'helm_of_the_dominator', 'moon_shard', 'quelling_blade', 'rapier',
    'dc_devils_will',
  ]),
}

export function equipmentSeries(graph: EquipmentGraph) {
  const ordered = new Map<string, string>()
  function addUpgradeChain(root: string) {
    const queue = [root]
    for (const name of queue) {
      if (ordered.has(name)) continue
      ordered.set(name, root)
      for (const { target } of graph.outgoing.get(name) ?? []) queue.push(target)
    }
  }

  // These roots share a purpose with their direct upgrades, even across game modes.
  addUpgradeChain('item_boots')
  addUpgradeChain('item_blink')
  const swords = ['item_sange', 'item_yasha', 'item_kaya']
  for (const name of swords) ordered.set(name, swords[0])
  const swordSet = new Set(swords)
  for (const [target, variants] of Object.entries(graph.recipes)) {
    if (variants.some((recipe) => recipe.filter(({ item }) => swordSet.has(item)).length === 2)) ordered.set(target, swords[0])
  }
  for (const [target, variants] of Object.entries(graph.recipes)) {
    if (variants.some((recipe) => recipe.filter(({ item }) => swordSet.has(item)).length >= 3)) ordered.set(target, swords[0])
  }

  for (const root of [
    'dagon', 'necronomicon', 'ultimate_scepter', 'magic_stick', 'maelstrom', 'desolator', 'orchid',
    'cyclone', 'diffusal_blade', 'invis_sword', 'force_staff', 'meteor_hammer', 'urn_of_shadows',
    'heavens_halberd', 'vanguard', 'dc_vambrace', 'consecrated_wraps', 'radiance', 'mask_of_madness',
    'dc_quickening_charm', 'dc_keen_optic', 'dc_fairy_trinket', 'dc_enchanted_quiver',
  ]) addUpgradeChain(`item_${root}`)
  return ordered
}

export function sortBySeriesPrice(items: Item[], series: ReadonlyMap<string, string>) {
  const groups = new Map<string, Item[]>()
  for (const item of items) {
    const key = series.get(item.name) ?? item.name
    const group = groups.get(key) ?? []
    group.push(item)
    groups.set(key, group)
  }
  const price = (item: Item) => item.details?.cost ?? -1
  const descending = (a: Item, b: Item) => price(b) - price(a)
  return [...groups.values()].map(group => group.sort(descending))
    .sort((a, b) => descending(a[0], b[0])).flat()
}

export function craftStage(graph: EquipmentGraph, name: string, mode: GameMode): CraftStage {
  const hasUpgrade = graph.outgoing.get(name)?.some(({ target }) => {
    const result = graph.items.get(target)
    return result && (mode === 'midway' ? result.mode === 'midway' || result.midway !== undefined : !result.mode)
  })
  return !hasUpgrade ? 'final' : graph.incoming.get(name)?.length ? 'intermediate' : 'base'
}

export function createCatalogIndex(graph: EquipmentGraph, items: readonly Item[]) {
  const rank = new Map([...equipmentSeries(graph).keys()].map((name, index) => [name, index]))
  const sorted = items.filter((item) => !item.scroll).sort((a, b) =>
    (rank.get(a.name) ?? rank.size) - (rank.get(b.name) ?? rank.size))
  return sorted.map((item) => {
    const name = item.name.slice('item_'.length)
    const modes = itemModeViews(item, ['original', 'midway']).map(({ mode, details }) => {
      const uses = useOptions.map(([use]) => use).filter((use) => effectUses[use].has(name)
        || details?.stats?.some(({ label }) => statUses[use].test(label)))
      return {
        mode,
        stage: craftStage(graph, item.name, mode),
        uses: uses.length ? uses : ['other'],
      } satisfies { mode: GameMode; stage: CraftStage; uses: EquipmentUse[] }
    })
    return { item, modes }
  })
}

export function filterCatalog(entries: ReturnType<typeof createCatalogIndex>, { modes, stages, uses, hero }: CatalogFilters) {
  const equipmentPool = hero && new Set(hero.items)
  return entries.filter((entry) => (!equipmentPool || equipmentPool.has(entry.item.name))
    && entry.modes.some((profile) => modes.includes(profile.mode)
      && (!stages.length || stages.includes(profile.stage))
      && (!uses.length || uses.some((use) => profile.uses.includes(use)))))
    .map(({ item }) => item)
}

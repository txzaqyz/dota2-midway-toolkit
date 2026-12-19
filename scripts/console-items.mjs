import { readItemDefinitions, readKeyValues, readLocalization } from './dota-data.mjs'
import { itemDetails } from './item-details.mjs'
import { applyDefinitions, poolItems } from './midway-data.mjs'

const commonAffixes = new Map([['Item', 'item'], ['Eldritch', 'eldritch'], ['EventNPC', 'event']])
const token = (name) => `dota_tooltip_ability_${name.toLowerCase()}`
const npcHeroes = (source) => new Map(readKeyValues(source).DOTAHeroes)
const numeric = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:\s+[-+]?(?:\d+(?:\.\d*)?|\.\d+))*$/
const standardHeadings = {
  illusion_damage_out_pct: '幻象输出伤害', outgoing_damage_pct: '输出伤害', incoming_damage_pct: '受到伤害',
  radius: '范围', ricochet_radius_end: '弹射末端范围', blast_width_end: '冲击末端宽度',
  replica_damage_outgoing: '复制体输出伤害', cooldown_reduction_pct: '冷却时间减少', aoe_penalty: '作用范围惩罚',
  aoe_bonus: '作用范围加成', cooldown_penalty_pct: '冷却时间惩罚', tether_mana_amp: '连接魔法增强',
  cleave_attacks: '分裂攻击次数', dragon_slave_width_end: '龙破斩末端宽度', attribute_amount: '属性加成',
  attribute_penalty: '属性惩罚', movespeed_bonus_burst: '爆发移速加成', starfall_secondary_radius: '次级星落范围',
  spell_amp_pct: '技能增强', magic_resistance_pct: '魔法抗性', bonus_movement_speed: '移动速度加成',
  health_pct_penalty: '生命值惩罚', smash_damage: '重击伤害', smash_radius: '重击范围',
  num_cannon_volleys: '齐射轮数', bonus_health_pct: '生命值加成', movement_speed_penalty: '移速惩罚',
  shop_discount_pct: '商店折扣', max_mana_penalty_pct: '最大魔法值惩罚', abilityduration: '持续时间',
  additional_levels: '额外等级', abilitychargerestoretime: '充能恢复时间', abilitycharges: '充能次数',
  abilitycastrange: '施法距离', abilitydamage: '技能伤害', min_target_distance: '最小目标距离',
  max_target_distance: '最大目标距离', max_throw_duration: '最长投掷时间',
  abilitycooldown: '冷却时间', abilitymanacost: '魔法消耗', abilitylevel: '技能等级',
  affix_bonus_pct: '%强化加成', duration: '持续时间',
  bash_lifesteal_pct: '%重击吸血', headshot_damage_multiplier: '爆头伤害倍率',
  tidebringer_charges: '潮汐使者能量点数', bonus_move_speed: '移动速度加成',
}

function pushScope(scopes, name, hero) {
  const scope = scopes.get(name) ?? new Set()
  scope.add(hero)
  scopes.set(name, scope)
}

function iconFromDefinition({ TextureName, AbilityTextureName }, folder) {
  const path = TextureName ?? AbilityTextureName
  if (!path) return
  const file = path.match(/^file:\/\/\{images\}\/(.+)\.(png|svg)$/)
  if (file) return `panorama/images/${file[1]}${file[2] === 'svg' ? '.vsvg_c' : '_png.vtex_c'}`
  return `panorama/images/${folder}/${path.replace(/^item_/, '')}_png.vtex_c`
}

export function extractConsoleCatalog({ pool, settings, modifiers, heroFiles, heroOverrides, modeSources,
  itemSource, language, modeLanguage, addonLanguage, addonEnglish, abilities, oldItems, heroIds, texturePaths }) {
  const tokens = new Map([...readLocalization(language), ...readLocalization(modeLanguage), ...readLocalization(addonLanguage)])
  const skillDefinitions = new Map(readKeyValues(abilities).DOTAAbilities.filter(([, fields]) => Array.isArray(fields))
    .map(([name, fields]) => [name, Object.fromEntries(fields)]))
  // 7029 简中模板仍引用已改名的智力系数，须同时核对本构建英文模板和实际字段。
  const hands = 'item_dark_carnival_relic_lightning_hands'
  const key = token(hands) + '_description'
  const definitions = readItemDefinitions(itemSource)
  for (const source of modeSources) applyDefinitions(definitions, source)
  if (tokens.get(key)?.includes('%int_damage_multiplier%') &&
    readLocalization(addonEnglish).get(key)?.includes('%int_damage_pct%') &&
    new Map(definitions.get(hands)?.AbilityValues).has('int_damage_pct')) {
    tokens.set(key, tokens.get(key).replace('%int_damage_multiplier%', '%int_damage_pct%'))
  }
  // 7041 简中仍按百分比描述上限。英文模板与物品定义均改为队长人数，并补充魔耗减免。
  const scopeName = 'item_dark_carnival_relic_squirrel_scope'
  const scopeKey = token(scopeName) + '_description'
  const scopeText = tokens.get(scopeKey)
  const scopeEnglish = readLocalization(addonEnglish).get(scopeKey)
  const scopeValues = new Map(definitions.get(scopeName)?.AbilityValues)
  if (scopeText?.includes('每关最高为%max_spell_amp_per_round%%%') &&
      scopeEnglish?.includes('%max_captains_per_round% Captains per stage') &&
      scopeEnglish.includes('%manacost_reduction_pct%%% less mana') &&
      scopeValues.has('max_captains_per_round') && scopeValues.has('manacost_reduction_pct')) {
    tokens.set(scopeKey, scopeText.replace('最高等级+1。', '最高等级+1，魔法消耗降低%manacost_reduction_pct%%%。')
      .replace('每关最高为%max_spell_amp_per_round%%%', '每关最多计入%max_captains_per_round%名队长'))
  }
  const relicScope = new Map()
  const primarySouvenirs = new Map()
  const equipmentScope = new Map()
  const abilityScope = new Map()
  const entries = []
  const missing = []
  const heroes = new Set(heroIds)
  const modifierBlocks = new Map([...modifiers.matchAll(/^\t(\w+)\s*=\s*\{([\s\S]*?)^\t\}/gm)]
    .map(([, name, block]) => [name, block]))

  for (const [, hero, block] of pool.matchAll(/\bm_sHeroName\s*=\s*"(npc_dota_hero_\w+)"([\s\S]*?)(?=\bm_sHeroName\s*=|$)/g)) {
    if (!heroes.has(hero)) continue
    for (const item of [...poolItems(block, 'Items'), ...poolItems(block, 'Antiques')]) pushScope(equipmentScope, item, hero)
    const primary = poolItems(block, 'Souvenirs')
    for (const item of primary) pushScope(primarySouvenirs, item, hero)
    for (const item of [...primary, ...poolItems(block, 'FlexSouvenirPool')]) pushScope(relicScope, item, hero)
  }
  function recordAbilities(fields, hero) {
    for (const [key, value] of fields) {
      if (typeof value !== 'string') continue
      if (/^Ability\d+$|^InnateAbility$/.test(key) && value && value !== 'generic_hidden') pushScope(abilityScope, value, hero)
    }
  }
  for (const [hero, source] of heroFiles) recordAbilities(npcHeroes(source).get(hero), hero)
  for (const fields of npcHeroes(heroOverrides).values()) {
    if (!Array.isArray(fields)) continue
    const hero = fields.find(([key]) => key === 'override_hero')?.[1]
    if (heroes.has(hero)) recordAbilities(fields, hero)
  }

  const common = new Set(poolItems(settings, 'LimitedTimeOfferItems'))
  const upgrades = new Map()
  for (const [, block] of settings.matchAll(/\bm_mapHeroToUpgrade\s*=\s*\{([^}]+)\}/g)) {
    for (const [, hero, name] of block.matchAll(/(npc_dota_hero_\w+)\s*=\s*"(item_\w+)"/g)) {
      if (heroes.has(hero)) pushScope(upgrades, hero, name)
    }
  }
  const shop = { common: [...common], pools: {} }
  function expandComponents(names) {
    // 按真实成品展开各等级配方。
    const expanded = new Set(names)
    for (const target of expanded) {
      for (const [, requirements] of requirementsByItem.get(target) ?? []) {
        for (const value of requirements.split(';')) {
          const part = value.trim().replace(/\*$/, '')
          if (definitions.has(part) && definitions.get(part).ItemRecipe !== '1') expanded.add(part)
        }
      }
    }
    return expanded
  }
  const requirementsByItem = new Map()
  for (const definition of definitions.values()) {
    if (definition.ItemRecipe !== '1' || definition.IsObsolete === '1' || !definition.ItemResult || !definition.ItemRequirements) continue
    const requirements = requirementsByItem.get(definition.ItemResult) ?? []
    requirements.push(...definition.ItemRequirements)
    requirementsByItem.set(definition.ItemResult, requirements)
  }
  for (const hero of heroes) {
    const direct = [...equipmentScope].filter(([, members]) => members.has(hero)).map(([name]) => name)
    if (!direct.length) throw new Error('缺少英雄装备池 ' + hero)
    const components = [...expandComponents(direct)].filter(name => !direct.includes(name))
    const limitedUpgrades = [...(upgrades.get(hero) ?? [])]
    shop.pools[hero] = { direct, components, limitedUpgrades }
    // 限时特卖只确认列出的物品及其指定英雄升级，不把其整棵配方树视作公共商店。
    for (const name of [...components, ...limitedUpgrades, ...common]) pushScope(equipmentScope, name, hero)
  }

  const displayScope = (scope) => scope.size === heroes.size ? null : [...scope].sort()
  function add(name, kind, scope, additions = {}) {
    const definition = definitions.get(name)
    const old = oldItems[name]
    const label = additions.label ?? (tokens.get(token(name)) ?? old?.label)
    if (!definition || !label || definition.IsObsolete === '1') {
      missing.push({ name, reason: '缺少有效定义或简中名称' })
      return
    }
    const image = old?.icon ? `items/${old.icon}.png` : undefined
    const texture = [additions.texture, iconFromDefinition(definition, 'items'), `panorama/images/items/${name.slice(5)}_png.vtex_c`]
      .find((file) => texturePaths.has(file))
    const entryLevel = kind === 'equipment' ? old?.level : undefined
    const { unresolved, ...details } = additions.details ?? itemDetails(name, definition, tokens, { level: entryLevel })
    entries.push({
      ...additions,
      name, label: entryLevel ? `${label}（${entryLevel}级）` : label, kind,
      heroes: displayScope(scope), image, texture: image ? undefined : texture,
      details,
    })
  }
  // 未进入当前模式物品池的图鉴装备仅在「全部英雄」下提供。
  for (const item of Object.values(oldItems)) {
    if (!item.scroll && !equipmentScope.has(item.name)) equipmentScope.set(item.name, new Set())
  }
  for (const [name, scope] of equipmentScope) {
    const definition = definitions.get(name)
    if (!relicScope.has(name) && definition?.ItemRecipe !== '1') add(name, 'equipment', scope)
  }
  for (const [name, scope] of relicScope) {
    add(name, 'souvenir', scope, { primaryHeroes: [...(primarySouvenirs.get(name) ?? [])].sort() })
  }
  for (const [name, definition] of definitions) {
    if (definition.BaseClass?.startsWith('item_dark_carnival_socket_tool_')) {
      add(name, 'augment', heroes, { categories: ['tool'] })
      continue
    }
    if (definition.BaseClass !== 'item_dark_carnival_affix') continue
    const values = definition.AbilityValues ?? []
    const blocks = values.filter(([, value]) => Array.isArray(value))
    const target = blocks[0]?.[0]
    // 空的纪念品块仍决定归属，数值可能在后续技能块。
    const ability = target ?? definition.AffixSupportAbility ?? values.find(([, value]) => abilityScope.has(value))?.[1]
    const relic = relicScope.get(ability)
    const commonCategory = commonAffixes.get(definition.AffixPool)
    const scope = relic ?? abilityScope.get(ability) ?? (commonCategory ? heroes : undefined)
    if (!scope) {
      missing.push({ name, reason: '未确认强化归属', target: ability })
      continue
    }
    const rows = (blocks.length ? blocks : [[ability, values]]).flatMap(([source, fields]) => fields
      .filter(([, value]) => typeof value === 'string' && numeric.test(value.trim()))
      .map(([key, value]) => {
        const statKey = key.toLowerCase()
        const localized = tokens.get(`${token(source ?? name)}_${statKey}`)
        const heading = localized?.replace(/^DURATION:$/, '持续时间') ?? standardHeadings[statKey]
        return { label: (heading?.replace(/<[^>]+>|\\n|\n/g, '').replace(/^[%+]+|[:：]\s*$/g, '').trim() || key), key,
          value: value.trim().split(/\s+/).map((part) => heading?.startsWith('%') ? `${part}%` : part) }
      }))
    const gameTarget = ability ? tokens.get(token(ability)) : undefined
    const nameToken = tokens.get(token(name))
    const suffix = rows.filter(({ label, key }) => label !== key).map(({ label }) => label).slice(0, 2).join('、')
    const label = nameToken ?? (gameTarget ? `${gameTarget} · ${suffix || (definition.AffixSupportAbility ? '强化加成' : '强化')}` : undefined)
    const customIcon = iconFromDefinition(skillDefinitions.get(ability) ?? {}, 'spellicons')
    const skillIcon = ability && `panorama/images/spellicons/${ability}_png.vtex_c`
    const relicIcon = relic && iconFromDefinition(definitions.get(ability), 'items')
    const texture = [iconFromDefinition(definition, 'items'), relicIcon, customIcon, skillIcon,
      iconFromDefinition(definitions.get(definition._base) ?? {}, 'items')].find((file) => texturePaths.has(file))
    const description = tokens.get(`${token(name)}_description`)
    let specificTokens = tokens
    if (description?.includes('{s:')) {
      specificTokens = new Map(tokens)
      specificTokens.set(`${token(name)}_description`, description.replace(/\{s:(\w+)\}/g,
        (_, key) => key === 'boost_icon' ? '' : rows.find((row) => row.key === key)?.value.join(' / ') ?? '〔数值未公开〕'))
    }
    const { unresolved, ...details } = itemDetails(name, definition, specificTokens)
    if (definition.EldritchModifier) {
      const block = modifierBlocks.get(definition.EldritchModifier)
      const tooltip = tokens.get(`darkcarnival_eldritch_${definition.EldritchModifier.toLowerCase()}_description`)
      const base = new Map([...((block ?? '').match(/m_map(?:ModifierFunctions|GameModeAttributes)\s*=\s*\{([^}]+)\}/)?.[1] ?? '')
        .matchAll(/(\w+)\s*=\s*(-?\d+(?:\.\d+)?)/g)].map(([, key, value]) => [key, Math.abs(Number(value))]))
      if (tooltip) details.description = tooltip.replace(/<[^>]+>/g, '').replace(/\{[ds]:(\w+)\}/g, (_, key) =>
        base.get(key) ?? base.get(`EDarkCarnivalGameModeAttribute_${key}`) ?? '〔数值未公开〕')
    }
    const stats = rows.map(({ label, value }) => ({ label, value: value.join(' / ') }))
    const categories = [commonCategory ?? (relic ? 'souvenir' : 'skill')]
    // 塔罗加成属于神谕者技能，同时保留两种检索入口。
    if (ability === 'oracle_diviners_deck_dc') categories.push('tarot')
    add(name, 'augment', scope, { categories, label: label?.replace(/<[^>]+>/g, ''), target: gameTarget, texture, details: { ...details, stats } })
  }
  // 同名变体保留游戏名，另给出定义中的类型或效果，便于在列表中区分。
  const counts = new Map()
  for (const { label } of entries) counts.set(label, (counts.get(label) ?? 0) + 1)
  for (const row of entries) {
    if (counts.get(row.label) === 1) continue
    if (row.kind === 'equipment') row.variant = oldItems[row.name]?.mode === 'midway' ? '奇境专属' : '原版'
    else if (row.kind === 'augment') {
      row.variant = row.details.description?.replace(/\n/g, ' ') ??
        (relicScope.has(definitions.get(row.name).AbilityValues?.[0]?.[0]) ? '纪念品强化' : '技能强化')
    }
  }
  return { entries: entries.sort((a, b) => a.label.localeCompare(b.label, 'zh-CN') || a.name.localeCompare(b.name)), missing, shop }
}

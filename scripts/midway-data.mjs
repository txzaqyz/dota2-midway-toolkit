import { localizedItemName, readItemDefinitions, readLocalization } from './dota-data.mjs'
import { itemDetails } from './item-details.mjs'

export function poolItems(source, field) {
  const blocks = source.matchAll(new RegExp(`\\bm_${field}\\s*=\\s*\\{[^}]+`, 'g'))
  return [...blocks].flatMap(([block]) => [...block.matchAll(/"(item_\w+)"/g)].map(([, name]) => name))
}

export function applyDefinitions(definitions, source) {
  for (const [name, next] of readItemDefinitions(source)) {
    const previous = definitions.get(name) ?? {}
    const values = new Map(previous.AbilityValues)
    for (const [key, value] of next.AbilityValues ?? []) {
      const earlier = values.get(key)
      values.set(key, Array.isArray(value) && Array.isArray(earlier)
        ? [...new Map([...earlier, ...value])]
        : Array.isArray(value) && typeof earlier === 'string'
          ? [...new Map([['value', earlier], ...value])]
          : value)
    }
    definitions.set(name, { ...previous, ...next, AbilityValues: [...values] })
  }
}

export function extractMidwayCatalog({ items, pool, heroList, itemSource, modeSources, languageSource,
  modeLanguage = '', addonLanguage = '', addonEnglish = '', modeSettings = '' }) {
  const tokens = readLocalization(languageSource)
  const pools = new Map([...pool.matchAll(/\bm_sHeroName\s*=\s*"(npc_dota_hero_\w+)"([\s\S]*?)(?=\bm_sHeroName\s*=|$)/g)]
    .map(([, hero, block]) => [hero, [...new Set([...poolItems(block, 'Items'), ...poolItems(block, 'Antiques')])]]))
  const heroes = [...heroList.matchAll(/"(npc_dota_hero_\w+)"\s*"(-?\d+)"/g)]
    .filter(([, , enabled]) => Number(enabled) !== 0)
    .map(([, id]) => {
      const label = tokens.get(`${id}:n`)
      const items = pools.get(id)
      if (!label || !items?.length) throw new Error(`Missing Midway hero data for ${id}`)
      return { id, label, items }
    })
  if (!heroes.length) throw new Error('The Midway hero roster is empty')

  const definitions = readItemDefinitions(itemSource)
  for (const source of modeSources) applyDefinitions(definitions, source)
  const modeTokens = new Map([...tokens, ...[modeLanguage, addonLanguage].filter(Boolean).flatMap((source) => [...readLocalization(source)])])
  const fallbackTokens = addonEnglish ? readLocalization(addonEnglish) : undefined
  const recipeFor = (name) => definitions.get(`item_recipe_${name.slice(5)}`)
  const components = (requirements) => requirements.split(';').map((name) => name.trim().replace(/\*$/, '')).filter(Boolean)

  // The shop offers components of these top-level equipment recipes as well as the finished items.
  const offered = new Set([
    ...heroes.flatMap((hero) => hero.items),
    ...poolItems(modeSettings, 'LimitedTimeOfferItems'),
    ...Object.values(items).filter((item) => item.mode === 'midway' && !item.scroll).map(({ name }) => name),
  ])
  for (const name of offered) {
    const recipe = recipeFor(name)
    if (recipe?.ItemResult !== name || recipe.IsObsolete === '1') continue
    for (const [, requirements] of recipe.ItemRequirements ?? []) {
      for (const component of components(requirements)) {
        if (definitions.get(component)?.ItemRecipe !== '1') offered.add(component)
      }
    }
  }

  // The verified server builds set socket_count from the equipped item's recursive
  // recipe requirements. A regular component has one slot. Recipe scrolls
  // and augment/souvenir items do not contribute slots, even when listed.
  function slotCount(name, parents = []) {
    const item = definitions.get(name)
    if (!item || parents.includes(name)) return null
    if (item.ItemRecipe === '1' || /^item_dark_carnival_(?:affix|relic_|fragile_egg$)/.test(name)) return 0
    if (item.IsObsolete === '1' || !(Number(item.ItemCost) > 0)) return null

    const recipe = recipeFor(name)
    if (!recipe || recipe.IsObsolete === '1') return 1
    if (recipe.ItemResult !== name || !recipe.ItemRequirements?.length) return null
    const totals = new Set()
    for (const [, requirements] of recipe.ItemRequirements) {
      let total = 0
      for (const component of components(requirements)) {
        const count = slotCount(component, [...parents, name])
        if (count === null) return null
        total += count
      }
      totals.add(total)
    }
    // Leave recipes with variant-dependent capacity unconfirmed as a single total.
    return totals.size === 1 ? [...totals][0] : null
  }

  const supported = Object.values(items).filter((item) => !item.scroll && offered.has(item.name))
  const enhancementSlotCount = Object.fromEntries(supported.map(({ name }) => [name, slotCount(name)]))
  const details = Object.fromEntries(supported.map(({ name, level }) => {
    const definition = definitions.get(name)
    return [name, definition ? itemDetails(name, definition, modeTokens, {
      level: level ?? (name === 'item_necronomicon' ? 1 : undefined), fallbackTokens,
    }) : null]
  }))
  return { heroes, enhancementSlotCount, details }
}

export function extractMidway({ ordinary, itemSource, languageSource, modeSources, modeLanguage, addonLanguage = '', addonEnglish = '', pool, ids }) {
  const definitions = readItemDefinitions(itemSource)
  const standardTokens = readLocalization(languageSource)
  const modeTokens = new Map([...readLocalization(modeLanguage), ...(addonLanguage ? readLocalization(addonLanguage) : [])])
  const tokens = new Map([...standardTokens, ...modeTokens])
  const fallbackTokens = addonEnglish ? readLocalization(addonEnglish) : undefined
  for (const source of modeSources) applyDefinitions(definitions, source)
  const byId = new Map(ids.flatMap((source) => [...source.matchAll(/"(item_\w+)"\s*"(\d+)"/g)]
    .map(([, name, id]) => [name, Number(id)])))
  const rootNames = new Set([...poolItems(pool, 'Antiques'), ...poolItems(pool, 'Items').filter((name) => name.startsWith('item_dc_'))]
    .filter((name) => !ordinary[name]))
  if (!rootNames.size) throw new Error('The Midway item pool is empty')
  for (const [name, definition] of definitions) {
    if (name.startsWith('item_dc_') && localizedItemName(modeTokens, name)
      && definition.ItemPurchasable === '1' && definition.IsObsolete !== '1') {
      rootNames.add(name)
    }
  }

  const candidates = new Map()
  const scrolls = new Map()
  for (const [scroll, definition] of definitions) {
    if (definition.ItemRecipe !== '1' || definition.IsObsolete === '1' || !definition.ItemRequirements?.length) continue
    const { ItemResult: target, ItemCost: cost } = definition
    const recipes = candidates.get(target) ?? []
    recipes.push({ scroll, cost: Number(cost), requirements: definition.ItemRequirements })
    candidates.set(target, recipes)
    if (Number(cost) > 0) scrolls.set(scroll, target)
  }

  const selected = new Set(rootNames)
  const recipes = {}
  for (const target of selected) {
    const definition = definitions.get(target)
    if (!definition || definition.IsObsolete === '1') throw new Error(`Missing active Midway definition: ${target}`)
    if (ordinary[target]) continue
    for (const { scroll, cost, requirements } of candidates.get(target) ?? []) {
      for (const [, row] of requirements) {
        const ingredients = row.split(';').map((part) => part.trim().replace(/\*$/, '')).filter(Boolean)
        if (!ingredients.length) continue
        if (cost > 0 && !ingredients.includes(scroll)) ingredients.push(scroll)
        const counts = new Map()
        for (const name of ingredients) {
          counts.set(name, (counts.get(name) ?? 0) + 1)
          selected.add(name)
        }
        recipes[target] ??= []
        recipes[target].push([...counts].map(([item, count]) => ({ item, count })))
      }
    }
  }

  const labelFor = (name) => {
    const localized = localizedItemName(tokens, name)
    if (localized) return localized
    // Some items only have a translated recipe name in the live language file.
    for (const { scroll } of candidates.get(name) ?? []) {
      const label = localizedItemName(tokens, scroll)?.match(/^图纸[（(](.+)[）)]$/)?.[1]
      if (label) return label
    }
    throw new Error(`Missing Chinese name: ${name}`)
  }
  const items = Object.fromEntries([...selected].filter((name) => !ordinary[name]).sort().map((name) => {
    const definition = definitions.get(name)
    const target = scrolls.get(name)
    const id = byId.get(name)
    if (!id) throw new Error(`Missing game ID: ${name}`)
    const label = target ? `图纸（${labelFor(target)}）` : labelFor(name)
    const numbered = name.match(/^(.*)_([2-9])$/)
    const level = numbered && selected.has(numbered[1]) && labelFor(numbered[1]) === label ? Number(numbered[2]) : undefined
    const texture = definition.AbilityTextureName
    const icon = target ? 'recipe' : texture?.startsWith('item_') ? texture.slice(5) : texture || name.slice(5)
    return [name, {
      id, name, label, icon: target ? icon : `midway/${icon.split('/').at(-1)}`,
      ...(level ? { level } : {}),
      ...(definition.IsAntique === '1' ? { quality: modeTokens.get('darkcarnival_tooltip_antique') } : {}),
      mode: 'midway',
      scroll: Boolean(target),
      details: itemDetails(name, definition, tokens, {
        level: level ?? (name === 'item_necronomicon' ? 1 : undefined), scroll: Boolean(target), fallbackTokens,
      }),
    }]
  }))
  const textures = Object.fromEntries(Object.values(items).filter((item) => !item.scroll).map((item) => {
    const choice = definitions.get(item.name).AbilityTextureName || item.name
    return [item.icon, choice.startsWith('item_') ? choice.slice(5) : choice]
  }))
  return { items, recipes, textures }
}

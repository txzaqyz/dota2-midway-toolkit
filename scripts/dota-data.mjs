import { crc32 } from 'node:zlib'
import { itemDetails } from './item-details.mjs'

// KeyValues 1 permits repeated keys, including every "item" entry in a shop.
export function readKeyValues(source) {
  const tokens = source.matchAll(/\/\/[^\r\n]*|"(?:\\[\s\S]|[^"\\])*"|[{}]|[^\s{}"]+/g)
  const read = () => {
    for (const [token] of tokens) {
      if (!token.startsWith('//')) return token
    }
    return undefined
  }
  const unquote = (token) => token.startsWith('"') ? token.slice(1, -1) : token
  function object(nested = false) {
    const pairs = []
    for (let key = read(); key !== undefined; key = read()) {
      if (key === '}' && nested) return pairs
      const value = read()
      if (key === '{' || key === '}' || value === undefined || value === '}') {
        throw new Error(`Invalid KeyValues near ${key}`)
      }
      pairs.push([unquote(key), value === '{' ? object(true) : unquote(value)])
    }
    if (nested) throw new Error('Unclosed KeyValues object')
    return pairs
  }
  return Object.fromEntries(object())
}

export function verifyVpkFile(index, path, bytes) {
  const line = index.split('\n').find((entry) => entry.startsWith(`${path} CRC:`))
  const [, checksum, size] = line?.match(/CRC:([a-f\d]+) size:(\d+)/i) ?? []
  if (Number(size) !== bytes.length || Number.parseInt(checksum, 16) !== crc32(bytes)) {
    throw new Error(`File does not match the current client VPK: ${path}`)
  }
}

export function readItemDefinitions(source) {
  return new Map(readKeyValues(source).DOTAAbilities
    .filter(([name, fields]) => name.startsWith('item_') && Array.isArray(fields))
    .map(([name, fields]) => [name, Object.fromEntries(fields)]))
}

export function readLocalization(source) {
  return new Map(new Map(readKeyValues(source).lang).get('Tokens')
    .map(([key, value]) => [key.toLowerCase(), value]))
}

export function localizedItemName(tokens, name) {
  const key = `dota_tooltip_ability_${name}`
  return tokens.get(key) ?? tokens.get(`${key}:n`)
}

const shopSections = [
  'consumables', 'attributes', 'weapons_armor', 'misc', 'basics',
  'support', 'magics', 'defense', 'weapons', 'artifacts', 'secretshop',
]

function compareRequirements(recipe, rows, listing, api) {
  if (!listing) throw new Error(`Recipe missing from the Valve item list: ${recipe}`)
  const canonical = (variants) => variants.map((ids) => ids.slice().sort((a, b) => a - b).join(',')).sort().join(';')
  const fromClient = rows.map((row) => row.map((name) => {
    const item = api.get(name)
    if (!item) throw new Error(`Unknown component ${name} in ${recipe}`)
    return item.id
  }))
  if (canonical(fromClient) !== canonical(listing.recipes.map(({ items }) => items))) {
    throw new Error(`Client and Valve API disagree on ${recipe}: ${JSON.stringify([fromClient, listing.recipes])}`)
  }
}

export function extractEquipment({ itemSource, shopSource, languageSource, itemList, itemIdSource }) {
  const definitions = readItemDefinitions(itemSource)
  const sections = new Map(readKeyValues(shopSource).dota_shops)
  const labels = readLocalization(languageSource)
  const api = itemList && new Map(itemList.result.data.itemabilities.map((item) => [item.name, item]))
  const ids = itemIdSource && new Map(new Map(readKeyValues(itemIdSource).DOTAAbilityIDs).get('ItemAbilities')
    .flatMap(([, group]) => group.map(([name, id]) => [name, Number(id)])))
  if (!api && !ids) throw new Error('Missing item ID source')
  const shopItem = (name) => {
    const definition = definitions.get(name)
    return definition && definition.IsObsolete !== '1'
      && (api ? api.get(name)?.neutral_item_tier === -1
        : ids.has(name) && definition.ItemIsNeutralDrop !== '1' && definition.ItemIsNeutralPassiveDrop !== '1')
  }
  const shop = new Set(shopSections.flatMap((section) =>
    sections.get(section).filter(([key]) => key === 'item').map(([, name]) => name)))

  const candidates = [...definitions].flatMap(([scroll, item]) => {
    if (item.ItemRecipe !== '1' || item.IsObsolete === '1' || !item.ItemRequirements?.length) return []
    const rows = item.ItemRequirements.map(([, row]) =>
      row.split(';').map((name) => name.trim().replace(/\*$/, '')).filter(Boolean))
    return [{ scroll, result: item.ItemResult, rows }]
  })

  // Level upgrades can be bought from the same shop slot as the base item.
  for (const { result } of candidates) {
    const base = result?.match(/^(.*)_[2-9]\d*$/)?.[1]
    if (base && shop.has(base) && shopItem(result)) shop.add(result)
  }

  const recipes = {}
  const used = new Set()
  const scrolls = new Map()
  for (const { scroll, result, rows } of candidates) {
    if (!shop.has(result)) continue
    if (api) compareRequirements(scroll, rows, api.get(scroll), api)
    const paid = Number(definitions.get(scroll).ItemCost) > 0
    if (paid) scrolls.set(scroll, result)
    used.add(result)
    recipes[result] ??= []
    for (const row of rows) {
      const counts = new Map()
      for (const name of paid ? [...row, scroll] : row) {
        if (!definitions.has(name)) throw new Error(`Missing definition for ${name}`)
        if (definitions.get(name).ItemRecipe === '1' && Number(definitions.get(name).ItemCost) > 0) {
          scrolls.set(name, definitions.get(name).ItemResult)
        }
        counts.set(name, (counts.get(name) ?? 0) + 1)
        used.add(name)
      }
      if (counts.size) recipes[result].push([...counts].map(([item, count]) => ({ item, count })))
    }
  }
  if (!used.size) throw new Error('The equipment graph is empty')

  function localized(name) {
    return localizedItemName(labels, name) || api?.get(name)?.name_loc
  }
  const items = Object.fromEntries([...used].sort().map((name) => {
    if (!shopItem(name)) throw new Error(`Invalid shop item: ${name}`)
    const target = scrolls.get(name)
    const label = target ? `图纸（${localized(target)}）` : localized(name)
    if (!label || label.includes('undefined')) throw new Error(`Missing Chinese name: ${name}`)
    const base = name.match(/^(.*)_([2-9]\d*)$/)
    const level = !target && base && shop.has(base[1]) && localized(base[1]) === label ? Number(base[2]) : undefined
    return [name, {
      id: api?.get(name).id ?? ids.get(name),
      name,
      label,
      ...(level ? { level } : {}),
      icon: target ? 'recipe' : name.slice(5),
      scroll: Boolean(target),
      details: itemDetails(name, definitions.get(name), labels, { level, scroll: Boolean(target) }),
    }]
  }))
  return { items, recipes }
}

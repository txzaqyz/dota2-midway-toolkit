// Render Valve's tooltip tokens as structured plain text, used by both modes.
function plain(text) {
  return text.replace(/\\r\\n|\\n|<br\s*\/?>|<\/?p\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/g, (entity) => ({
      '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ', '&#39;': "'",
    })[entity])
    .replace(/\\"/g, '"').trim()
}

function numbers(value) {
  if (Array.isArray(value)) value = new Map(value).get('value')
  if (typeof value !== 'string' || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:\s+[+-]?(?:\d+(?:\.\d*)?|\.\d+))*$/.test(value.trim())) return []
  return value.trim().split(/\s+/).map(Number)
}

// Generic labels are used only for well-defined stats when the per-item heading is absent.
const baseStats = {
  bonus_armor: '$armor',
  bonus_move_speed: '$move_speed',
  bonus_movement_speed: '$move_speed',
  bonus_evasion: '%$evasion',
  bonus_strength: '$str',
  bonus_agility: '$agi',
  bonus_intellect: '$int',
  bonus_all_stats: '$all',
  bonus_damage: '$damage',
  bonus_attack_speed: '$attack',
  bonus_health: '$health',
  bonus_mana: '$mana',
  bonus_health_regen: '$hp_regen',
  bonus_mana_regen: '$mana_regen',
}

export function itemDetails(name, definition, tokens, { level, scroll = false, fallbackTokens } = {}) {
  const fields = Object.entries(definition)
  const values = new Map(definition.AbilityValues ?? [])
  for (const [, entry] of definition.AbilitySpecial ?? []) {
    if (!Array.isArray(entry)) continue
    for (const [key, value] of entry) if (key !== 'var_type' && !values.has(key)) values.set(key, value)
  }
  for (const [key, value] of fields) if (key.startsWith('Ability') && typeof value === 'string') values.set(key, value)
  const byKey = new Map([...values].map(([key, value]) => [key.toLowerCase(), numbers(value)]))
  const prefix = `dota_tooltip_ability_${name}`
  const missing = new Set()
  const text = (source) => plain(source.replace(/%([a-z_][a-z0-9_]*)%/gi, (_, key) => {
    const entries = byKey.get(key.toLowerCase()) ?? []
    if (!entries.length) {
      missing.add(key)
      return '〔数值未公开〕'
    }
    return level && entries.length >= level ? String(entries[level - 1]) : entries.join(' / ')
  }).replace(/%%/g, '%'))

  const localizedDescription = tokens.get(`${prefix}_description`)
  const fallback = !localizedDescription && fallbackTokens?.get(`${prefix}_description`)
  const sections = (localizedDescription || fallback || '').split(/<h1\b[^>]*>(.*?)<\/h1>/gis)
  const summary = text(sections[0])
  const description = fallback && summary ? `（英文原文）${summary}` : summary
  const effects = []
  for (let index = 1; index < sections.length; index += 2) {
    let title = text(sections[index])
    if (title && fallback) {
      title = title.replace(/^Active:\s*/i, '主动：').replace(/^Passive:\s*/i, '被动：') + '（英文原文）'
    }
    const body = text(sections[index + 1] ?? '')
    if (title || body) effects.push({ title, text: body })
  }
  const lore = text(tokens.get(`${prefix}_lore`) ?? '')
  const notes = []
  for (let index = 0; index < 30; index++) {
    const note = tokens.get(`${prefix}_note${index}`)
    if (note) notes.push(text(note))
  }

  const stats = []
  for (const [key, entries] of byKey) {
    if (!entries.length) continue
    const itemHeading = tokens.get(`${prefix}_${key}`)
    const heading = itemHeading || baseStats[key]
    if (!heading) continue
    const label = plain(heading.replace(/[$]([a-z_]+)/gi, (_, stat) => tokens.get(`dota_ability_variable_${stat}`) ?? `$${stat}`))
      .replace(/^[%+−-]+\s*|[：:]\s*$/g, '').trim()
    if (!label || label.includes('$')) continue
    const shown = level && entries.length >= level ? [entries[level - 1]] : entries
    const value = shown.map((entry) => `${heading.includes('+') && entry > 0 ? '+' : ''}${entry}${heading.includes('%') ? '%' : ''}`).join(' / ')
    stats.push({ label, value })
  }
  const cost = numbers(definition.ItemCost)[0]
  return {
    ...(cost > 0 || (scroll && cost === 0) ? { cost } : {}),
    ...(description ? { description } : {}),
    ...(effects.length ? { effects } : {}),
    ...(lore ? { lore } : {}),
    ...(notes.length ? { notes } : {}),
    ...(stats.length ? { stats } : {}),
    ...(missing.size ? { unresolved: [...missing] } : {}),
  }
}

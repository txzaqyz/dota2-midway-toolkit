export function normalizeQuery(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/\s/g, '').replace(/ü/g, 'v')
}

export function createIndexedSearch<T extends { name: string }>(items: T[], keys: Record<string, string[]>) {
  return (query: string) => {
    const value = normalizeQuery(query)
    if (!value) return items

    const exact: T[] = []
    const prefix: T[] = []
    const partial: T[] = []
    for (const item of items) {
      const terms = keys[item.name]
      if (terms.includes(value)) exact.push(item)
      else if (terms.some((key) => key.startsWith(value))) prefix.push(item)
      else if (terms.some((key) => key.includes(value))) partial.push(item)
    }
    return exact.concat(prefix, partial)
  }
}

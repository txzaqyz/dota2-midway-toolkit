import { catalogItems } from './midway-view'
import { createIndexedSearch } from './search-index'

// Vite 根据当前兼容快照生成，浏览器只需加载三种查询键。
declare const __EQUIPMENT_KEYS__: Record<string, string[]>
export const findEquipment = createIndexedSearch(catalogItems, __EQUIPMENT_KEYS__)

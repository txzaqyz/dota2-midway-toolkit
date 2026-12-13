import type { MidwayHero } from './catalog.ts'

export const consoleBuild = '7029'
export const sources = {
  official: { label: 'DOTA 2 国服文档', url: 'https://www.dota2.com.cn/wiki/Dota_2_Workshop_Tools/Level_Design/Dota/Common_Developer_Commands.htm' },
  wiki: { label: 'Liquipedia', url: 'https://liquipedia.net/dota2/Cheats' },
  steam: { label: 'Steam 社区', url: 'https://steamcommunity.com/sharedfiles/filedetails/?id=3032435325' },
  camp: { label: 'Reddit 单人局记录', url: 'https://www.reddit.com/r/DotA2/comments/1ydmm23/trying_out_midway_of_madness_difficulty_45_and_6/' },
  levels: { label: '社区难度设置', url: 'https://telemoon.app/channel/sunrise_dota' },
  commands: { label: '命令表', url: 'https://raw.githubusercontent.com/SteamTracking/GameTracking-Dota2/master/DumpSource2/commands.txt' },
  variables: { label: '变量表', url: 'https://raw.githubusercontent.com/SteamTracking/GameTracking-Dota2/master/DumpSource2/convars.txt' },
}

export type Trust = '已验证' | '资料支持' | '待验证'
type Options = readonly (readonly [string, string])[]
export type Command = {
  id: string
  group: string
  title: string
  description: string
  place: '控制台' | '游戏聊天框'
  condition: string
  format: string
  sources: (keyof typeof sources)[]
  trust: Trust
  initial?: string
  options?: Options
  parameter?: 'gold' | 'level' | 'item' | 'unit'
}

const chat = { place: '游戏聊天框', condition: '本地局允许作弊并已选英雄', trust: '资料支持' } as const
const consoleCheat = { place: '控制台', condition: '本地主机开启 sv_cheats 1', trust: '资料支持' } as const
const toggle = [['1', '开启'], ['0', '关闭']] as const

// 只维护经过权限筛选的条目。参数由枚举、整数规则或已收录的内部键产生。
export const commands: Command[] = [
  {
    id: 'map', group: '地图与难度', title: '启动迷乱奇境', place: '控制台', trust: '资料支持',
    description: '载入本地单人地图。再次执行会重开对局。难度 1 已由用户验证，其他档位来自社区记录。',
    condition: '主菜单执行，无需先开启作弊', sources: ['camp', 'levels'],
    format: 'map camp gamemode=19 customgamemode=dark_carnival difficulty=<难度> nomapvalidation=1',
    initial: '1', options: ['1', '2', '3', '4', '5', '6'].map((n) => [n, '难度 ' + n]),
  },
  {
    id: 'cheats', group: '地图与难度', title: '本地作弊开关', place: '控制台', trust: '资料支持',
    description: '允许或禁止使用带 Cheat 标志的指令。重新载入地图后可再次查询当前值。',
    condition: '载入本地地图后，由主机执行', sources: ['official', 'variables'],
    format: 'sv_cheats <开关>', initial: '1', options: [...toggle, ['', '查询当前值']],
  },
  {
    ...chat, id: 'gold', group: '金钱与等级', title: '增加金币', trust: '已验证',
    description: '增加指定数量的不可靠金钱。用户验证了加钱指令，数值为可修改的示例。',
    format: '-gold <金币数>', initial: '5000', parameter: 'gold', sources: ['official', 'wiki'],
  },
  {
    ...chat, id: 'level', group: '金钱与等级', title: '提升英雄等级',
    description: '在当前等级上增加指定级数，实际等级上限由模式决定。',
    format: '-lvlup <增加级数>', initial: '5', parameter: 'level', sources: ['official', 'wiki'],
  },
  {
    ...chat, id: 'max', group: '金钱与等级', title: '升到满级',
    description: '在通用练习局中将英雄和技能升到最高等级。奇境技能成长规则可能不同。',
    format: '-lvlmax', sources: ['wiki'],
  },
  {
    ...consoleCheat, id: 'item', group: '物品生成', title: '为选中单位生成物品', trust: '待验证',
    description: '每条指令生成一件物品，批量复制时每行一条。',
    condition: '本地单人局开启 sv_cheats 1，选中英雄并预留背包空间',
    format: 'dota_create_item <物品内部名称>', parameter: 'item', initial: 'item_ultimate_scepter',
    sources: ['official', 'commands'],
  },
  {
    ...chat, id: 'wtf', group: '冷却与魔法', title: '开启连续施法', trust: '已验证',
    description: '取消技能和物品的冷却及魔法消耗，可能同时影响敌方单位。',
    format: '-wtf', sources: ['wiki', 'steam'],
  },
  {
    ...chat, id: 'unwtf', group: '冷却与魔法', title: '恢复正常消耗',
    description: '关闭连续施法，恢复正常的冷却与魔法消耗。',
    format: '-unwtf', sources: ['wiki', 'steam'],
  },
  {
    ...chat, id: 'refresh', group: '冷却与魔法', title: '回满状态并刷新冷却',
    description: '一次性恢复生命和魔法，刷新技能与物品冷却。其他英雄和幻象也可能受影响。',
    format: '-refresh', sources: ['official', 'wiki'],
  },
  {
    ...consoleCheat, id: 'ability', group: '冷却与魔法', title: '切换技能调试',
    description: '用控制台切换无冷却和无耗蓝状态。该设置也可能影响敌方。',
    format: 'dota_ability_debug <开关>', initial: '1', options: toggle, sources: ['official', 'wiki', 'variables'],
  },
  {
    ...chat, id: 'respawn', group: '英雄与对局', title: '复活英雄', trust: '待验证',
    description: '通用练习局中可强制复活。奇境复活位置及是否扣除队伍生命尚未确认。',
    format: '-respawn', sources: ['wiki', 'steam'],
  },
  {
    ...consoleCheat, id: 'teleport', group: '英雄与对局', title: '传送英雄', trust: '待验证',
    description: '尝试将英雄移动到鼠标指向的可行走位置。奇境房间边界可能限制传送。',
    format: 'dota_dev hero_teleport', sources: ['official', 'commands'],
  },
  {
    ...consoleCheat, id: 'speed', group: '英雄与对局', title: '调整游戏速度',
    description: '改变整局模拟速度。选择 1 倍恢复默认速度，列出的是常用预设。',
    format: 'host_timescale <倍率>', initial: '1', options: [['0.5', '0.5 倍'], ['1', '1 倍'], ['2', '2 倍']],
    sources: ['variables'],
  },
  {
    ...consoleCheat, id: 'vision', group: '英雄与对局', title: '切换全图视野',
    description: '开启全图视野以观察单位位置，关闭后恢复正常视野。奇境房间加载仍受关卡规则控制。',
    format: 'dota_all_vision <开关>', initial: '1', options: toggle, sources: ['wiki', 'variables'],
  },
  {
    id: 'pause', group: '英雄与对局', title: '暂停或继续', place: '控制台', trust: '待验证',
    description: '切换服务器暂停状态。能否暂停取决于房间规则。', condition: '本地局允许暂停',
    format: 'pause', sources: ['commands'],
  },
  {
    ...consoleCheat, id: 'unit', group: '单位与目标', title: '在鼠标位置生成英雄', trust: '待验证',
    description: '使用图鉴英雄名单中的单位名，可选友方或敌方。奇境中的阵营与行为尚未验证。',
    condition: '本地作弊局，鼠标指向可行走地面',
    format: 'dota_create_unit <单位内部名> [enemy]', initial: 'npc_dota_hero_lina', parameter: 'unit',
    sources: ['official', 'wiki', 'commands'],
  },
  {
    ...consoleCheat, id: 'objective', group: '单位与目标', title: '生成额外目标', trust: '待验证',
    description: '尝试在当前房间生成额外目标。六种参数来自命令帮助，是否计入进度尚未确认。',
    format: 'dota_dark_carnival_spawn_optional_objective <目标类型>', initial: 'capture',
    options: [['capture', '占点'], ['escort', '护送'], ['rescue', '救援'], ['retrieval', '夺回'], ['channel', '持续施法'], ['press', '按键']],
    sources: ['commands'],
  },
  {
    ...consoleCheat, id: 'phase', group: '单位与目标', title: '推进木偶王阶段', trust: '待验证',
    description: '仅在科里奥克奇在场时使用。命令说明为对首领造成等同其最大生命值的伤害以推进阶段，会改变战斗状态。',
    format: 'dota_dark_carnival_cogliacci_next_phase', sources: ['commands'],
  },
  {
    id: 'status', group: '其他实用指令', title: '查看连接状态', place: '控制台', trust: '资料支持',
    description: '输出当前服务器和客户端的连接状态。', condition: '无需开启作弊',
    format: 'status', sources: ['commands'],
  },
  {
    id: 'disconnect', group: '其他实用指令', title: '退出本地对局', place: '控制台', trust: '资料支持',
    description: '断开当前连接，结束本地单人测试。', condition: '本地对局内，无需开启作弊',
    format: 'disconnect', sources: ['commands'],
  },
]

const verifiedItems = new Set([
  'item_ultimate_scepter',
  'item_wand_of_the_brine',
  'item_dark_carnival_affix_mars_arena_of_blood_dc_spear_damage',
])

export function commandPreview(id: string, value: string, items: ReadonlyMap<string, { name: string; scroll?: boolean }>,
  heroes: readonly Pick<MidwayHero, 'id'>[], enemy = false): { text: string; trust: Trust } | undefined {
  const cmd = commands.find((entry) => entry.id === id)
  if (!cmd || typeof value !== 'string') return
  let trust = cmd.trust
  if (cmd.options) {
    if (!cmd.options.some(([option]) => option === value)) return
    if (id === 'map' && value === '1') trust = '已验证'
  } else if (cmd.parameter === 'item') {
    const item = items.get(value)
    if (!item || item.scroll || item.name !== value || !/^item_[a-z0-9_]+$/i.test(value)) return
    trust = verifiedItems.has(value) ? '已验证' : '待验证'
  } else if (cmd.parameter === 'unit') {
    if (!/^npc_dota_hero_[a-z0-9_]+$/.test(value) || !heroes.some((hero) => hero.id === value)) return
  } else if (cmd.parameter === 'gold' || cmd.parameter === 'level') {
    if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) return
  } else if (value !== '') return

  const text = cmd.format.replace(/<[^>]+>/, value).replace(' [enemy]', enemy ? ' enemy' : '').trim()
  return { text, trust }
}

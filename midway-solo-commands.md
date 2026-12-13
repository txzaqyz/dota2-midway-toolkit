# 迷乱奇境单人实用指令

网页只生成可复制的文本。下列用法限本地单人测试，普通练习房的效果不一定适用于活动地图。当前以 Windows 客户端构建 `7029`、源码修订 `11336523` 的注册表为筛选基准。

## 用户已验证的用法

| 操作 | 输入位置 | 示例 | 注意事项 |
| --- | --- | --- | --- |
| 启动单人地图 | 主菜单控制台 | `map camp gamemode=19 customgamemode=dark_carnival difficulty=1 nomapvalidation=1` | 重新执行会重新开局。用户确认的难度为 1。 |
| 获得阿哈利姆神杖 | 局内控制台 | `dota_create_item item_ultimate_scepter` | 选中自己的英雄并预留背包空间。 |
| 获得苍洋魔杖 | 局内控制台 | `dota_create_item item_wand_of_the_brine` | 直接生成的装备没有强化槽位。 |
| 获得热血竞技场战矛伤害强化 | 局内控制台 | `dota_create_item item_dark_carnival_affix_mars_arena_of_blood_dc_spear_damage` | 直接生成的强化为普通品质。 |
| 增加金币 | 游戏聊天框 | `-gold 5000` | 用户确认加钱用法，5000 为示例，替换成需要增加的整数金额。 |
| 连续施法 | 游戏聊天框 | `-wtf` | 关闭冷却及魔法消耗。恢复用法 `-unwtf` 来自通用资料。 |

## 资料支持与待验证

- [社区难度选项](https://telemoon.app/channel/sunrise_dota)及 [Reddit 单人局记录](https://www.reddit.com/r/DotA2/comments/1ydmm23/trying_out_midway_of_madness_difficulty_45_and_6/)支持在开局文本里修改 `difficulty`。工具列出 1 至 6 档，其他档位不沿用难度 1 的实测标记。
- [DOTA 2 中国官网命令说明](https://www.dota2.com.cn/wiki/Dota_2_Workshop_Tools/Level_Design/Dota/Common_Developer_Commands.htm)区分控制台与聊天框。进图后，本地主机可在控制台用 `sv_cheats 1` 开启普通作弊指令，用 `sv_cheats` 查询当前值。开启作弊不会解除开发权限限制。
- [Liquipedia 练习指令](https://liquipedia.net/dota2/Cheats)和 [Steam 社区指南](https://steamcommunity.com/sharedfiles/filedetails/?id=3032435325)提供升级、刷新和连续施法的通用用法。网页中的金额、升级级数和速度预设用于快速输入，不能据此推断引擎的参数上限。
- 其他物品统一以真实内部名生成单参数指令并标为待验证。纪念品和强化均为最低普通品质。尚未确认可设置品质、等级或槽位的参数。复活、传送、暂停、单位生成、额外目标及木偶王阶段推进也需结合活动地图规则确认。

## 维护白名单

对照本机 `game/dota/steam.inf` 与 SteamTracking 的[版本文件](https://raw.githubusercontent.com/SteamTracking/GameTracking-Dota2/master/game/dota/steam.inf)、[命令表](https://raw.githubusercontent.com/SteamTracking/GameTracking-Dota2/master/DumpSource2/commands.txt)和[变量表](https://raw.githubusercontent.com/SteamTracking/GameTracking-Dota2/master/DumpSource2/convars.txt)。这些链接随游戏更新，复查时先确认构建与修订号。标记为开发专用或明确受限的条目不进入工具。聊天快捷指令按其独立用法核对，不用控制台自动补全作为验证证据。

所有可选模板和使用条件见 [src/midway-console.ts](src/midway-console.ts)。变更可信度时记录具体命令与参数、输入位置和实际观察到的效果。

[CmdletBinding()]
param(
    [string]$Game = "${env:ProgramFiles(x86)}\Steam\steamapps\common\dota 2 beta\game",
    [string]$Cli,
    [ValidatePattern('^\d+\.\d+[a-z]?$')][string]$Patch,
    [switch]$SkipStats,
    [switch]$NoDev
)

$ErrorActionPreference = 'Stop'
if (!$Cli) { $Cli = Join-Path $PSScriptRoot '.dota-source\source2viewer-21.2\Source2Viewer-CLI.exe' }

function Invoke-ToolkitStep([string]$Title, [string[]]$Arguments) {
    Write-Host ">>> $Title" -ForegroundColor Cyan
    & npm.cmd @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Title 失败（退出码 $LASTEXITCODE）。后续步骤已停止，已写入的数据不会自动回滚。"
    }
}

Push-Location -LiteralPath $PSScriptRoot
try {
    Get-Command npm.cmd, node.exe -ErrorAction Stop | Out-Null
    if (!(Test-Path 'node_modules/.bin/vite.cmd')) { throw '请先在项目目录执行 npm.cmd ci' }
    $versionFile = Join-Path $Game 'dota\steam.inf'
    if (!(Test-Path -LiteralPath $versionFile -PathType Leaf)) { throw "未找到 $versionFile，请用 -Game 指定游戏 game 目录。" }
    if (!(Test-Path -LiteralPath $Cli -PathType Leaf)) { throw "未找到 $Cli，请用 -Cli 指定 Source2Viewer-CLI.exe 路径。" }
    $version = Get-Content -LiteralPath $versionFile -Raw
    if (!$Patch) {
        Write-Host '正在查询 Valve 官方玩法版本…'
        $json = & curl.exe -fsSL --max-time 25 --retry 1 'https://www.dota2.com/datafeed/patchnoteslist?language=english'
        if ($LASTEXITCODE -ne 0) { throw '官方版本查询失败，请核实本地玩法版本后用 -Patch 指定。' }
        $latest = ($json -join "`n" | ConvertFrom-Json).patches | Select-Object -Last 1
        if ($latest.patch_number -notmatch '^\d+\.\d+[a-z]?$') { throw '无法确认官方玩法版本，请核实后用 -Patch 指定。' }
        $Patch = $latest.patch_number
    }
    Write-Host "玩法版本 $Patch"
    $version -split '\r?\n' | Where-Object { $_ -match '^(ClientVersion|SourceRevision)=' }
    Invoke-ToolkitStep '更新原版装备' @('run', 'data:update', '--', '--local', $Game, $Cli, $Patch)
    Invoke-ToolkitStep '更新迷乱奇境装备及配方' @('run', 'data:midway', '--', $Game, $Cli)
    Invoke-ToolkitStep '更新英雄、属性与强化槽位' @('run', 'data:midway-catalog', '--', $Game, $Cli)
    Invoke-ToolkitStep '更新商店、纪念品及镶嵌强化' @('run', 'data:console-items', '--', $Game, $Cli)
    Invoke-ToolkitStep '更新古董物品和图鉴规则' @('run', 'data:midway-view', '--', $Game, $Cli)
    if ((Get-Content -LiteralPath $versionFile -Raw) -ne $version) { throw '更新期间游戏版本发生变化，请待 Steam 更新结束后重试。' }
    if (!$SkipStats) {
        Invoke-ToolkitStep '刷新英雄统计' @('run', 'data:stats', '--', '--force')
    }
    Invoke-ToolkitStep '运行回归测试' @('test')
    Invoke-ToolkitStep '构建网页' @('run', 'build')
    Write-Host '更新完成，测试和构建均已通过。' -ForegroundColor Green
    if (!$NoDev) { Invoke-ToolkitStep '启动网页，按 Ctrl+C 停止' @('run', 'dev') }
}
finally {
    Pop-Location
}

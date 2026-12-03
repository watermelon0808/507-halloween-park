param(
  [Parameter(Mandatory=$true)][string]$ProjectRoot,
  [int]$Port=8992,
  [switch]$PrepareOnly
)
$ErrorActionPreference = 'Stop'
$ProjectRoot = (Resolve-Path -LiteralPath $ProjectRoot).Path
$build = Join-Path $ProjectRoot ('.runtime/char001-h-game-' + [DateTime]::Now.ToString('yyyyMMdd-HHmmssfff'))
New-Item -ItemType Directory -Path $build -Force | Out-Null
$snapshot = Join-Path $PSScriptRoot 'tested-runtime.zip'
$frozen = Test-Path -LiteralPath $snapshot
if ($frozen) {
  Expand-Archive -LiteralPath $snapshot -DestinationPath $build
} else {
  foreach ($name in @('public','src','world-v1-server.mjs','package.json','package-lock.json')) {
    Copy-Item -LiteralPath (Join-Path $ProjectRoot $name) -Destination $build -Recurse
  }
}
foreach ($name in @('assets','node_modules')) {
  New-Item -ItemType Junction -Path (Join-Path $build $name) -Target (Join-Path $ProjectRoot $name) | Out-Null
}
$prepare=@((Join-Path $PSScriptRoot 'prepare-game.mjs'),$build)
if ($frozen) { $prepare += '--assets-only' }
& node @prepare
if ($LASTEXITCODE) { throw '独立试玩准备失败。' }
Write-Output $build
if ($PrepareOnly) { return }
$env:WORLD_V1_HOST='127.0.0.1'
$env:WORLD_V1_PORT=$Port.ToString()
$env:WORLD_V1_SCOPE='main'
$env:WORLD_V1_CONSTRUCTION_PREVIEW='0'
$env:WORLD_V1_WALLET_DB=':memory:'
$env:WORLD_V1_VERIFIED_INVITE_ORIGIN=''
& node (Join-Path $build 'world-v1-server.mjs')

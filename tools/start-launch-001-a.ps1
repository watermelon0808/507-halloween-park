param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$gameRoot = Join-Path $project '.runtime/char001-10play-local-9010'
$portable = Join-Path ([Environment]::GetFolderPath('Desktop')) 'GPT SKILL LIST/_runtimes/remotion/node-v24.22.1-win-x64/node.exe'
$nodePath = if (Test-Path -LiteralPath $portable) { $portable } else { (Get-Command node -ErrorAction Stop).Source }
$gamePort = 9010
$sitePort = 9020
function Read-LocalJson([string]$url) {
    $client = New-Object Net.WebClient
    $client.Proxy = $null
    $client.Encoding = [Text.Encoding]::UTF8
    try { return ($client.DownloadString($url) | ConvertFrom-Json) } finally { $client.Dispose() }
}
function Start-IfAbsent([int]$port, [string]$directory, [string]$entry, [scriptblock]$probe) {
    $listening = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if ($listening) {
        if (!(& $probe)) { throw "Port $port is occupied by a different build. The listener was left running." }
        return
    }
    if (!(Test-Path -LiteralPath (Join-Path $directory $entry))) { throw "Missing runtime file: $directory/$entry" }
    $process = Start-Process -FilePath $nodePath -WorkingDirectory $directory -ArgumentList $entry -WindowStyle Hidden -PassThru
    for ($i=0; $i -lt 45; $i++) {
        Start-Sleep -Seconds 1
        if ($process.HasExited) { throw "Could not start $entry (exit $($process.ExitCode))." }
        try { if (& $probe) { return } } catch [Net.WebException] {}
    }
    throw "Startup check timed out on port $port. See the local runtime configuration."
}
$env:WORLD_V1_PORT = "$gamePort"
$env:WORLD_V1_SCOPE = 'main'
$env:WORLD_V1_HOST = '127.0.0.1'
$env:WORLD_V1_CONSTRUCTION_PREVIEW = '0'
$env:PARK_SITE_PORT = "$sitePort"
$env:PARK_GAME_PORT = "$gamePort"
Start-IfAbsent $gamePort $gameRoot 'world-v1-server.mjs' {
    $world = Read-LocalJson "http://127.0.0.1:$gamePort/api/world"
    return $world.world.mainParkBuild -eq '20261204-507-10PLAY-CHAR001-LOCAL'
}
Start-IfAbsent $sitePort $project 'tools/launch-001-a-candidate.mjs' {
    $site = Read-LocalJson "http://127.0.0.1:$sitePort/api/launch-candidate"
    return $site.id -eq '507-LAUNCH-001-A' -and $site.gamePort -eq $gamePort
}
Write-Host "Ready: http://127.0.0.1:$sitePort/"
if (!$NoBrowser) { Start-Process "http://127.0.0.1:$sitePort/" }

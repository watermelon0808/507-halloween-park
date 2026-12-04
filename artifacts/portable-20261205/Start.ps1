$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$node = Join-Path $root 'runtime/node.exe'
$game = Join-Path $root 'game'
$gameProcess = $null
$siteProcess = $null
try {
    foreach ($port in @(19010)) {
        if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Port $port is occupied. Close the other game window and retry." }
    }
    $env:WORLD_V1_HOST='127.0.0.1'
    $env:WORLD_V1_PORT='19010'
    $env:WORLD_V1_SCOPE='main'
    $env:PARK_GAME_PORT='19010'
    $env:PARK_SITE_PORT='19020'
    $gameProcess = Start-Process $node -WorkingDirectory $game -ArgumentList 'world-v1-server.mjs' -WindowStyle Hidden -PassThru
    $ready=$false
    for($i=0;$i -lt 60;$i++) {
        if($gameProcess.HasExited){throw 'Game startup failed.'}
        try {
            $null=Invoke-RestMethod 'http://127.0.0.1:19010/api/world' -TimeoutSec 2
            $null=Invoke-WebRequest 'http://127.0.0.1:19010/' -UseBasicParsing -TimeoutSec 2
            $ready=$true;break
        } catch { Start-Sleep -Seconds 1 }
    }
    if(!$ready){throw 'Startup timed out.'}
    Start-Process 'http://127.0.0.1:19010/'
    Write-Host 'Game is running. Keep this window open. Press Enter here to stop.'
    $null=Read-Host
} finally {
    foreach($process in @($siteProcess,$gameProcess)) {
        if($null -ne $process -and !$process.HasExited){Stop-Process -Id $process.Id -ErrorAction SilentlyContinue}
    }
}

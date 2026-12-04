param([switch]$NoOpen, [ValidateRange(1024,65535)][int]$Port = 8983)
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$origin = "http://127.0.0.1:$Port"
$entry = "$origin/?room=CLASS507"
$runtime = Join-Path $project '.runtime'
$null = New-Item -ItemType Directory -Force -Path $runtime
function Get-RunningBuild {
    try { (Invoke-RestMethod -TimeoutSec 10 -Uri "$origin/api/world").world.build } catch { $null }
}
$build = Get-RunningBuild
if (!$build) {
    $node = Join-Path $env:USERPROFILE 'Desktop\GPT SKILL LIST\_runtimes\remotion\node-v24.22.1-win-x64\node.exe'
    if (!(Test-Path -LiteralPath $node)) { $node = (Get-Command node -CommandType Application).Source }
    $env:WORLD_V1_HOST = '127.0.0.1'
    $env:WORLD_V1_PORT = [string]$Port
    $env:WORLD_V1_SCOPE = 'main'
    $env:WORLD_V1_CONSTRUCTION_PREVIEW = '0'
    $process = Start-Process -FilePath $node -WorkingDirectory $project -ArgumentList 'world-v1-server.mjs' -WindowStyle Hidden -PassThru -RedirectStandardOutput "$runtime\classroom-$Port.out" -RedirectStandardError "$runtime\classroom-$Port.err"
    for ($i=0; $i -lt 50 -and !$build -and !$process.HasExited; $i++) {
        Start-Sleep -Milliseconds 500
        $build = Get-RunningBuild
    }
}
if ($build -ne '20261204-507-006-10PLAY-R1') { throw "Port $Port did not return the 507-006-10PLAY-R1 game. See $runtime\classroom-$Port.err" }
Write-Host "Local game: $entry"
if (!$NoOpen) { Start-Process $entry }

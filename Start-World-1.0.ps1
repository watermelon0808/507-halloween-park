param([switch]$Check)
$ErrorActionPreference = 'Stop'
$parkNodeCommand = Get-Command node -ErrorAction SilentlyContinue
$parkNode = if ($parkNodeCommand) { $parkNodeCommand.Source } else { Join-Path ([Environment]::GetFolderPath('Desktop')) 'GPT SKILL LIST/_runtimes/remotion/node-v24.22.1-win-x64/node.exe' }
if (-not (Test-Path -LiteralPath $parkNode)) { throw 'Node.js is required. Install project dependencies with the existing package-lock.json before starting.' }
$parkRoot = $PSScriptRoot
$parkCurrent = Join-Path $PSScriptRoot '.runtime/world-v1-current.json'
function Get-ParkSha256([string]$File) {
    $parkHash = [Security.Cryptography.SHA256]::Create()
    $parkStream = [IO.File]::OpenRead($File)
    try { return [BitConverter]::ToString($parkHash.ComputeHash($parkStream)).Replace('-', '').ToLowerInvariant() } finally { $parkStream.Dispose(); $parkHash.Dispose() }
}
if (Test-Path -LiteralPath $parkCurrent) {
    try {
        $parkPublished = Get-Content -LiteralPath $parkCurrent -Raw | ConvertFrom-Json
        if ($parkPublished.schemaVersion -ne 1 -or $parkPublished.build -cnotmatch '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$' -or $parkPublished.relativeRoot -cne ('.runtime/world-v1-published/' + $parkPublished.build) -or $parkPublished.entry -cne 'world-v1-server.mjs') { throw 'Invalid published pointer.' }
        $parkRoot = Join-Path $PSScriptRoot $parkPublished.relativeRoot
        $parkReportPath = Join-Path $parkRoot 'publication.json'
        if ((Get-ParkSha256 $parkReportPath) -cne $parkPublished.reportSha256) { throw 'Publication report hash differs.' }
        $parkReport = Get-Content -LiteralPath $parkReportPath -Raw | ConvertFrom-Json
        if ($parkReport.completed -ne $true -or $parkReport.build -cne $parkPublished.build -or $parkReport.allSourceAndTargetHashesMatch -ne $true) { throw 'Published snapshot is incomplete.' }
        if ((Get-ParkSha256 (Join-Path $PSScriptRoot 'package-lock.json')) -cne $parkReport.dependencyReuse.packageLockSha256) { throw 'Shared dependencies changed; verify and publish a new build.' }
        Write-Host ('World 1.0 published build: ' + $parkPublished.build)
    } catch { throw ('Published World 1.0 is unavailable; the launcher will not start a different version. ' + $_.Exception.Message) }
} else { Write-Warning 'No published World 1.0 snapshot. Starting the development working tree.' }
$parkEntry = Join-Path $parkRoot 'world-v1-server.mjs'
foreach ($parkRequired in @($parkEntry, (Join-Path $parkRoot 'public/world-v1.html'), (Join-Path $parkRoot 'assets/world-v1/world.json'), (Join-Path $parkRoot 'node_modules/ws/package.json'))) {
    if (-not (Test-Path -LiteralPath $parkRequired -PathType Leaf)) { throw ('World 1.0 required file is missing: ' + $parkRequired) }
}
if ($Check) { Write-Output $parkEntry; return }
Push-Location -LiteralPath $parkRoot
try { & $parkNode $parkEntry; if ($LASTEXITCODE -ne 0) { throw ('World 1.0 exited with code ' + $LASTEXITCODE) } } finally { Pop-Location }

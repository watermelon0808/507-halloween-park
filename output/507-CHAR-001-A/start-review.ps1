$ErrorActionPreference = 'Stop'
$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (-not $node) {
    $bundled = Join-Path $env:USERPROFILE 'Desktop\GPT SKILL LIST\_runtimes\remotion\node-v24.22.1-win-x64\node.exe'
    if (Test-Path -LiteralPath $bundled) { $node = $bundled }
}
if (-not $node) { throw 'Node.js 20 or newer is required.' }

$origin = 'http://127.0.0.1:8979'
if (-not (Get-NetTCPConnection -LocalPort 8979 -State Listen -ErrorAction SilentlyContinue)) {
    Start-Process -FilePath $node -WorkingDirectory $PSScriptRoot -ArgumentList 'preview.mjs', '8979' -WindowStyle Hidden
}
for ($i = 0; $i -lt 25; $i++) {
    try {
        $page = Invoke-WebRequest -Uri $origin -TimeoutSec 1 -UseBasicParsing
        if ($page.Content -match '507-CHAR-001') { Start-Process $origin; exit 0 }
    } catch { }
    Start-Sleep -Milliseconds 200
}
throw 'Could not open the review on port 8979.'

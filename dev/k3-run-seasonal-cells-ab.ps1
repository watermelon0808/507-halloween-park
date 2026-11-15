$ErrorActionPreference = 'Stop'
$workspace = 'C:\Users\ROG\Desktop\507\halloween-park'
if ((Get-Location).Path -ne $workspace) { throw 'Run from the named Halloween park workspace.' }
$cli = 'C:\Users\ROG\Desktop\GPT SKILL LIST\Playwright.cmd'
$stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssfffZ')
$sessionName = 'K3-SEASONAL-AB-' + $stamp
$logPath = Join-Path $workspace ('output\K3-native-seasonal-cells-ab-' + $stamp + '.txt')
if (Test-Path -LiteralPath $logPath) { throw 'Preserve the existing diagnostic log.' }
New-Item -ItemType File -Path $logPath -ErrorAction Stop | Out-Null
try {
    & $cli "-s=$sessionName" open 'about:blank#K3-SEASONAL-AB-OWNED' --browser chrome 2>&1 | Out-File -LiteralPath $logPath -Encoding utf8 -Append
    if ($LASTEXITCODE -ne 0) { throw 'Owned browser failed to open; inspect the retained log.' }
    & $cli "-s=$sessionName" run-code --filename 'dev/k3-native-seasonal-cells-ab.cjs' 2>&1 | Out-File -LiteralPath $logPath -Encoding utf8 -Append
    if ($LASTEXITCODE -ne 0) { throw 'CLI run failed; retain the attempt and inspect its log.' }
    $resultLines = @(Get-Content -LiteralPath $logPath | Where-Object { $_.StartsWith('{"completed":') })
    if ($resultLines.Count -ne 1) { throw 'Expected one complete helper result in the retained log.' }
    $observedResult = $resultLines[0] | ConvertFrom-Json
    if (-not $observedResult.completed) { throw 'A/B attempt did not complete cleanly; inspect the retained failure without retrying blindly.' }
} finally {
    & $cli "-s=$sessionName" close 2>&1 | Out-File -LiteralPath $logPath -Encoding utf8 -Append
    Write-Output "Owned session: $sessionName"
    Write-Output "Retained log: $logPath"
}

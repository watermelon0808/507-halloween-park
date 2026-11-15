param([switch]$Stop, [switch]$Open)
$ErrorActionPreference = 'Stop'
$tunnelExe = Join-Path $PSScriptRoot '.runtime/cloudflared/2026.10.7/cloudflared.exe'
$stateFile = Join-Path $PSScriptRoot '.runtime/world-v1-k-tunnel.json'
$gameOrigin = 'http://127.0.0.1:8796'
$localOrigin = 'http://127.0.0.1:8799'
function Read-KTunnelLog([string]$file) {
    if (-not (Test-Path -LiteralPath $file)) { return '' }
    $stream = [IO.File]::Open($file,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::ReadWrite)
    $reader = New-Object IO.StreamReader($stream)
    try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Get-OwnedKTunnel($record) {
    if (-not $record) { return $null }
    $candidate = Get-CimInstance Win32_Process -Filter ('ProcessId=' + [int]$record.pid) -ErrorAction SilentlyContinue
    if (-not $candidate) { return $null }
    if ($candidate.ExecutablePath -ine $tunnelExe -or -not $candidate.CommandLine.Contains($localOrigin) -or -not $candidate.CommandLine.Contains($record.logFile)) { throw 'K tunnel process identity differs; no unrelated process was stopped.' }
    return $candidate
}
$previous = $null
if (Test-Path -LiteralPath $stateFile) { $previous = Get-Content -LiteralPath $stateFile -Raw -Encoding UTF8 | ConvertFrom-Json }
if ($Stop) {
    $owned = Get-OwnedKTunnel $previous
    if ($owned) { Stop-Process -Id $owned.ProcessId; Write-Host '已关闭K版公网通道，本地游戏仍可使用。' } else { Write-Host 'K版公网通道当前未运行。' }
    if ($previous) { $previous.ready = $false; [IO.File]::WriteAllText($stateFile,($previous | ConvertTo-Json),(New-Object Text.UTF8Encoding($false))) }
    return
}
$pointer = Get-Content -LiteralPath (Join-Path $PSScriptRoot '.runtime/world-v1-local-current.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($pointer.build -cnotin @('20261115K','20261115K1','20261115K2','20261115K3')) { throw 'The verified local pointer is not K or its K1/K2/K3 bug-fix derivatives; this launcher will not publish another build.' }
$publicBuild = $pointer.build
& (Join-Path $PSScriptRoot 'Start-World-Local.ps1') -NoOpen
if ((Get-FileHash -LiteralPath $tunnelExe -Algorithm SHA256).Hash.ToLowerInvariant() -cne '2493dbc168923bb3e59e5e7716f71deced92992eea9acd6e9d74f84ac7751343' -or (Get-AuthenticodeSignature -LiteralPath $tunnelExe).Status -ne 'Valid') { throw 'Pinned tunnel executable verification failed.' }
$gatewayFile = Join-Path $PSScriptRoot 'tools/k-public-gateway.mjs'
$nodeExe = Join-Path ([Environment]::GetFolderPath('Desktop')) 'GPT SKILL LIST/_runtimes/remotion/node-v24.22.1-win-x64/node.exe'
$gatewayListeners = @(Get-NetTCPConnection -LocalPort 8799 -State Listen -ErrorAction SilentlyContinue)
if ($gatewayListeners.Count) {
    $gatewayOwners = @($gatewayListeners | Select-Object -ExpandProperty OwningProcess -Unique)
    if ($gatewayOwners.Count -ne 1 -or @($gatewayListeners | Where-Object { $_.LocalAddress -cne '127.0.0.1' }).Count) { throw 'Gateway port 8799 is occupied by another service; nothing stopped.' }
    $gatewayProcess = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $gatewayOwners[0])
    if ($gatewayProcess.ExecutablePath -ine $nodeExe -or -not $gatewayProcess.CommandLine.Contains('"' + $gatewayFile + '"')) { throw 'Gateway owner does not match; nothing stopped.' }
    $gatewayPid = $gatewayProcess.ProcessId
} else {
    $gatewayTag = 'output/k-public-gateway-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff')
    $gatewayStarted = Start-Process -FilePath $nodeExe -ArgumentList ('"' + $gatewayFile + '"') -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $PSScriptRoot ($gatewayTag + '.stdout.log')) -RedirectStandardError (Join-Path $PSScriptRoot ($gatewayTag + '.stderr.log')) -PassThru
    $gatewayPid = $gatewayStarted.Id
}
$gatewayResponse = $null
for ($attempt=0; $attempt -lt 30; $attempt++) { try { $gatewayResponse = Invoke-WebRequest -UseBasicParsing -Uri ($localOrigin + '/public/world-v1.html') -TimeoutSec 2; break } catch { Start-Sleep -Milliseconds 200 } }
if (-not $gatewayResponse -or $gatewayResponse.StatusCode -ne 200 -or -not $gatewayResponse.Content.Contains($publicBuild)) { throw 'Gateway did not serve the selected K build; public tunnel not started.' }
$owned = Get-OwnedKTunnel $previous
if ($owned) {
    if (-not $previous.publicOrigin) {
        $recovered = [regex]::Match((Read-KTunnelLog $previous.logFile),'https://[a-z0-9-]+\.trycloudflare\.com')
        if (-not $recovered.Success) { throw ('Existing K tunnel is still starting; no duplicate process started. Log: ' + $previous.logFile) }
        $previous.publicOrigin = $recovered.Value
        $previous.gameUrl = $recovered.Value + '/public/world-v1.html?room=CLASS507&v=' + $publicBuild
        $previous.ready = $true
    }
    $previous.gatewayPid = $gatewayPid
    $previous.build = $publicBuild
    $previous.gameUrl = $previous.publicOrigin + '/public/world-v1.html?room=CLASS507&v=' + $publicBuild
    [IO.File]::WriteAllText($stateFile,($previous | ConvertTo-Json),(New-Object Text.UTF8Encoding($false)))
    Write-Host '复用当前K版免费公网通道。'; Write-Host $previous.gameUrl
    if ($Open) { Start-Process -FilePath $previous.gameUrl }
    return
}
$tag = 'k-public-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff')
$logFile = Join-Path $PSScriptRoot ('output/' + $tag + '.log')
$stdout = Join-Path $PSScriptRoot ('output/' + $tag + '.stdout.log')
$stderr = Join-Path $PSScriptRoot ('output/' + $tag + '.stderr.log')
$arguments = @('tunnel','--no-autoupdate','--protocol','http2','--edge-ip-version','4','--url',$localOrigin,'--logfile',('"' + $logFile + '"'))
$started = Start-Process -FilePath $tunnelExe -ArgumentList $arguments -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
$record = [ordered]@{ build=$publicBuild; ready=$false; pid=$started.Id; localOrigin=$localOrigin; gameOrigin=$gameOrigin; gatewayPid=$gatewayPid; publicOrigin=$null; gameUrl=$null; logFile=$logFile; stdout=$stdout; stderr=$stderr; startedAt=[DateTime]::UtcNow.ToString('o'); temporary=$true; accountRequired=$false; regionsVerified=@() }
$utf8 = New-Object Text.UTF8Encoding($false)
[IO.File]::WriteAllText($stateFile,($record | ConvertTo-Json),$utf8)
$timer = [Diagnostics.Stopwatch]::StartNew()
while ($timer.Elapsed.TotalSeconds -lt 45) {
    $started.Refresh(); if ($started.HasExited) { throw ('Tunnel exited; see ' + $stderr) }
    $content = ''; try { $content = Read-KTunnelLog $logFile } catch {}
    $match = [regex]::Match($content,'https://[a-z0-9-]+\.trycloudflare\.com')
    if ($match.Success) {
        $record.publicOrigin = $match.Value
        $record.gameUrl = $match.Value + '/public/world-v1.html?room=CLASS507&v=' + $publicBuild
        $record.ready = $true
        [IO.File]::WriteAllText($stateFile,($record | ConvertTo-Json),$utf8)
        Write-Host 'K版免费公网通道已开启；电脑、游戏和通道需持续运行。'
        Write-Host '此地址用于试玩；重新创建通道后地址会变化。'
        Write-Host $record.gameUrl
        if ($Open) { Start-Process -FilePath $record.gameUrl }
        return
    }
    Start-Sleep -Milliseconds 500
}
throw ('Tunnel address not ready within 45 seconds; process retained. Logs: ' + $logFile)

param([switch]$Check, [switch]$NoOpen, [ValidateRange(1024,65535)][int]$Port = 8796)
$ErrorActionPreference = 'Stop'
$parkPointerFile = Join-Path $PSScriptRoot '.runtime/world-v1-local-current.json'
if (-not (Test-Path -LiteralPath $parkPointerFile -PathType Leaf)) { throw '[LOCAL_FREEZE_REQUIRED] 请先完成本地冻结并配置本地稳定版指针；不会启动工作区或其他版本。' }

function Get-ParkLocalSha256([string]$File) {
    $parkHash = [Security.Cryptography.SHA256]::Create()
    $parkStream = [IO.File]::OpenRead($File)
    try { return [BitConverter]::ToString($parkHash.ComputeHash($parkStream)).Replace('-', '').ToLowerInvariant() } finally { $parkStream.Dispose(); $parkHash.Dispose() }
}
try {
    $parkPointer = Get-Content -LiteralPath $parkPointerFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if (($parkPointer.schemaVersion -isnot [int] -and $parkPointer.schemaVersion -isnot [long]) -or $parkPointer.schemaVersion -ne 1 -or $parkPointer.build -isnot [string] -or $parkPointer.build -cnotmatch '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$' -or $parkPointer.relativeRoot -cne ('.runtime/world-v1-published/' + $parkPointer.build) -or $parkPointer.entry -cne 'world-v1-server.mjs' -or $parkPointer.reportSha256 -cnotmatch '^[a-f0-9]{64}$' -or $parkPointer.formalRelease -isnot [bool] -or $parkPointer.formalRelease -ne $false -or $parkPointer.localOnly -isnot [bool] -or $parkPointer.localOnly -ne $true) { throw '[INVALID_LOCAL_POINTER] 本地稳定版指针格式或范围不正确。' }
    $parkRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot $parkPointer.relativeRoot))
    $parkReportFile = Join-Path $parkRoot 'publication.json'
    if ((Get-ParkLocalSha256 $parkReportFile) -cne $parkPointer.reportSha256) { throw '[PUBLICATION_HASH] 冻结报告指纹不符。' }
    $parkReport = Get-Content -LiteralPath $parkReportFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if (($parkReport.schemaVersion -isnot [int] -and $parkReport.schemaVersion -isnot [long]) -or $parkReport.schemaVersion -ne 1 -or $parkReport.completed -isnot [bool] -or $parkReport.completed -ne $true -or $parkReport.allSourceAndTargetHashesMatch -isnot [bool] -or $parkReport.allSourceAndTargetHashesMatch -ne $true -or $parkReport.build -cne $parkPointer.build -or $parkReport.relativeRoot -cne $parkPointer.relativeRoot -or $parkReport.entry -cne $parkPointer.entry -or $parkReport.formalRelease -isnot [bool] -or $parkReport.formalRelease -ne $false -or $parkReport.localOnly -isnot [bool] -or $parkReport.localOnly -ne $true) { throw '[INCOMPLETE_LOCAL_PUBLICATION] 本地冻结尚未完成或构建不匹配。' }
    $parkLockSha = $parkReport.dependencyReuse.packageLockSha256
    if ($parkLockSha -cnotmatch '^[a-f0-9]{64}$' -or (Get-ParkLocalSha256 (Join-Path $PSScriptRoot 'package-lock.json')) -cne $parkLockSha -or (Get-ParkLocalSha256 (Join-Path $parkRoot 'package-lock.json')) -cne $parkLockSha) { throw '[DEPENDENCY_HASH] 项目依赖锁文件已变化，请重新核验并冻结。' }
    $parkRequired = @('world-v1-server.mjs', 'public/world-v1.html', 'assets/world-v1/world.json', 'package.json', 'package-lock.json', 'src/world-v1/client.js', 'src/world-v1/game-rules.js', 'src/world-v1/motion.js')
    $parkCritical = @($parkReport.files | Where-Object { $parkRequired -ccontains $_.file -or $_.file -cmatch '\.(?:js|mjs)$' })
    foreach ($parkName in $parkRequired) { if (@($parkCritical | Where-Object { $_.file -ceq $parkName }).Count -ne 1) { throw ('[MISSING_FINGERPRINT] 缺少唯一的冻结指纹：' + $parkName) } }
    if (@($parkCritical | Group-Object file | Where-Object { $_.Count -ne 1 }).Count) { throw '[DUPLICATE_FINGERPRINT] 冻结模块指纹重复。' }
    foreach ($parkRecord in $parkCritical) {
        $parkName = [string]$parkRecord.file
        if ([IO.Path]::IsPathRooted($parkName) -or $parkName.Contains('\') -or $parkName -match '(^|/)\.\.?(/|$)' -or $parkName.Contains(':')) { throw '[INVALID_FROZEN_PATH] 冻结模块路径越界。' }
        $parkFile = [IO.Path]::GetFullPath((Join-Path $parkRoot $parkName))
        if (-not $parkFile.StartsWith($parkRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -or $parkRecord.sha256 -cnotmatch '^[a-f0-9]{64}$' -or ($parkRecord.bytes -isnot [int] -and $parkRecord.bytes -isnot [long]) -or (Get-Item -LiteralPath $parkFile).Length -ne $parkRecord.bytes -or (Get-ParkLocalSha256 $parkFile) -cne $parkRecord.sha256) { throw ('[FROZEN_FILE_HASH] 冻结文件缺失或指纹变化：' + $parkName) }
    }
    foreach ($parkDependency in @('node_modules/ws/package.json', 'node_modules/three/package.json')) { if (-not (Test-Path -LiteralPath (Join-Path $parkRoot $parkDependency) -PathType Leaf)) { throw ('[MISSING_DEPENDENCY] 缺少现有项目依赖：' + $parkDependency) } }
} catch { throw ('本地稳定版不可用，未启动其他版本。' + $_.Exception.Message) }
if ($Check) { Write-Output $parkRoot; return }

$parkEntry = Join-Path $parkRoot $parkPointer.entry
$parkHtml = @($parkCritical | Where-Object { $_.file -ceq 'public/world-v1.html' })[0]
$parkUrl = 'http://127.0.0.1:' + $Port + '/public/world-v1.html?room=CLASS507&v=' + $parkPointer.build
function Get-ParkLocalListeners { Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $_.LocalPort -eq $Port } }
function Test-ParkLocalOwner([object[]]$Listeners) {
    if (-not $Listeners.Count -or @($Listeners | Where-Object { $_.LocalAddress -cne '127.0.0.1' }).Count) { return $false }
    $Owners = @($Listeners | Select-Object -ExpandProperty OwningProcess -Unique)
    if ($Owners.Count -ne 1) { return $false }
    try {
        $parkProcess = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $Owners[0]) -ErrorAction Stop
        $parkArgument = [regex]::Escape($parkEntry)
        return $parkProcess.Name -ieq 'node.exe' -and [regex]::IsMatch($parkProcess.CommandLine, '^\s*(?:"[^"]+"|\S+)\s+(?:"' + $parkArgument + '"|' + $parkArgument + ')(?:\s|$)', [Text.RegularExpressions.RegexOptions]::IgnoreCase)
    } catch { return $false }
}
function Test-ParkLocalHtml {
    $parkResponse = $null; $parkMemory = $null; $parkHasher = $null
    try {
        $parkRequest = [Net.HttpWebRequest]::Create($parkUrl); $parkRequest.Proxy = $null; $parkRequest.Timeout = 1000; $parkRequest.ReadWriteTimeout = 1000; $parkRequest.KeepAlive = $false; $parkRequest.Headers['Accept-Encoding'] = 'identity'; $parkRequest.Headers['Cache-Control'] = 'no-cache'
        $parkResponse = $parkRequest.GetResponse()
        if ([int]$parkResponse.StatusCode -ne 200 -or $parkResponse.ContentLength -ne $parkHtml.bytes -or $parkResponse.ContentEncoding -notin @('', 'identity')) { return $false }
        $parkMemory = New-Object IO.MemoryStream; $parkResponse.GetResponseStream().CopyTo($parkMemory); $parkHasher = [Security.Cryptography.SHA256]::Create()
        return [BitConverter]::ToString($parkHasher.ComputeHash($parkMemory.ToArray())).Replace('-', '').ToLowerInvariant() -ceq $parkHtml.sha256
    } catch { return $false } finally { if ($parkResponse) { $parkResponse.Close() }; if ($parkMemory) { $parkMemory.Dispose() }; if ($parkHasher) { $parkHasher.Dispose() } }
}
$parkOwners = @(Get-ParkLocalListeners)
if ($parkOwners.Count) {
    if (-not (Test-ParkLocalOwner $parkOwners) -or -not (Test-ParkLocalHtml)) { throw ('[PORT_IN_USE] 端口 ' + $Port + ' 已被占用，无法确认是本指针的完整冻结版本；未停止任何进程。') }
    Write-Host ('复用已核验的本地稳定版 ' + $parkPointer.build + '，端口 ' + $Port)
} else {
    $parkNodePaths = @((Join-Path ([Environment]::GetFolderPath('Desktop')) 'GPT SKILL LIST/_runtimes/remotion/node-v24.22.1-win-x64/node.exe'), (Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe'))
    $parkInstalledNode = Get-Command node -ErrorAction SilentlyContinue
    if ($parkInstalledNode) { $parkNodePaths += $parkInstalledNode.Source }
    $parkNode = $parkNodePaths | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    if (-not $parkNode) { throw '[MISSING_NODE] 未找到现有 Node 运行环境；本入口不会安装依赖或修改 PATH。' }
    $parkLogRoot = Join-Path $PSScriptRoot '.runtime/world-v1-local-logs'; [void][IO.Directory]::CreateDirectory($parkLogRoot)
    $parkLogName = $parkPointer.build + '-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '-' + $PID
    $parkStdout = Join-Path $parkLogRoot ($parkLogName + '.stdout.log'); $parkStderr = Join-Path $parkLogRoot ($parkLogName + '.stderr.log')
    $parkOldHost = [Environment]::GetEnvironmentVariable('WORLD_V1_HOST', 'Process'); $parkOldPort = [Environment]::GetEnvironmentVariable('WORLD_V1_PORT', 'Process')
    try {
        $env:WORLD_V1_HOST = '127.0.0.1'; $env:WORLD_V1_PORT = [string]$Port
        $parkStarted = Start-Process -FilePath $parkNode -ArgumentList ('"' + $parkEntry + '"') -WorkingDirectory $parkRoot -WindowStyle Hidden -RedirectStandardOutput $parkStdout -RedirectStandardError $parkStderr -PassThru
    } finally { [Environment]::SetEnvironmentVariable('WORLD_V1_HOST', $parkOldHost, 'Process'); [Environment]::SetEnvironmentVariable('WORLD_V1_PORT', $parkOldPort, 'Process') }
    $parkReady = $false; $parkWait = [Diagnostics.Stopwatch]::StartNew()
    while ($parkWait.Elapsed.TotalSeconds -lt 30) {
        $parkStarted.Refresh(); if ($parkStarted.HasExited) { throw ('[LOCAL_SERVER_EXITED] 本地进程已退出，请查看日志：' + $parkStderr) }
        $parkOwners = @(Get-ParkLocalListeners)
        if ((Test-ParkLocalOwner $parkOwners) -and (Test-ParkLocalHtml)) { $parkReady = $true; break }
        Start-Sleep -Milliseconds 200
    }
    if (-not $parkReady) { throw ('[LOCAL_START_TIMEOUT] 30秒内未核验就绪；未自动停止进程 ' + $parkStarted.Id + '，请查看日志：' + $parkStderr) }
    Write-Host ('已启动本地稳定版 ' + $parkPointer.build + '。日志：' + $parkStdout)
}
Write-Host $parkUrl
if (-not $NoOpen) { Start-Process -FilePath $parkUrl }

param([string]$Package='20261116K3S',[ValidateSet(8806,8807)][int]$BackendPort=8806,[switch]$SwitchOnly,[switch]$StageOnly)
$ErrorActionPreference='Stop'
$taskRoot=Split-Path -Parent $PSScriptRoot
$taskRuntime=Join-Path $taskRoot '.runtime'
$taskNode=Join-Path ([Environment]::GetFolderPath('Desktop')) 'GPT SKILL LIST/_runtimes/remotion/node-v24.22.1-win-x64/node.exe'
$taskTunnel=Join-Path $taskRuntime 'cloudflared/2026.10.7/cloudflared.exe'
$taskState=Join-Path $taskRuntime 'tonight-tunnel.json'
$taskPointer=Join-Path $taskRuntime 'tonight-active.json'
$taskUtf8=New-Object Text.UTF8Encoding($false)
function Save-TonightJson([string]$File,$Value){
    $temporary=$File+'.'+[guid]::NewGuid().ToString('N')+'.tmp'
    [IO.File]::WriteAllText($temporary,($Value|ConvertTo-Json -Depth 8),$taskUtf8)
    if(Test-Path -LiteralPath $File){[IO.File]::Replace($temporary,$File,($File+'.previous'))}else{[IO.File]::Move($temporary,$File)}
}
function TonightListener([int]$Port){return @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)}
function Assert-TonightOwner([int]$Port,[string]$Script,[string]$Argument){
    $listeners=@(TonightListener $Port)
    if(-not $listeners.Count){return $null}
    $owners=@($listeners|Select-Object -ExpandProperty OwningProcess -Unique)
    if($owners.Count -ne 1 -or @($listeners|Where-Object {$_.LocalAddress -cne '127.0.0.1'}).Count){throw ('Port '+$Port+' belongs to another service; nothing stopped')}
    $owner=Get-CimInstance Win32_Process -Filter ('ProcessId='+$owners[0])
    if($owner.ExecutablePath -ine $taskNode -or -not $owner.CommandLine.Contains($Script) -or ($Argument -and -not $owner.CommandLine.Contains($Argument))){throw ('Port '+$Port+' process identity differs; nothing stopped')}
    return $owner.ProcessId
}
if($Package -cnotmatch '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$'){throw 'Invalid frozen package name'}
$taskFrozen=Join-Path $taskRuntime ('world-v1-published/'+$Package)
if((Get-Item -LiteralPath $taskFrozen).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Frozen package must not be a link'}
$taskPublicationFile=Join-Path $taskFrozen 'publication.json'
$taskPublication=Get-Content -LiteralPath $taskPublicationFile -Raw -Encoding UTF8|ConvertFrom-Json
if($taskPublication.completed -ne $true -or $taskPublication.entry -cne 'world-v1-server.mjs'){throw 'Frozen package incomplete'}
if($Package -ceq '20261116K3S' -and (Get-FileHash -LiteralPath $taskPublicationFile -Algorithm SHA256).Hash.ToLowerInvariant() -cne '2860124e52b6f309f91e3722c507435918abdc8650e731e55feeed0d6c32530c'){throw 'K3S frozen publication identity differs'}
$taskTag='tonight-'+(Get-Date -Format 'yyyyMMdd-HHmmss-fff')
$taskBackendScript=Join-Path $PSScriptRoot 'tonight-backend.mjs'
if($StageOnly){
    $taskLive=$null
    if(Test-Path -LiteralPath $taskPointer){$taskLive=Get-Content -LiteralPath $taskPointer -Raw -Encoding UTF8|ConvertFrom-Json}
    $taskStagedPid=Assert-TonightOwner $BackendPort $taskBackendScript ''
    if($taskStagedPid){
        $taskStagedProcess=Get-CimInstance Win32_Process -Filter ('ProcessId='+$taskStagedPid)
        if(-not $taskStagedProcess.CommandLine.Contains($Package)){
            if($taskLive -and $taskLive.backendPort -eq $BackendPort){throw 'This is the active public backend; staging did not stop it'}
            Stop-Process -Id $taskStagedPid
            for($attempt=0;$attempt -lt 20 -and @(TonightListener $BackendPort).Count;$attempt++){Start-Sleep -Milliseconds 100}
        }
    }
}
$taskBackendPid=Assert-TonightOwner $BackendPort $taskBackendScript $Package
if(-not $taskBackendPid){
    $taskBackend=Start-Process -FilePath $taskNode -ArgumentList @(('"'+$taskBackendScript+'"'),$Package,$BackendPort) -WorkingDirectory $taskRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $taskRoot ('output/'+$taskTag+'-backend.stdout.log')) -RedirectStandardError (Join-Path $taskRoot ('output/'+$taskTag+'-backend.stderr.log')) -PassThru
    $taskBackendPid=$taskBackend.Id
}
$taskApi=$null
for($attempt=0;$attempt -lt 30;$attempt++){try{$taskApi=Invoke-RestMethod -Uri ('http://127.0.0.1:'+$BackendPort+'/api/world') -TimeoutSec 3;break}catch{Start-Sleep -Milliseconds 200}}
if(-not $taskApi -or $taskApi.world.build -cne $taskPublication.build){throw 'Tonight backend did not serve the selected frozen build; pointer unchanged'}
$taskBackendOrigin='http://127.0.0.1:'+$BackendPort
$taskProbe=Invoke-WebRequest -UseBasicParsing -Uri ($taskBackendOrigin+'/public/world-v1.html') -TimeoutSec 5
if($taskProbe.StatusCode -ne 200 -or -not $taskProbe.Content.Contains($taskPublication.build)){throw 'Tonight HTML validation failed; pointer unchanged'}
$taskPreviousActive=$null
if(Test-Path -LiteralPath $taskPointer){$taskPreviousActive=Get-Content -LiteralPath $taskPointer -Raw -Encoding UTF8|ConvertFrom-Json}
$taskActive=[ordered]@{package=$Package;build=$taskPublication.build;backendPort=$BackendPort;backendPid=$taskBackendPid;publicationSha256=(Get-FileHash -LiteralPath $taskPublicationFile -Algorithm SHA256).Hash.ToLowerInvariant();selectedAt=[DateTime]::UtcNow.ToString('o')}
if($StageOnly){Save-TonightJson (Join-Path $taskRuntime 'tonight-candidate.json') $taskActive;Write-Host ('Candidate ready at '+$taskBackendOrigin+'/public/world-v1.html?room=CLASS507&v='+$taskPublication.build);return}
Save-TonightJson $taskPointer $taskActive
$taskRecord=$null
if(Test-Path -LiteralPath $taskState){$taskRecord=Get-Content -LiteralPath $taskState -Raw -Encoding UTF8|ConvertFrom-Json}
if($taskRecord -and $taskRecord.ready){$taskRecord.build=$taskPublication.build;$taskRecord.gameOrigin=$taskBackendOrigin;$taskRecord.gameUrl=$taskRecord.publicOrigin+'/public/world-v1.html?room=CLASS507&v='+$taskPublication.build;Save-TonightJson $taskState $taskRecord}
if($SwitchOnly){Write-Host ($taskActive|ConvertTo-Json);if($taskRecord){Write-Host $taskRecord.gameUrl};return}
$taskGatewayScript=Join-Path $PSScriptRoot 'tonight-gateway.mjs'
$taskGatewayPid=Assert-TonightOwner 8809 $taskGatewayScript ''
if(-not $taskGatewayPid){$taskGateway=Start-Process -FilePath $taskNode -ArgumentList ('"'+$taskGatewayScript+'"') -WorkingDirectory $taskRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $taskRoot ('output/'+$taskTag+'-gateway.stdout.log')) -RedirectStandardError (Join-Path $taskRoot ('output/'+$taskTag+'-gateway.stderr.log')) -PassThru;$taskGatewayPid=$taskGateway.Id}
$taskGatewayResponse=$null
for($attempt=0;$attempt -lt 30;$attempt++){try{$taskGatewayResponse=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8809/public/world-v1.html' -TimeoutSec 2;break}catch{Start-Sleep -Milliseconds 200}}
if(-not $taskGatewayResponse -or $taskGatewayResponse.StatusCode -ne 200 -or -not $taskGatewayResponse.Content.Contains($taskPublication.build)){throw 'Tonight gateway validation failed; tunnel unchanged'}
if($taskRecord){
    $taskOwned=Get-CimInstance Win32_Process -Filter ('ProcessId='+[int]$taskRecord.pid) -ErrorAction SilentlyContinue
    if($taskOwned){
        if($taskOwned.ExecutablePath -ine $taskTunnel -or -not $taskOwned.CommandLine.Contains('http://127.0.0.1:8809') -or -not $taskOwned.CommandLine.Contains($taskRecord.logFile)){throw 'Tonight tunnel identity differs; nothing stopped'}
        if(-not $taskRecord.ready -and (Test-Path -LiteralPath $taskRecord.logFile)){
            $recoveredMatch=[regex]::Match((Get-Content -LiteralPath $taskRecord.logFile -Raw -Encoding UTF8),'https://[a-z0-9-]+\.trycloudflare\.com')
            if($recoveredMatch.Success){$taskRecord.publicOrigin=$recoveredMatch.Value;$taskRecord.gameUrl=$recoveredMatch.Value+'/public/world-v1.html?room=CLASS507&v='+$taskPublication.build;$taskRecord.build=$taskPublication.build;$taskRecord.ready=$true;Save-TonightJson $taskState $taskRecord}
        }
        if($taskRecord.ready){Write-Host $taskRecord.gameUrl;return}
        throw ('Tonight tunnel still starting. Check '+$taskRecord.logFile)
    }
}
if((Get-FileHash -LiteralPath $taskTunnel -Algorithm SHA256).Hash.ToLowerInvariant() -cne '2493dbc168923bb3e59e5e7716f71deced92992eea9acd6e9d74f84ac7751343' -or (Get-AuthenticodeSignature -LiteralPath $taskTunnel).Status -ne 'Valid'){throw 'Pinned tunnel executable verification failed'}
$taskLog=Join-Path $taskRoot ('output/'+$taskTag+'-tunnel.log')
$taskStdout=Join-Path $taskRoot ('output/'+$taskTag+'-tunnel.stdout.log')
$taskStderr=Join-Path $taskRoot ('output/'+$taskTag+'-tunnel.stderr.log')
$taskStarted=Start-Process -FilePath $taskTunnel -ArgumentList @('tunnel','--no-autoupdate','--protocol','http2','--edge-ip-version','4','--url','http://127.0.0.1:8809','--logfile',('"'+$taskLog+'"')) -WorkingDirectory $taskRoot -WindowStyle Hidden -RedirectStandardOutput $taskStdout -RedirectStandardError $taskStderr -PassThru
$taskRecord=[ordered]@{build=$taskPublication.build;ready=$false;pid=$taskStarted.Id;localOrigin='http://127.0.0.1:8809';gameOrigin=$taskBackendOrigin;gatewayPid=$taskGatewayPid;publicOrigin=$null;gameUrl=$null;logFile=$taskLog;stdout=$taskStdout;stderr=$taskStderr;startedAt=[DateTime]::UtcNow.ToString('o');temporary=$true;accountRequired=$false;regionsVerified=@()}
Save-TonightJson $taskState $taskRecord
$taskTimer=[Diagnostics.Stopwatch]::StartNew()
while($taskTimer.Elapsed.TotalSeconds -lt 45){
    $taskStarted.Refresh();if($taskStarted.HasExited){throw ('Tunnel exited; see '+$taskStderr)}
    $taskContent='';if(Test-Path -LiteralPath $taskLog){$taskContent=Get-Content -LiteralPath $taskLog -Raw -Encoding UTF8}
    $taskMatch=[regex]::Match($taskContent,'https://[a-z0-9-]+\.trycloudflare\.com')
    if($taskMatch.Success){$taskRecord.publicOrigin=$taskMatch.Value;$taskRecord.gameUrl=$taskMatch.Value+'/public/world-v1.html?room=CLASS507&v='+$taskPublication.build;$taskRecord.ready=$true;Save-TonightJson $taskState $taskRecord;Write-Host $taskRecord.gameUrl;return}
    Start-Sleep -Milliseconds 500
}
throw ('Tunnel address not ready yet; existing process retained. Log: '+$taskLog)

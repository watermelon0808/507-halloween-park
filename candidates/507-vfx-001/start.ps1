param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$runtime = Join-Path $project '.runtime/507-vfx-001-playable'
$node = (Get-Command node -CommandType Application | Select-Object -First 1).Source
& $node (Join-Path $PSScriptRoot 'prepare.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Candidate preparation failed' }
$existing = Get-NetTCPConnection -LocalPort 9031 -State Listen -ErrorAction SilentlyContinue
if (!$existing) {
  $env:WORLD_V1_HOST='127.0.0.1'
  $env:WORLD_V1_PORT='9031'
  $env:WORLD_V1_SCOPE='main'
  $env:WORLD_V1_CONSTRUCTION_PREVIEW='0'
  $env:WORLD_V1_WALLET_DB=Join-Path $runtime '.runtime/wallets/9031/park-wallets.sqlite'
  $walletDir=Split-Path $env:WORLD_V1_WALLET_DB -Parent
  [IO.Directory]::CreateDirectory($walletDir) | Out-Null
  $process=Start-Process -FilePath $node -ArgumentList 'world-v1-server.mjs' -WorkingDirectory $runtime -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtime 'server.out') -RedirectStandardError (Join-Path $runtime 'server.err')
  for ($i=0; $i -lt 45; $i++) {
    if ($process.HasExited) { throw ('Startup failed. See ' + (Join-Path $runtime 'server.err')) }
    if (Get-NetTCPConnection -LocalPort 9031 -State Listen -ErrorAction SilentlyContinue) { break }
    Start-Sleep -Milliseconds 500
  }
}
$identity = Invoke-RestMethod 'http://127.0.0.1:9031/public/vfx-001/revision.json'
if ($identity.id -ne '507-VFX-001') { throw 'Port 9031 belongs to a different service' }
if (!$NoBrowser) { Start-Process 'http://127.0.0.1:9031/?room=FOG507' }
Write-Output 'http://127.0.0.1:9031/?room=FOG507'

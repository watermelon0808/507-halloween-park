$ErrorActionPreference = 'Stop'
$parkNodeCommand = Get-Command node -ErrorAction SilentlyContinue
$parkNode = if ($parkNodeCommand) { $parkNodeCommand.Source } else { Join-Path ([Environment]::GetFolderPath('Desktop')) 'GPT SKILL LIST/_runtimes/remotion/node-v24.22.1-win-x64/node.exe' }
if (-not (Test-Path -LiteralPath $parkNode)) { throw 'Node.js is required. Install project dependencies with the existing package-lock.json before starting.' }
Push-Location -LiteralPath $PSScriptRoot
try { & $parkNode (Join-Path $PSScriptRoot 'world-v1-server.mjs') } finally { Pop-Location }

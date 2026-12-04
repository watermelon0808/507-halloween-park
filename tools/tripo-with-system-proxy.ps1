$tripoArguments = $args

# Use Windows' existing connection for the international Tripo CLI, including
# in Codex shells whose PATH omits the user's npm command directory.
$tripoExe = Join-Path $env:APPDATA 'npm/tripo.cmd'
if (-not (Test-Path -LiteralPath $tripoExe -PathType Leaf)) {
    $tripoExe = (Get-Command 'tripo.cmd' -ErrorAction Stop).Source
}

$previousHttpsProxy = [Environment]::GetEnvironmentVariable('HTTPS_PROXY', 'Process')
$previousNodeProxySetting = [Environment]::GetEnvironmentVariable('NODE_USE_ENV_PROXY', 'Process')
$tripoApi = [uri] 'https://openapi.tripo3d.ai/'

try {
    if (-not $previousHttpsProxy) {
        $windowsProxy = [System.Net.WebRequest]::GetSystemWebProxy().GetProxy($tripoApi)
        if ($windowsProxy -and $windowsProxy -ne $tripoApi) {
            $env:HTTPS_PROXY = $windowsProxy.AbsoluteUri
        }
    }
    if ($env:HTTPS_PROXY) {
        $env:NODE_USE_ENV_PROXY = '1'
    }
    & $tripoExe @TripoArguments
    $tripoExitCode = $LASTEXITCODE
} finally {
    [Environment]::SetEnvironmentVariable('HTTPS_PROXY', $previousHttpsProxy, 'Process')
    [Environment]::SetEnvironmentVariable('NODE_USE_ENV_PROXY', $previousNodeProxySetting, 'Process')
}

exit $tripoExitCode

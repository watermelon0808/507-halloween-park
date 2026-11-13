@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "PARK_TUNNEL_EXE=%~dp0.runtime\cloudflared\2026.10.7\cloudflared.exe"
set "PARK_TUNNEL_LOG=%~dp0output\public-tunnel.log"
if not exist "%PARK_TUNNEL_EXE%" (
  echo 未找到已校验的公网通道程序，请联系项目维护者。
  pause
  exit /b 1
)
powershell.exe -NoProfile -Command "$parkActive=Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'cloudflared.exe' -and $_.ExecutablePath -eq $env:PARK_TUNNEL_EXE -and $_.CommandLine.Contains('127.0.0.1:8787') }; if($parkActive){Write-Host '已有本项目公网通道，继续使用当前地址即可。'; $parkLine=Select-String -LiteralPath $env:PARK_TUNNEL_LOG -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -Last 1; if($parkLine){Write-Host ($parkLine.Matches[0].Value+'/?room=CLASS507')}; exit 3}; try{$parkInfo=Invoke-RestMethod 'http://127.0.0.1:8787/api/info' -TimeoutSec 4; if($parkInfo.roomLimit -ne 20){exit 1}}catch{exit 1}"
if errorlevel 3 (
  pause
  exit /b 0
)
if errorlevel 1 (
  echo 请先双击“启动试玩.cmd”，确认本机游戏已运行。
  pause
  exit /b 1
)
echo 正在创建临时公网地址。请保持这个窗口和游戏主机运行。
echo 将窗口里新生成的 https://...trycloudflare.com 地址分享给同学。
echo 每次重新建立通道都会生成新地址；旧地址会失效。
"%PARK_TUNNEL_EXE%" tunnel --no-autoupdate --protocol http2 --edge-ip-version 4 --logfile "%PARK_TUNNEL_LOG%" --url http://127.0.0.1:8787
pause

@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start-World-Local.ps1" %*
if errorlevel 1 (
  echo 本地稳定版未启动，请查看上方原因。不会回退到其他版本。
  pause
  exit /b 1
)
endlocal

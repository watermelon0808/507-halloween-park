@echo off
setlocal
chcp 65001 >nul
set "PARK_TUNNEL_EXE=%~dp0.runtime\cloudflared\2026.10.7\cloudflared.exe"
powershell.exe -NoProfile -Command "$parkTargets=Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'cloudflared.exe' -and $_.ExecutablePath -eq $env:PARK_TUNNEL_EXE -and $_.CommandLine.Contains('127.0.0.1:8787') }; if(-not $parkTargets){Write-Host '本项目没有正在运行的公网通道。'}; foreach($parkProcess in $parkTargets){Stop-Process -Id $parkProcess.ProcessId -ErrorAction Stop; Write-Host '已关闭本项目公网通道，本机和局域网游戏继续运行。'}"
pause

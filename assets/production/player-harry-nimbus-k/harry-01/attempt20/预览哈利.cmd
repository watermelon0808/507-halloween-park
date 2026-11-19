@echo off
setlocal
python "%~dp0preview_server.py"
if errorlevel 1 pause

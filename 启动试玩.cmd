@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "PARK_NODE=C:\Users\ROG\Desktop\GPT SKILL LIST\_runtimes\remotion\node-v24.22.1-win-x64\node.exe"
if not exist "%PARK_NODE%" set "PARK_NODE=C:\Users\ROG\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not exist "%PARK_NODE%" (
  echo 未找到已安装的 Node 运行环境，请联系项目维护者。
  pause
  exit /b 1
)
if not exist "node_modules\three\package.json" (
  echo 缺少项目依赖，请先完成项目安装。
  pause
  exit /b 1
)
echo 正在启动课堂试玩。请保持此窗口打开。
"%PARK_NODE%" server.mjs
if errorlevel 1 pause
endlocal

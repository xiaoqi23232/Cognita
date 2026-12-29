@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Cognita

rem 优先使用独立桌面窗口启动（自带单实例唤醒、后台自动拉起与系统托盘）
if exist "%~dp0Cognita.exe" (
  start "" "%~dp0Cognita.exe"
  exit /b 0
)

rem 若桌面端不存在，则回退到原网页控制台启动逻辑
powershell -NoProfile -Command "$p=8787; try{$c=Get-Content 'config.json' -Raw -Encoding UTF8 | ConvertFrom-Json; if($c.port){$p=[int]$c.port}}catch{}; if(Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue){ Start-Process ('http://127.0.0.1:' + $p + '/'); exit 0 } else { exit 1 }"
if not errorlevel 1 exit /b 0

if exist "data\.stopped" del /q "data\.stopped" >nul 2>&1
if not exist "logs" mkdir "logs"
set RELAY_LOG=%~dp0logs\relay.log
echo.
node server.mjs
echo.
echo   Cognita stopped. Press any key to close this window.
pause >nul

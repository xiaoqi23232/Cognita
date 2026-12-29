@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "STDIR="
for /f "usebackq delims=" %%a in (`powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0find-st.ps1"`) do set "STDIR=%%a"
node "%~dp0test\doctor.mjs" "%STDIR%"
echo.
pause

@echo off
setlocal EnableExtensions
chcp 65001 >nul 2>&1
cd /d "%~dp0"

set "SCRIPT="
for %%F in ("%~dp0Devin-*.ps1") do set "SCRIPT=%%~fF"
if not defined SCRIPT (
  echo [devin-zh] Devin-*.ps1 not found. Please keep the complete patch folder together.
  pause
  exit /b 1
)

set "ARGS=%*"
if "%ARGS%"=="" set "ARGS=-Interactive"

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" %ARGS%
set "EC=%ERRORLEVEL%"
if not "%EC%"=="0" (
  echo.
  echo [devin-zh] Installer failed with exit code %EC%.
  pause
)
exit /b %EC%

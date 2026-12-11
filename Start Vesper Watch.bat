@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node.js, then open this file again.
  pause
  exit /b 1
)

start "Vesper local server" /min node server.mjs

set "URL=http://127.0.0.1:3174"
set "BROWSER1=%ProgramFiles%\LibreWolf\librewolf.exe"
set "BROWSER2=%LOCALAPPDATA%\Programs\LibreWolf\librewolf.exe"
set "BROWSER3=%LOCALAPPDATA%\LibreWolf\librewolf.exe"

for /l %%I in (1,1,20) do (
  powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing '%URL%/api/health' -TimeoutSec 1 | Out-Null; exit 0 } catch { exit 1 }" >nul 2>nul
  if not errorlevel 1 goto ready
  timeout /t 1 /nobreak >nul
)

:ready
if exist "%BROWSER1%" (
  start "" "%BROWSER1%" "%URL%"
) else if exist "%BROWSER2%" (
  start "" "%BROWSER2%" "%URL%"
) else if exist "%BROWSER3%" (
  start "" "%BROWSER3%" "%URL%"
) else (
  start "" "%URL%"
)
endlocal

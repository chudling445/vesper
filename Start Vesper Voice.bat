@echo off
cd /d "%~dp0"

if not exist .env if exist .env.example copy /Y .env.example .env >nul

if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" main.py %*
) else (
  where uv >nul 2>nul
  if errorlevel 1 (
    echo Install Python 3.11+ and uv first. See README-voice.md.
    pause
    exit /b 1
  )
  uv run main.py %*
)
pause

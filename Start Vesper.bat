@echo off
cd /d "%~dp0"
echo.
echo   VESPER - choose a mode
echo.
echo   1  Voice companion  (Python, Fish Audio, the full avatar)
echo   2  Watch stage      (browser chat + Watch With Me)
echo   3  Desktop mate     (small corner window, local chat)
echo.
choice /c 123 /n /m "Choose 1, 2 or 3: "
if errorlevel 3 goto desktop
if errorlevel 2 goto watch
goto voice

:voice
call "Start Vesper Voice.bat" %*
goto :eof

:watch
call "Start Vesper Watch.bat"
goto :eof

:desktop
call npm start
goto :eof

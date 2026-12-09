@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required to open HomeLedger.
  echo Install Node.js, then double-click this file again.
  pause
  exit /b 1
)

start "HomeLedger Server" /min cmd /c "cd /d ""%~dp0"" && node server.js"

powershell -NoProfile -Command "$end=(Get-Date).AddSeconds(20); do { try { $null=Invoke-RestMethod 'http://127.0.0.1:3456/api/health' -TimeoutSec 2; exit 0 } catch { Start-Sleep -Milliseconds 400 } } while ((Get-Date) -lt $end); exit 1"
if errorlevel 1 (
  echo HomeLedger did not start. Please close any old server windows and try again.
  pause
  exit /b 1
)

if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app=http://127.0.0.1:3456
) else if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app=http://127.0.0.1:3456
) else (
  start "" "http://127.0.0.1:3456"
)

echo HomeLedger App is running at http://127.0.0.1:3456. Leave the minimized server window running while you use it.
timeout /t 4 >nul

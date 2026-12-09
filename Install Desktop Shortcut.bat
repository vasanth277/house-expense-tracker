@echo off
setlocal
cd /d "%~dp0"

echo Creating Desktop Shortcut for HomeLedger App...
powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $desk = [Environment]::GetFolderPath('Desktop'); $lnk = $ws.CreateShortcut((Join-Path $desk 'HomeLedger App.lnk')); $lnk.TargetPath = Join-Path '%~dp0' 'Start HomeLedger.bat'; $lnk.WorkingDirectory = '%~dp0'; $lnk.Description = 'Launch HomeLedger Household Finance App'; $lnk.WindowStyle = 7; $lnk.Save()"

if errorlevel 1 (
  echo Could not create the Desktop shortcut.
  pause
  exit /b 1
)

echo Done! You can now double-click "HomeLedger App" on your Desktop anytime.
pause

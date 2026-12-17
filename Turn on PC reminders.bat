@echo off
REM Daily TimeTrack - make Windows ask "Start the clock?" when you sign in or unlock.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\setup-reminders.ps1"
pause

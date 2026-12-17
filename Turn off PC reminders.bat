@echo off
REM Daily TimeTrack - stop the sign-in/unlock reminder.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\remove-reminders.ps1"
pause

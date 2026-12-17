@echo off
REM Daily TimeTrack - starts a small local web server and opens the app.
REM Keep this window open while you use the app in the browser.
REM (After you install the app from the browser, it also opens without this.)
title Daily TimeTrack server
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\serve.ps1"
if errorlevel 1 pause

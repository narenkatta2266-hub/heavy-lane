@echo off
rem Heavy Lane: lets you type "heavy-lane status" from cmd or PowerShell.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0heavy-lane.ps1" %*
exit /b %ERRORLEVEL%

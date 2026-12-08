@echo off
setlocal
pushd "%~dp0" || exit /b 1
title VORNIX - Live operational status
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\watch-status.ps1"
set "VORNIX_EXIT=%ERRORLEVEL%"
popd
if not "%VORNIX_EXIT%"=="0" pause
exit /b %VORNIX_EXIT%

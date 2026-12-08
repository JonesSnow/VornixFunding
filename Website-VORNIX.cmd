@echo off
setlocal
pushd "%~dp0" || exit /b 1
title VORNIX - Website and backend logs
node "%~dp0scripts\start-windows.mjs" website
set "VORNIX_EXIT=%ERRORLEVEL%"
popd
if not "%VORNIX_EXIT%"=="0" pause
exit /b %VORNIX_EXIT%

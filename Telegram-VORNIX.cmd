@echo off
setlocal
pushd "%~dp0" || exit /b 1
title VORNIX - Telegram community referrals
node "%~dp0scripts\start-windows.mjs" telegram
set "VORNIX_EXIT=%ERRORLEVEL%"
popd
if not "%VORNIX_EXIT%"=="0" pause
exit /b %VORNIX_EXIT%

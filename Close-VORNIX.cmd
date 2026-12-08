@echo off
setlocal
pushd "%~dp0" || exit /b 1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop-stack.ps1" %*
set "VORNIX_EXIT=%ERRORLEVEL%"
popd
if not "%VORNIX_EXIT%"=="0" pause
exit /b %VORNIX_EXIT%

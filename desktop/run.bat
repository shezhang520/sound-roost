@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
set "NODE_ENV=production"
if not defined UV_THREADPOOL_SIZE (
  set /a "UV_THREADPOOL_SIZE=NUMBER_OF_PROCESSORS*2" >nul
)
if %UV_THREADPOOL_SIZE% LSS 4 set "UV_THREADPOOL_SIZE=4"
if %UV_THREADPOOL_SIZE% GTR 16 set "UV_THREADPOOL_SIZE=16"
"runtime\node.exe" --disable-warning=ExperimentalWarning "runtime\windows-server.cjs"
set "TONGPIN_EXIT=%ERRORLEVEL%"
popd
if not "%TONGPIN_EXIT%"=="0" pause
exit /b %TONGPIN_EXIT%

@echo off
setlocal
cd /d "%~dp0"
set "RS_NODE="
if exist "%ProgramFiles%\nodejs\node.exe" set "RS_NODE=%ProgramFiles%\nodejs\node.exe"
if not defined RS_NODE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "RS_NODE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if not defined RS_NODE for %%I in (node.exe) do set "RS_NODE=%%~$PATH:I"
if not defined RS_NODE goto :missing
"%RS_NODE%" -e "process.exit(+process.versions.node.split('.')[0] >= 24 ? 0 : 1)"
if errorlevel 1 goto :missing
if /i "%~1"=="--check" (
  "%RS_NODE%" bin\relaysignet.mjs --version
  exit /b
)
"%RS_NODE%" bin\relaysignet.mjs serve --open
if errorlevel 1 pause
exit /b
:missing
echo RelaySignet requires Node.js 24 or newer. See https://nodejs.org/
pause
exit /b 1

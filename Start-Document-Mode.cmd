@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Soulheart Document Mode needs Node.js 22 or newer.
  echo Install Node.js from https://nodejs.org/ then double-click this file again.
  pause
  exit /b 1
)

set "SOULHEART_DOCUMENT_FILE=%~1"
if not defined SOULHEART_DOCUMENT_FILE set "SOULHEART_DOCUMENT_FILE=%USERPROFILE%\Documents\Soulheart\rhythm.json"

rem SOULHEART_NO_OPEN=1 is for automated smoke tests; normal double-click opens the browser.
if defined SOULHEART_NO_OPEN (
  node "%~dp0scripts\document-mode-ui.mjs" "%SOULHEART_DOCUMENT_FILE%"
) else (
  node "%~dp0scripts\document-mode-ui.mjs" "%SOULHEART_DOCUMENT_FILE%" --open
)
if errorlevel 1 (
  echo.
  echo The local Document Mode UI stopped with an error.
  pause
)

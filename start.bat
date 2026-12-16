@echo off
REM SPDX-License-Identifier: AGPL-3.0-only
REM Copyright (C) 2026 CDBE Technologies Private Limited

setlocal
cd /d "%~dp0"
title openCUBE BIM
rem Serves the app on this computer and opens it in the browser. It needs Python 3 (serve.py) and
rem Node.js 22.18 or later (the app is TypeScript: Node strips its types as each file is served).
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY ( where python >nul 2>nul && set "PY=python" )
if not defined PY (
  echo.
  echo   Python 3 is needed to serve the app and was not found.
  echo   Install it from https://www.python.org/downloads/ ^(tick "Add python.exe to PATH"^), then start this again.
  echo.
  pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js 22.18 or later is needed too and was not found: the app is TypeScript, and Node
  echo   strips its types as each file is served. Install it from https://nodejs.org/ ^(the LTS
  echo   release^), then start this again.
  echo.
  pause
  exit /b 1
)
rem (one that is there but too old to strip TypeScript's types, as serve.py asks it to)
node -e "process.exit(typeof require('node:module').stripTypeScriptTypes === 'function' ? 0 : 1)" >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js 22.18 or later is needed: the one here is too old to strip the app's types as each
  echo   file is served. Install a newer one from https://nodejs.org/ ^(the LTS release^), then start
  echo   this again.
  echo.
  pause
  exit /b 1
)
%PY% serve.py 8790
if errorlevel 1 (
  echo.
  echo   The app's server stopped: what it said is above.
  echo.
  pause
  exit /b 1
)

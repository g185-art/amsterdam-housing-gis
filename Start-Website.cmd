@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 or newer is required. Install it from https://nodejs.org/
  pause
  exit /b 1
)
node -e "if(Number(process.versions.node.split('.')[0])<22)process.exit(1)"
if errorlevel 1 (
  echo Please update Node.js to version 22 or newer.
  pause
  exit /b 1
)
echo Starting Amsterdam Housing Intelligence...
echo Keep this window open while using the website. Close it to stop.
node scripts/serve-gis.mjs --open
if errorlevel 1 (
  echo If the port is busy, close the previous website window and try again.
  pause
  exit /b 1
)

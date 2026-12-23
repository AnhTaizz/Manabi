@echo off
setlocal
cd /d "%~dp0app" || goto fail
where node.exe >nul 2>&1 || goto missing
where npm.cmd >nul 2>&1 || goto missing
if exist "node_modules\.bin\vite.cmd" goto ready
call npm.cmd ci --legacy-peer-deps --no-audit --no-fund
if errorlevel 1 goto fail
:ready
echo StudyKit local - http://127.0.0.1:5173
echo Press Ctrl+C to stop.
call npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort --open
if errorlevel 1 goto fail
exit /b 0
:missing
echo Install Node.js 24 with npm and open this file again.
:fail
echo Could not start StudyKit. See README.md and the error above.
pause
exit /b 1

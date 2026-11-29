@echo off
cd /d "%~dp0"
echo Building Silhouette Mirage Launcher (Windows)...
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org, then run this again.
  pause
  exit /b 1
)
call npm install
if errorlevel 1 (
  echo npm install failed. Check your internet connection and try again.
  pause
  exit /b 1
)
echo.
echo Running checks...
call npm test
if errorlevel 1 (
  echo Checks failed. Paste the output above to diagnose it.
  pause
  exit /b 1
)
echo.
call npm run dist:win
if errorlevel 1 (
  echo.
  echo The full build failed. This is usually Windows blocking symbolic links while unpacking
  echo the icon tool. Trying a build WITHOUT the custom exe icon instead...
  call npm run dist-safe
  if errorlevel 1 (
    echo Build failed. Paste the error above to diagnose it.
    pause
    exit /b 1
  )
  echo.
  echo NOTE: built without the custom .exe icon. To embed it, turn on Developer Mode in
  echo Windows Settings ^(or run this script as Administrator^) and run build.bat again.
)
echo.
echo Done. Your files are in the dist folder.
pause

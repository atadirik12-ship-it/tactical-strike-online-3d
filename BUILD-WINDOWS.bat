@echo off
cd /d "%~dp0"
echo Installing dependencies...
call npm install || goto :error
echo Preparing local game libraries...
call npm run prepare:mobile || goto :error
echo Building Windows installers...
call npm run build:win || goto :error
echo Done. See the release folder.
pause
exit /b 0
:error
echo Build failed. Check the messages above.
pause
exit /b 1

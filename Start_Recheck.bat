@echo off
title Document Recheck - Local Static Server
cd /d "%~dp0"
echo Starting Document Recheck (Pure Browser Mode)...
start "" cmd /c "timeout /t 1 /nobreak >nul && start http://127.0.0.1:5050"
python -m http.server 5050 --directory public
pause

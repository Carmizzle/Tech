@echo off
title Lumen
cd /d "%~dp0"
if not exist .env (
  copy .env.example .env >nul
  echo Created .env - open it in Notepad, paste your API keys, then run start.bat again.
  notepad .env
  pause
  exit /b
)
start "" http://localhost:4321
node server.js
pause

@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Follow the Windows setup in README.md first.
  pause
  exit /b 1
)
".venv\Scripts\python.exe" local.py
if errorlevel 1 pause

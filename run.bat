@echo off
setlocal
title Bhoomi Server
cd /d "%~dp0bhoomi-backend"

where python >nul 2>nul
if errorlevel 1 (
  echo Python was not found. Install Python 3.12 or newer and try again.
  pause
  exit /b 1
)

if not exist ".env" (
  if exist ".env.example" (
    copy /Y ".env.example" ".env" >nul
    echo Created bhoomi-backend\.env from .env.example.
    echo Add your keys in bhoomi-backend\.env before using email alerts.
  )
)

python -c "import flask, pymongo, flask_jwt_extended, argon2" >nul 2>nul
if errorlevel 1 (
  echo Installing backend packages...
  python -m pip install -r requirements.txt
  if errorlevel 1 (
    echo Could not install the backend packages. Run: python -m pip install -r requirements.txt
    pause
    exit /b 1
  )
)

echo Starting Bhoomi at http://127.0.0.1:8787 ...
echo Press Ctrl+C to stop.
python server.py
if errorlevel 1 (
  echo.
  echo Bhoomi stopped with an error. Check the message above.
  pause
)
endlocal

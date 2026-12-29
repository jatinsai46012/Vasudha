@echo off
cls
title VASUDHA - Agricultural Web Application
cd /d "%~dp0"

:: ==========================================
:: VASUDHA BANNER
:: ==========================================
echo.
echo   ===============================================================
echo      V A S U D H A
echo      Agricultural Weather and Field Companion
echo   ===============================================================
echo.

:: ==========================================
:: CHECK PROJECT STRUCTURE
:: ==========================================
echo [1/4] Checking the project files...
if not exist "bhoomi-backend\server.py" goto files_missing
if not exist "frontend\bhoomi.html" goto files_missing
if not exist "frontend\assets\js\app\boot.js" goto files_missing
if not exist "frontend\sections\app\home.html" goto files_missing
echo [OK] All folders are here
echo.

:: ==========================================
:: CHECK PYTHON
:: ==========================================
echo [2/4] Checking Python...
set "PY="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 12) else 1)" >nul 2>nul
if not errorlevel 1 set "PY=python"
if defined PY goto python_ok
py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 12) else 1)" >nul 2>nul
if not errorlevel 1 set "PY=py -3"
if defined PY goto python_ok
echo ERROR: Python 3.12 or newer was not found.
echo        Install it from https://www.python.org/downloads/ and tick
echo        "Add python.exe to PATH" on the first screen. Then run this file again.
goto stopped

:python_ok
for /f "delims=" %%v in ('%PY% --version 2^>^&1') do echo [OK] %%v
echo.

:: ==========================================
:: INSTALL PACKAGES IF NEEDED
:: ==========================================
echo [3/4] Checking Python packages...
cd bhoomi-backend
%PY% -c "import flask, flask_cors, flask_jwt_extended, flask_limiter, pymongo, pydantic, dotenv, argon2, requests, email_validator, phonenumbers" >nul 2>nul
if not errorlevel 1 goto packages_ok
echo Installing the packages. This happens once and needs internet...
%PY% -m pip install -r requirements.txt
if errorlevel 1 goto packages_failed

:packages_ok
echo [OK] Packages are ready
if not exist ".env" copy /Y ".env.example" ".env" >nul
echo.

:: ==========================================
:: START
:: ==========================================
echo [4/4] Starting VASUDHA
echo.
echo   Your browser will open http://127.0.0.1:8787 by itself.
echo   Keep this window open while you use VASUDHA. Press Ctrl+C to stop.
echo.
echo   Data is saved in the folder bhoomi-backend\data, or in MongoDB
echo   (Atlas) when MONGODB_URI is set in bhoomi-backend\.env
echo.
set "VASUDHA_OPEN_BROWSER=1"
%PY% server.py
if errorlevel 1 goto stopped
exit /b 0

:files_missing
echo ERROR: Some project files are missing.
echo        Unzip the whole folder first, then run this file from inside it.
goto stopped

:packages_failed
echo ERROR: The packages could not be installed. Check your internet connection
echo        and run this file again.

:stopped
echo.
echo VASUDHA did not start in this window. Read the message above.
pause
exit /b 1

@echo off
:: Starts VASUDHA so that phones, tablets and other laptops on the same Wi-Fi can open it.
:: The address for the phone is shown in the window. Use run.bat to keep it on this computer only.
cd /d "%~dp0"
set "HOST=0.0.0.0"
call run.bat

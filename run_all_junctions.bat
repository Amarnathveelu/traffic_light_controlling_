@echo off
echo 🚦 Starting Smart Traffic AI for all Junctions...

:: Start Junction 1 (Default)
start "J1 - Junction 1" cmd /k "python ai/main.py --junction 1"

:: Start Junction 2
start "J2 - Junction 2" cmd /k "python ai/main.py --junction 2"

:: Start Junction 3
start "J3 - Junction 3" cmd /k "python ai/main.py --junction 3"

:: Start Junction 4
start "J4 - Junction 4" cmd /k "python ai/main.py --junction 4"

echo ✅ All 4 Junctions started in separate windows.
pause

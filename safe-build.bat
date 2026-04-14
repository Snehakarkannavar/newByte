@echo off
setlocal enabledelayedexpansion

echo 🚀 Safe Build Script - Handles EPERM errors
echo.

REM Step 1: Stop any running processes
echo 1️⃣ Stopping running executables...
taskkill /f /im iot-simulator.exe >nul 2>&1
if !errorlevel! == 0 (
    echo ✅ Stopped existing process
    timeout /t 2 /nobreak >nul
) else (
    echo ℹ️ No running process found
)

REM Step 2: Clean up existing files
echo 2️⃣ Cleaning up existing files...
if exist "release\iot-simulator.exe" (
    attrib -r "release\iot-simulator.exe" >nul 2>&1
    del /f /q "release\iot-simulator.exe" >nul 2>&1
    if !errorlevel! == 0 (
        echo ✅ Removed existing executable
    ) else (
        echo ❌ Could not remove existing file - may still be locked
        echo 🔄 Trying alternative approach...
        ren "release\iot-simulator.exe" "iot-simulator-old.exe" >nul 2>&1
    )
)

REM Step 3: Ensure directory exists and has permissions
echo 3️⃣ Setting up build environment...
if not exist "release" mkdir "release"
icacls "release" /grant %username%:F /t >nul 2>&1

REM Step 4: Build with error handling
echo 4️⃣ Building executable...
echo Running: npm run build:bun
npm run build:bun

if !errorlevel! == 0 (
    echo ✅ Build completed successfully!
    if exist "release\iot-simulator.exe" (
        echo 📦 Executable created: release\iot-simulator.exe
        dir "release\iot-simulator.exe"
    )
) else (
    echo ❌ Build failed with exit code: !errorlevel!
    echo.
    echo 🔍 Troubleshooting steps:
    echo   1. Check if antivirus is blocking the build
    echo   2. Run as administrator
    echo   3. Add release folder to antivirus exclusions
    echo   4. Restart computer if file handles are stuck
)

echo.
pause

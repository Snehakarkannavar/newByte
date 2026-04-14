@echo off
echo 🔧 Fixing build permission issues...
echo.

echo 1️⃣ Stopping any running executables...
taskkill /f /im iot-simulator.exe 2>nul
if %errorlevel% == 0 (
    echo ✅ Stopped iot-simulator.exe
) else (
    echo ℹ️ No running iot-simulator.exe found
)

echo.
echo 2️⃣ Checking for locked files in release directory...
if exist "release\iot-simulator.exe" (
    echo 📁 Found existing executable: release\iot-simulator.exe
    attrib -r "release\iot-simulator.exe" 2>nul
    echo ✅ Removed read-only attribute
) else (
    echo ℹ️ No existing executable found
)

echo.
echo 3️⃣ Ensuring release directory permissions...
if not exist "release" mkdir "release"
icacls "release" /grant %username%:F /t >nul 2>&1
echo ✅ Set full permissions on release directory

echo.
echo 🎯 Common EPERM fixes applied:
echo   • Killed running executable
echo   • Removed read-only attributes  
echo   • Set directory permissions
echo   • Ready for rebuild

echo.
echo 🚀 Now you can safely run your build command:
echo   npm run build:bun
echo   or
echo   npm run build:embedded

echo.
pause

@echo off
echo 🚀 Starting Node.js server with React frontend...
echo.

REM Start the server in the background
start "IoT Simulator Server" cmd /k "cd /d \"%~dp0\" && node server.js"

REM Wait a moment for server to start
timeout /t 3 /nobreak >nul

echo ⏳ Waiting for server to start...
timeout /t 2 /nobreak >nul

REM Run the tests
echo 🧪 Running frontend serving tests...
node test-frontend-serving.js

echo.
echo 🌐 Your React app should be available at: http://localhost:3006
echo 📊 API info available at: http://localhost:3006/api/info
echo.
echo Press any key to continue...
pause >nul

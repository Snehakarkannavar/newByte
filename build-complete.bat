@echo off
REM ***********************************************************************
REM Conexao CONFIDENTIAL
REM __________________
REM
REM Copyright (C) 2025 Conexao Technology Solutions Pvt Ltd.
REM All Rights Reserved.
REM
REM NOTICE: All information contained herein is, and remains
REM the property of Conexao Technology Solutions Pvt Ltd and its suppliers,
REM if any.
REM Dissemination of this information or reproduction of this material
REM is strictly forbidden unless prior written permission is obtained
REM from Conexao Technology Solutions Pvt Ltd.
REM This file is subject to the terms and conditions defined in
REM file 'SLA.txt', which is part of this source code package.
REM
REM Name: build-complete.bat
REM Purpose: Build complete IoT Simulator app (React + Backend) into single executable
REM Author: Pratham Malji.
REM Revision History:
REM Pratham M         - 2025-09-13 -  File Created - Complete app build script
REM ***********************************************************************

echo 🚀 Building Complete IoT Simulator App...
echo.

REM Step 1: Build React frontend
echo 📦 Step 1/3: Building React frontend...
npm install
if %errorlevel% neq 0 (
    echo ❌ Frontend dependencies installation failed
    pause
    exit /b 1
)

npm run build
if %errorlevel% neq 0 (
    echo ❌ React build failed
    pause
    exit /b 1
)
echo ✅ React build completed

REM Step 2: Copy to backend
echo 🔄 Step 2/3: Copying React build to backend...
if exist "build" (
    xcopy "build\*" "..\..\svc code\backend\public\" /E /Y /I
    echo ✅ React build copied to backend
) else (
    echo ❌ React build directory not found
    pause
    exit /b 1
)

REM Step 3: Build backend executable with embedded UI
echo 🔨 Step 3/3: Building self-contained executable...
cd "..\..\svc code\backend"
npm run build:embedded
if %errorlevel% neq 0 (
    echo ❌ Backend executable build failed
    pause
    exit /b 1
)

echo.
echo 🎉 BUILD COMPLETE!
echo.
echo 📁 Output: release\iot-simulator-embedded.exe
echo 💾 Size: ~60-80MB (self-contained)
echo 🌐 Includes: React UI + Backend API + Database
echo.
echo 🚀 To run: 
echo    cd release
echo    iot-simulator-embedded.exe
echo.
echo 📱 Access UI: http://localhost:3006
echo.
pause

#!/usr/bin/env node
/** ***********************************************************************
 * Conexao CONFIDENTIAL
 * __________________
 *
 * Copyright (C) 2025 Conexao Technology Solutions Pvt Ltd.
 * All Rights Reserved.
 *
 * NOTICE: All information contained herein is, and remains
 * the property of Conexao Technology Solutions Pvt Ltd and its suppliers,
 * if any.
 * Dissemination of this information or reproduction of this material
 * is strictly forbidden unless prior written permission is obtained
 * from Conexao Technology Solutions Pvt Ltd.
 * This file is subject to the terms and conditions defined in
 * file 'SLA.txt', which is part of this source code package.
 *
 * Name: prepare-build.js
 * Purpose: Prepare build environment by copying necessary files and creating directories
 * Author: Pratham Malji.
 * Revision History:
 * Pratham M         - 2025-09-13 -  File Created
 */

import fs from 'fs';
import path from 'path';

// Determine the service root even if this script is invoked from the release directory
const cwd = process.cwd();
let projectRoot = cwd;
const looksLikeSvcRoot = (dir) => fs.existsSync(path.join(dir, 'package.json')) && fs.existsSync(path.join(dir, 'server.js'));
if (!looksLikeSvcRoot(projectRoot)) {
  const parent = path.resolve(projectRoot, '..');
  if (looksLikeSvcRoot(parent)) {
    projectRoot = parent;
  }
}
console.log(`🧭 prepare-build projectRoot: ${projectRoot}`);

console.log('🔧 Preparing build environment...');

// Create release directory if it doesn't exist
const releaseDir = path.join(projectRoot, 'release');
if (!fs.existsSync(releaseDir)) {
  fs.mkdirSync(releaseDir, { recursive: true });
  console.log('✅ Created release directory');
}

// Copy .env file to release directory if it exists
const envPath = path.join(projectRoot, '.env');
const envExamplePath = path.join(projectRoot, '.env.example');
const releaseEnvPath = path.join(releaseDir, '.env');

if (fs.existsSync(envPath)) {
  fs.copyFileSync(envPath, releaseEnvPath);
  console.log('✅ Copied .env file to release directory');
} else if (fs.existsSync(envExamplePath)) {
  fs.copyFileSync(envExamplePath, releaseEnvPath);
  console.log('✅ Copied .env.example as .env to release directory');
} else {
  // Create a default .env file
  const defaultEnvContent = `# IoT Simulator Service Configuration
# Server Configuration
PORT=3006
HOST=localhost
PROTOCOL=http
NODE_ENV=production
OPEN=false

# Database (optional)
DB_URI=

# Authentication (optional)
JWT_SECRET=

# MQTT Configuration (optional)
MQTT_BROKER_URL=mqtt://localhost:1883
MQTT_USERNAME=
MQTT_PASSWORD=
MQTT_CLIENT_ID=iot-simulator

# OPC-UA Configuration (optional)
OPCUA_PORT=4840
OPCUA_RESOURCE_PATH=/UA/IOTSim
OPCUA_ALLOW_ANONYMOUS=true
OPCUA_SECURITY_POLICIES=Basic256Sha256
OPCUA_SECURITY_MODES=SignAndEncrypt

# SSL Configuration (only if PROTOCOL=https)
SSL_KEY_PATH=
SSL_CERT_PATH=

# Logging
LOG_LEVEL=info
LOG_FILE_PATH=./logs/app.log
LOG_MAX_FILE_SIZE=10485760
LOG_BACKUP_COUNT=5

# Scheduler
SCHEDULER_MAX_DELAY_MS=5000

# Protocol Control
DISABLE_PROTOCOLS=false
`;

  fs.writeFileSync(releaseEnvPath, defaultEnvContent);
  console.log('✅ Created default .env file in release directory');
}

// Verify public directory exists (React build should be there)
const publicDir = path.join(projectRoot, 'public');
if (!fs.existsSync(publicDir)) {
  console.warn('⚠️  Warning: public directory not found. Make sure to build your React app first.');
} else {
  const indexPath = path.join(publicDir, 'index.html');
  if (!fs.existsSync(indexPath)) {
    console.warn('⚠️  Warning: index.html not found in public directory. Make sure React build is complete.');
  } else {
    console.log('✅ React build found in public directory');
  }
}

// Create junction link to main project data directory
const releaseDataDir = path.join(releaseDir, 'data');
const mainDataDir = path.join(projectRoot, 'data');

// Remove existing data directory/link if it exists
if (fs.existsSync(releaseDataDir)) {
  fs.rmSync(releaseDataDir, { recursive: true, force: true });
}

// Create junction link (works without admin privileges on Windows)
try {
  const { execSync } = await import('child_process');
  execSync(`powershell -Command "New-Item -ItemType Junction -Path '${releaseDataDir.replace(/'/g, "''")}' -Target '${mainDataDir.replace(/'/g, "''")}'"`, { stdio: 'inherit' });
  console.log('✅ Created junction link to main project data directory');
} catch (error) {
  console.warn('⚠️  Could not create junction link, data directory will be empty');
}

// Create a startup instruction file
const startupInstructions = `# IoT Simulator Service

## Quick Start

1. Place this executable in your desired directory
2. Ensure the .env file is in the same directory as the executable
3. Run the executable: ./iot-simulator.exe (on Windows) or ./iot-simulator (on Linux/Mac)
4. Open your browser to http://localhost:3006 (or the port specified in .env)

## Configuration

Edit the .env file to configure:
- Server port and host
- MQTT broker settings
- OPC-UA settings
- Database connection (optional)
- SSL certificates (for HTTPS)

## Data Directory

The 'data' directory will be automatically created when you first interact with the UI.
This directory contains:
- Sensor configurations
- Folder structures
- User preferences
- Project images

## Logs

Application logs will be created in the 'logs' directory (configurable via .env).

## Support

For issues or questions, contact Conexao Technology Solutions Pvt Ltd.
`;

fs.writeFileSync(path.join(releaseDir, 'README.txt'), startupInstructions);
console.log('✅ Created startup instructions');

console.log('🎉 Build preparation complete!');

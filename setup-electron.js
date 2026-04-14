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
 * Name: setup-electron.js
 * Purpose: Setup Electron for creating desktop React app executable
 * Author: Pratham Malji.
 * Revision History:
 * Pratham M         - 2025-09-13 -  File Created - Electron setup for React app
 */

import fs from 'fs/promises';
import path from 'path';

console.log('🖥️  Setting up Electron for React desktop app...');

const electronMainJs = `
const { app, BrowserWindow } = require('electron');
const path = require('path');
const isDev = process.env.NODE_ENV === 'development';

function createWindow() {
  // Create the browser window
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      enableRemoteModule: false,
      webSecurity: true
    },
    icon: path.join(__dirname, 'build/favicon.ico'),
    title: 'IoT Simulator Dashboard'
  });

  // Load the React app
  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, 'build/index.html'));
  }
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
`;

const packageJsonUpdates = {
  "main": "electron.js",
  "homepage": "./",
  "devDependencies": {
    "electron": "^28.0.0",
    "electron-builder": "^24.9.1",
    "concurrently": "^8.2.2",
    "wait-on": "^7.2.0"
  },
  "scripts": {
    "electron": "electron .",
    "electron-dev": "concurrently \\"npm start\\" \\"wait-on http://localhost:3000 && electron .\\"",
    "build-electron": "npm run build && electron-builder",
    "build-electron-all": "npm run build && electron-builder --win --mac --linux"
  },
  "build": {
    "appId": "com.conexao.iot-simulator",
    "productName": "IoT Simulator Dashboard",
    "directories": {
      "output": "dist-electron"
    },
    "files": [
      "build/**/*",
      "electron.js",
      "node_modules/**/*"
    ],
    "win": {
      "target": "nsis",
      "icon": "build/favicon.ico"
    },
    "mac": {
      "target": "dmg",
      "icon": "build/favicon.ico" 
    },
    "linux": {
      "target": "AppImage",
      "icon": "build/favicon.ico"
    }
  }
};

async function setupElectron() {
  try {
    // Write electron.js
    await fs.writeFile('electron.js', electronMainJs);
    console.log('✅ Created electron.js');

    // Read and update package.json
    const packageJson = JSON.parse(await fs.readFile('package.json', 'utf8'));
    
    // Add Electron configuration
    packageJson.main = packageJsonUpdates.main;
    packageJson.homepage = packageJsonUpdates.homepage;
    
    // Add devDependencies
    packageJson.devDependencies = {
      ...packageJson.devDependencies,
      ...packageJsonUpdates.devDependencies
    };
    
    // Add scripts
    packageJson.scripts = {
      ...packageJson.scripts,
      ...packageJsonUpdates.scripts
    };
    
    // Add build config
    packageJson.build = packageJsonUpdates.build;
    
    await fs.writeFile('package.json', JSON.stringify(packageJson, null, 2));
    console.log('✅ Updated package.json with Electron configuration');
    
    console.log('\\n🎉 Electron setup complete!');
    console.log('\\n📋 Next steps:');
    console.log('1. npm install');
    console.log('2. npm run build');
    console.log('3. npm run build-electron');
    console.log('\\n📱 Result: Creates installable desktop app in dist-electron/');
    
  } catch (error) {
    console.error('❌ Setup failed:', error);
  }
}

setupElectron();

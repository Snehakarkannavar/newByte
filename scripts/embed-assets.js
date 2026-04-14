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
 * Name: embed-assets.js
 * Purpose: Create server build with embedded static assets for self-contained executable
 * Author: Pratham Malji.
 * Revision History:
 * Pratham M         - 2025-09-13 -  File Created - Embedded assets solution
 */

import fs from 'fs/promises';
import path from 'path';

const projectRoot = process.cwd();
const publicDir = path.join(projectRoot, 'public');
const outputDir = path.join(projectRoot, 'release', 'embedded-build');

console.log('🚀 Creating embedded server with static assets...');

async function generateEmbeddedServer() {
  try {
    await fs.mkdir(outputDir, { recursive: true });

    // Copy src directory to embedded-build
    await copyDirectory(path.join(projectRoot, 'src'), path.join(outputDir, 'src'));
    console.log('✅ Copied src directory to embedded build');

    // Read the original server.js
    const serverContent = await fs.readFile(path.join(projectRoot, 'server.js'), 'utf8');

    // Generate embedded assets map
    const assetsMap = await generateAssetsMap(publicDir);

    // Create embedded server with assets
    const embeddedServerContent = `
/** ***********************************************************************
 * Conexao CONFIDENTIAL - Embedded Assets Build
 * This file contains embedded static assets for self-contained executable
 */

// Embedded static assets
const EMBEDDED_ASSETS = ${JSON.stringify(assetsMap, null, 2)};

// Function to serve embedded assets
function serveEmbeddedAsset(assetPath) {
  const normalizedPath = assetPath.startsWith('/') ? assetPath.slice(1) : assetPath;
  const asset = EMBEDDED_ASSETS[normalizedPath] || EMBEDDED_ASSETS[normalizedPath + '/index.html'];
  
  if (asset) {
    return {
      content: Buffer.from(asset.content, 'base64'),
      mimeType: asset.mimeType,
      exists: true
    };
  }
  
  return { exists: false };
}

// Override console.log to add embedded assets info
const originalLog = console.log;
console.log = (...args) => {
  if (args[0]?.includes?.('Static frontend served from:')) {
    originalLog('📦 Static frontend served from: EMBEDDED ASSETS');
    originalLog(\`📁 Embedded assets count: \${Object.keys(EMBEDDED_ASSETS).length}\`);
    return;
  }
  originalLog(...args);
};

// Global flag to indicate embedded build
global.EMBEDDED_ASSETS_BUILD = true;
global.serveEmbeddedAsset = serveEmbeddedAsset;

${serverContent}
`;

    // Write the embedded server
    const embeddedServerPath = path.join(outputDir, 'server-embedded.js');
    await fs.writeFile(embeddedServerPath, embeddedServerContent);

    console.log(`✅ Embedded server created: ${embeddedServerPath}`);
    console.log(`📁 Embedded ${Object.keys(assetsMap).length} static assets`);
    
    return embeddedServerPath;

  } catch (error) {
    console.error('❌ Failed to create embedded server:', error);
    process.exit(1);
  }
}

async function generateAssetsMap(dir, basePath = '', assetsMap = {}) {
  const entries = await fs.readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relativePath = path.join(basePath, entry.name).replace(/\\/g, '/');

    if (entry.isDirectory()) {
      await generateAssetsMap(fullPath, relativePath, assetsMap);
    } else {
      const content = await fs.readFile(fullPath);
      const mimeType = getMimeType(entry.name);
      
      assetsMap[relativePath] = {
        content: content.toString('base64'),
        mimeType,
        size: content.length
      };
    }
  }

  return assetsMap;
}

function getMimeType(filename) {
  const ext = path.extname(filename).toLowerCase();
  const mimeTypes = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'application/javascript',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.mp3': 'audio/mpeg',
    '.mp4': 'video/mp4',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain'
  };
  
  return mimeTypes[ext] || 'application/octet-stream';
}

async function copyDirectory(src, dest) {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    
    if (entry.isDirectory()) {
      await copyDirectory(srcPath, destPath);
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

await generateEmbeddedServer();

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
 * Name: cleanup-unused-files.js
 * Purpose: Remove unused files and clean up codebase
 * Author: Pratham Malji.
 * Revision History:
 * Pratham M         - 2025-09-13 -  File Created - Codebase cleanup
 */

import fs from 'fs/promises';
import path from 'path';

const projectRoot = process.cwd();

// Files to delete - Legacy PKG and build files
const filesToDelete = [
  'server-pkg.cjs',
  'server-direct.cjs', 
  'start-basic.cjs',
  'start-minimal.cjs',
  'start-pkg.cjs',
  'start.cjs',
  'minimal-server.js',
  'basic-test.js',
  'scripts/bundle.cjs',
  'scripts/fast-build.js',
  'scripts/create-portable.js',
  'BUILD-OPTIMIZATION.md',
  'run-dev.bat' // If not used
];

// Directories to delete
const dirsToDelete = [
  'coverage',
  'src/services/__tests__',
  'release/bundled',
  'release/ncc-build',
  'release/embedded-build' // Clean after build
];

console.log('🧹 Starting codebase cleanup...');

async function cleanupFiles() {
  let deletedCount = 0;
  
  // Delete files
  for (const filePath of filesToDelete) {
    const fullPath = path.join(projectRoot, filePath);
    try {
      await fs.access(fullPath);
      await fs.unlink(fullPath);
      console.log(`✅ Deleted: ${filePath}`);
      deletedCount++;
    } catch (error) {
      console.log(`⚠️  Not found: ${filePath} (already deleted)`);
    }
  }
  
  // Delete directories
  for (const dirPath of dirsToDelete) {
    const fullPath = path.join(projectRoot, dirPath);
    try {
      await fs.access(fullPath);
      await fs.rm(fullPath, { recursive: true, force: true });
      console.log(`✅ Deleted directory: ${dirPath}`);
      deletedCount++;
    } catch (error) {
      console.log(`⚠️  Not found: ${dirPath} (already deleted)`);
    }
  }
  
  console.log(`\n🎉 Cleanup complete! Deleted ${deletedCount} items`);
  console.log(`\n📝 Next steps:`);
  console.log(`1. Remove unused dependencies from package.json:`);
  console.log(`   - @vercel/ncc from devDependencies`);
  console.log(`   - pkg from optionalDependencies`);
  console.log(`   - Remove entire "pkg" configuration block`);
  console.log(`2. Run: npm install`);
  console.log(`3. Test build: npm run build:embedded`);
}

cleanupFiles().catch(console.error);

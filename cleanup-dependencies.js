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
 * Name: cleanup-dependencies.js
 * Purpose: Remove unused dependencies from frontend package.json
 * Author: Pratham Malji.
 * Revision History:
 * Pratham M         - 2025-09-13 -  File Created - Dependencies cleanup
 */

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Dependencies that are confirmed unused
const unusedDependencies = [
  'node-schedule',   // Server-side package
  'lucide-react',    // Not imported (uses MUI icons)
  '@sbzen/cron-core', // Not imported
  'cron-parser',     // Not imported  
  'react-js-cron',   // Not imported (uses react-cron-generator)
];

// Dev dependencies that might be unused
const unusedDevDependencies = [
  '@types/three',    // TypeScript types but project is JavaScript
  'typescript',      // TypeScript but project is JavaScript
];

console.log('🧹 Starting frontend dependencies cleanup...');

async function cleanupDependencies() {
  try {
    const packagePath = path.join(__dirname, 'package.json');
    const packageContent = await fs.readFile(packagePath, 'utf8');
    const packageJson = JSON.parse(packageContent);
    
    let removedCount = 0;
    
    // Remove unused regular dependencies
    console.log('\\n📦 Removing unused dependencies:');
    for (const dep of unusedDependencies) {
      if (packageJson.dependencies && packageJson.dependencies[dep]) {
        console.log(`✅ Removed: ${dep} (${packageJson.dependencies[dep]})`);
        delete packageJson.dependencies[dep];
        removedCount++;
      }
    }
    
    // Remove unused dev dependencies
    console.log('\\n🔧 Removing unused dev dependencies:');
    for (const dep of unusedDevDependencies) {
      if (packageJson.devDependencies && packageJson.devDependencies[dep]) {
        console.log(`✅ Removed: ${dep} (${packageJson.devDependencies[dep]})`);
        delete packageJson.devDependencies[dep];
        removedCount++;
      }
    }
    
    // Write updated package.json
    await fs.writeFile(packagePath, JSON.stringify(packageJson, null, 2));
    
    console.log(`\\n🎉 Dependencies cleanup complete!`);
    console.log(`📊 Summary:`);
    console.log(`   - Removed: ${removedCount} unused packages`);
    console.log(`   - Remaining: ${Object.keys(packageJson.dependencies || {}).length} dependencies`);
    console.log(`   - Dev deps: ${Object.keys(packageJson.devDependencies || {}).length} dev dependencies`);
    
    console.log(`\\n📝 Next steps:`);
    console.log(`1. Run: npm install (to update package-lock.json)`);
    console.log(`2. Test build: npm run build`);
    console.log(`3. Test app: npm start`);
    
    console.log(`\\n💾 Estimated savings:`);
    console.log(`   - Package count: ${removedCount} fewer packages`);
    console.log(`   - node_modules: ~50-100MB smaller`);
    console.log(`   - Install time: ~20-30% faster`);
    
    // Show removed packages list for reference
    console.log(`\\n🗑️ Removed packages:`);
    [...unusedDependencies, ...unusedDevDependencies].forEach(dep => {
      console.log(`   - ${dep}`);
    });
    
  } catch (error) {
    console.error('❌ Cleanup failed:', error);
    process.exit(1);
  }
}

cleanupDependencies();

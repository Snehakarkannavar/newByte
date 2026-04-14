#!/usr/bin/env node
/** ***********************************************************************
 * Conexao CONFIDENTIAL
 * __________________
 *
 * Copyright (C) 2025 Conexao Technology Solutions Pvt Ltd.
 * All Rights Reserved.
 *
 * Name: test-frontend-serving.js
 * Purpose: Test script to verify React frontend is served correctly from Node.js backend
 * Author: Pratham Malji.
 * Revision History:
 * Pratham M         - 2025-09-14 -  File Created - Frontend serving test
 */

import http from 'http';
import fs from 'fs';
import path from 'path';

const BASE_URL = 'http://localhost:3006';

console.log('🧪 Testing React frontend serving from Node.js backend...\n');

const tests = [
  {
    name: '1. Root path should serve React app',
    url: '/',
    expectedType: 'text/html',
    shouldContain: ['<div id="root">', 'IoT Simulator']
  },
  {
    name: '2. Static CSS should load correctly',  
    url: '/static/css/main.c87306f7.css',
    expectedType: 'text/css',
    shouldContain: []
  },
  {
    name: '3. Static JS should load correctly',
    url: '/static/js/main.90165354.js', 
    expectedType: 'application/javascript',
    shouldContain: []
  },
  {
    name: '4. API endpoint should return JSON',
    url: '/api/info',
    expectedType: 'application/json',
    shouldContain: ['IoT Simulator Service API']
  },
  {
    name: '5. React Router path should serve React app',
    url: '/dashboard',
    expectedType: 'text/html', 
    shouldContain: ['<div id="root">']
  },
  {
    name: '6. Non-existent API should return 404 JSON',
    url: '/api/nonexistent',
    expectedType: 'application/json',
    shouldContain: ['API route not found']
  }
];

async function runTest(test) {
  return new Promise((resolve) => {
    const req = http.request(`${BASE_URL}${test.url}`, (res) => {
      let data = '';
      
      res.on('data', chunk => {
        data += chunk;
      });
      
      res.on('end', () => {
        const contentType = res.headers['content-type'] || '';
        const result = {
          ...test,
          status: res.statusCode,
          contentType,
          success: true,
          errors: []
        };
        
        // Check content type
        if (!contentType.includes(test.expectedType.split('/')[0])) {
          result.success = false;
          result.errors.push(`Expected content-type containing "${test.expectedType}", got "${contentType}"`);
        }
        
        // Check content
        for (const expected of test.shouldContain) {
          if (!data.includes(expected)) {
            result.success = false;
            result.errors.push(`Content should contain: "${expected}"`);
          }
        }
        
        resolve(result);
      });
    });
    
    req.on('error', (err) => {
      resolve({
        ...test,
        success: false,
        errors: [`Connection error: ${err.message}`]
      });
    });
    
    req.setTimeout(5000, () => {
      req.destroy();
      resolve({
        ...test,
        success: false,
        errors: ['Request timeout']
      });
    });
    
    req.end();
  });
}

async function runAllTests() {
  console.log('🚀 Starting tests...\n');
  
  const results = [];
  
  for (const test of tests) {
    console.log(`⏳ ${test.name}...`);
    const result = await runTest(test);
    results.push(result);
    
    if (result.success) {
      console.log(`✅ ${test.name} - PASSED`);
    } else {
      console.log(`❌ ${test.name} - FAILED`);
      result.errors.forEach(error => console.log(`   🔸 ${error}`));
    }
    console.log('');
  }
  
  // Summary
  const passed = results.filter(r => r.success).length;
  const failed = results.length - passed;
  
  console.log('📊 TEST SUMMARY:');
  console.log(`✅ Passed: ${passed}/${results.length}`);
  console.log(`❌ Failed: ${failed}/${results.length}`);
  
  if (failed === 0) {
    console.log('\\n🎉 All tests passed! Your React frontend is served correctly.');
    console.log('\\n🌐 You can access your app at: http://localhost:3006');
  } else {
    console.log('\\n🔧 Some tests failed. Check the configuration above.');
  }
  
  return failed === 0;
}

// Run tests if server is running
runAllTests().catch(console.error);

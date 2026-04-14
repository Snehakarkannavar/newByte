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
 * Name: embedded-static-middleware.js
 * Purpose: Express middleware to serve embedded static assets from executable
 * Author: Pratham Malji.
 * Revision History:
 * Pratham M         - 2025-09-13 -  File Created - Embedded static assets middleware
 */

/**
 * Express middleware to serve embedded static assets
 * This replaces filesystem-based static serving for executable builds
 */
export function createEmbeddedStaticMiddleware() {
  return (req, res, next) => {
    // Only handle if we have embedded assets
    if (!global.serveEmbeddedAsset || !global.EMBEDDED_ASSETS_BUILD) {
      return next();
    }

    // Get the requested path (remove query params)
    let requestPath = req.path;
    
    // Handle root path - serve index.html
    if (requestPath === '/') {
      requestPath = '/index.html';
    }
    
    // Remove leading slash for asset lookup
    const assetPath = requestPath.startsWith('/') ? requestPath.slice(1) : requestPath;
    
    // Try to serve the embedded asset
    const asset = global.serveEmbeddedAsset(assetPath);
    
    if (asset.exists) {
      // Set appropriate headers
      res.setHeader('Content-Type', asset.mimeType);
      res.setHeader('Content-Length', asset.content.length);
      
      // Cache static assets (except HTML)
      if (!asset.mimeType.includes('html')) {
        res.setHeader('Cache-Control', 'public, max-age=86400'); // 1 day
        res.setHeader('ETag', `"${Buffer.from(assetPath).toString('base64')}"`);
      } else {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      }
      
      // Send the asset content
      res.send(asset.content);
      return;
    }
    
    // Asset not found in embedded assets, continue to next middleware
    next();
  };
}

/**
 * SPA fallback middleware for embedded builds
 * Serves index.html for non-API routes when asset doesn't exist
 */
export function createEmbeddedSpaFallback() {
  return (req, res, next) => {
    // Only handle if we have embedded assets
    if (!global.serveEmbeddedAsset || !global.EMBEDDED_ASSETS_BUILD) {
      return next();
    }
    
    // Skip API routes
    if (req.path.startsWith('/api/')) {
      return next();
    }
    
    // Try to serve index.html for SPA routing
    const indexAsset = global.serveEmbeddedAsset('index.html');
    
    if (indexAsset.exists) {
      res.setHeader('Content-Type', 'text/html');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.send(indexAsset.content);
      return;
    }
    
    // No index.html found, continue to 404
    next();
  };
}

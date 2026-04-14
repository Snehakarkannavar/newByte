
import { config } from 'dotenv';
import app from './src/app.js';
import { logger } from './src/config/logger.js';
import {  scheduleSensor } from './src/services/schedulerService.js';
import cache from './src/services/cacheService.js';
import { JsonDbDriver } from './src/drivers/JsonDbDriver.js';
import fs from 'fs';
import path from 'path';
import http from 'http';
import https from 'https';
import { exec } from 'child_process';
import initProtocols from './src/protocols/initProtocols.js';
import { closeDb } from './src/config/db.js';
import wsProto from './src/protocols/WebSocketProtocol.js';
import { getDataDir, getPublicDir } from './src/utils/paths.js';

// Load environment variables
config();

logger.error("server.js")
// Environment configuration
const PORT = process.env.PORT || 3006;
const PROTOCOL = process.env.PROTOCOL || 'http';

// Early diagnostics: environment snapshot
try {
  logger.info('[SERVER BOOT] Environment loaded:', {
    NODE_ENV: process.env.NODE_ENV,
    PROTOCOL: process.env.PROTOCOL,
    PORT: process.env.PORT,
    HOST: process.env.HOST,
    DISABLE_PROTOCOLS: process.env.DISABLE_PROTOCOLS
  });
} catch (e) {
  logger.warn('Failed to log environment snapshot:', e.message);
}

// Database configuration
const DATA_DIR = getDataDir();
const PUBLIC_DIR = getPublicDir();
logger.info(`[SERVER BOOT] Using DATA_DIR: ${DATA_DIR}`);
logger.info(`[SERVER BOOT] Using PUBLIC_DIR: ${PUBLIC_DIR}`);
const db = new JsonDbDriver({ dataFolder: DATA_DIR });

/**
 * Start the Express server
 * Supports HTTP and HTTPS based on .env config
 */

// Track if browser has been opened to prevent multiple opens
let browserOpened = false;

function openBrowserIfEnabled({ protocol, host, port }) {
  try {
    const shouldOpen = String(process.env.OPEN || '').toLowerCase() === 'true';
    if (!shouldOpen || browserOpened) return;
    
    const openPath = (process.env.OPEN_PATH || '').toString().trim();
    const baseHost = (host || '').trim() || 'localhost';
    const safeProtocol = protocol === 'https' ? 'https' : 'http';
    const pathPart = openPath ? (openPath.startsWith('/') ? openPath : `/${openPath}`) : '';
    const url = `${safeProtocol}://${baseHost}:${port}${pathPart}`;

    // Cross-platform open
    const platform = process.platform;
    let cmd;
    if (platform === 'win32') {
      cmd = `start "" "${url}"`;
    } else if (platform === 'darwin') {
      cmd = `open "${url}"`;
    } else {
      cmd = `xdg-open "${url}"`;
    }
    exec(cmd);
    browserOpened = true; // Mark as opened to prevent multiple opens
    logger.info(`🌐 Browser opened: ${url}`);
  } catch (e) {
    logger.warn('Failed to auto-open browser:', e?.message || e);
  }
}

// Initialize cache from DB and schedule each point by its cron
async function initDataAndSchedules() {
  try {
    const disableProtocols = String(process.env.DISABLE_PROTOCOLS || '').toLowerCase() === 'true';
    if (disableProtocols) {
      logger.warn('Protocol initialization disabled via DISABLE_PROTOCOLS=true');
    } else {
      try {
        await initProtocols();
      } catch (protoErr) {
        logger.error('Protocol initialization failed, continuing without protocols:', protoErr?.message || protoErr);
      }
    }
    const placedRes = await db.read('placedSensors', { limit: 10000 });
    const folderRes = await db.read('folder', { limit: 10000 });
    const placed = Array.isArray(placedRes?.data) ? placedRes.data : [];
    const folders = Array.isArray(folderRes?.data) ? folderRes.data : [];

    // Build folder ID -> path map and cache it under 'folderPaths'
    const byId = new Map(folders.map(f => [f.id, f]));
    const memo = new Map();
    // Root folders are those with parentId === null
    function pathFor(id) {
      if (!id) return undefined;
      if (memo.has(id)) return memo.get(id);
      const node = byId.get(id);
      if (!node) { memo.set(id, undefined); return undefined; }
      if (node.parentId == null) {
        memo.set(id, '/');
        return '/';
      }
      const parentPath = pathFor(node.parentId) || '/';
      const base = parentPath.endsWith('/') ? parentPath.slice(0, -1) : parentPath;
      const seg = (node.title || node.name || `${node.id}`).toString();
      const p = `${base}/${seg}`;
      memo.set(id, p);
      return p;
    }
    const folderPaths = {};
    for (const f of folders) {
      folderPaths[f.id] = pathFor(f.id) || '/';
    }
    // ensure all roots have '/'
    for (const f of folders) {
      if (f.parentId == null) folderPaths[f.id] = '/';
    }
    cache.set('folderPaths', folderPaths);

    // Schedule placed sensors after folder paths are cached
    let scheduled = 0;
    for (const sensor of placed) {
      try {
        cache.setItem('PointConfig', sensor.id, sensor);
        // scheduleSensor internally normalizes cron from sensor.scheduler?.cron or sensor.schedule
        await scheduleSensor(sensor);
        scheduled++;
      } catch (err) {
        logger.warn(`Failed to schedule sensor ${sensor?.pointName || sensor?.id}: ${err?.message || err}`);
      }
    }

    logger.info(`🧠 Startup initialized: Folder=${folders.length}, placedSensors=${placed.length}, scheduled=${scheduled}`);
  } catch (e) {
    logger.error('Failed to initialize data/schedules:', e);
  }
}

// Start server and then initialize cache + schedules
const startServer = async () => {
  try {
    // Initialize protocols, data, and schedules BEFORE accepting requests
    // This prevents race conditions where API calls arrive before protocols are ready
    logger.info('Initializing server components...');
    await initDataAndSchedules();

    let server;
    let host = (process.env.HOST || '').trim();
    
    // Host configuration logic
    if (String(process.env.NO_HOST || '').toLowerCase() === 'true') {
      host = '';
      logger.info('NO_HOST=true, binding to all interfaces');
    } else if (process.pkg) {
      // For packaged executables, bind to all interfaces for maximum compatibility
      host = '';
      logger.info('Packaged executable detected, binding to all interfaces');
    } else if (host && ['undefined', 'null'].includes(host.toLowerCase())) {
      // Clean up obviously invalid host values
      logger.warn(`Invalid host '${host}' detected, using localhost`);
      host = 'localhost';
    }
    
    logger.info(`Server will bind to: ${host || 'all interfaces'} on port ${PORT}`);
    if (PROTOCOL === 'https') {
      // HTTPS server setup
      const keyPath = process.env.SSL_KEY_PATH;
      const certPath = process.env.SSL_CERT_PATH;
      
      if (!keyPath || !certPath) {
        logger.fatal('SSL_KEY_PATH and SSL_CERT_PATH must be set in .env for HTTPS');
        process.exit(1);
      }
      
      const sslOptions = {
        key: fs.readFileSync(keyPath),
        cert: fs.readFileSync(certPath)
      };
      
      server = https.createServer(sslOptions, app);
      
      server.listen(PORT, host || undefined, () => {
        const displayHost = host || '127.0.0.1';
        logger.info(`🚀 IoT Simulator Service started successfully`);
        logger.info(`🔒 HTTPS Server running on https://${displayHost}:${PORT}`);
        logger.info(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
        wsProto.start({ server });
        openBrowserIfEnabled({ protocol: 'https', host: displayHost, port: PORT });
      });
    } else {
      // HTTP server setup
      if (host) {
        server = app.listen(PORT, host, () => {
          logger.info(`🚀 IoT Simulator Service started successfully`);
          logger.info(`📡 HTTP Server running on http://${host}:${PORT}`);
          logger.info(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
          wsProto.start({ server });
          openBrowserIfEnabled({ protocol: 'http', host, port: PORT });
        });
      } else {
        server = app.listen(PORT, () => {
          logger.info(`🚀 IoT Simulator Service started successfully`);
          logger.info(`📡 HTTP Server running on http://localhost:${PORT} (all interfaces)`);
          logger.info(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
          wsProto.start({ server });
          openBrowserIfEnabled({ protocol: 'http', host: 'localhost', port: PORT });
        });
      }
    }

    // Graceful shutdown handling
    const gracefulShutdown = async (signal) => {
      logger.info(`📴 Received ${signal}. Starting graceful shutdown...`);
      
      // Nothing specific to stop in scheduler; jobs are in-process and will be canceled on exit
      try {
        await closeDb();
      } catch (e) {
        logger.warn('Error while closing DB during shutdown:', e?.message || e);
      }

      server.close((err) => {
        if (err) {
          logger.error('❌ Error during server shutdown:', err);
          process.exit(1);
        }
        
        logger.info('✅ Server closed successfully');
        process.exit(0);
      });

      // Force shutdown after 10 seconds
      setTimeout(() => {
        logger.error('⏰ Forced shutdown due to timeout');
        process.exit(1);
      }, 10000);
    };

    // Handle shutdown signals
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
      logger.fatal('💥 Uncaught Exception:', error);
      process.exit(1);
    });

    // Handle unhandled promise rejections
    process.on('unhandledRejection', (reason, promise) => {
      logger.fatal('💥 Unhandled Rejection at:', promise, 'reason:', reason);
      process.exit(1);
    });

  } catch (error) {
    logger.fatal('❌ Failed to start server:', error);
    process.exit(1);
  }
};

// Start the server
startServer();

// Export for module usage
export default startServer;

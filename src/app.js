/**
 * Main Express application configuration
 * Sets up middleware, routes, and error handling
 */

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import path from 'path';
import fs from 'fs';
import { getSvcRoot, getPublicDir, getProjectImagesDir } from './utils/paths.js';
import { logger } from './config/logger.js';
import env from './config/env.js';
import apiRoutes from './routes/index.js';
import uploadRoutes from './routes/uploadRoutes.js';
import { rebuildFolderPathsCache } from './services/folderPathCache.js';


const app = express();

/**
 * Security middleware
 */
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
      // Allow images from same origin, data URIs, blob URLs, HTTPS, and HTTP
      // blob: URLs are needed for file uploads and image previews
      imgSrc: ["'self'", "data:", "blob:", "https:", "http:"],
      // Allow object/embed sources for file handling
      objectSrc: ["'self'", "data:", "blob:"],
    },
  },
  // Allow embedding resources (images) from other localhost origins e.g., 3000 -> 3006
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  // Disable COEP for dev to avoid COEP/CORP conflicts when embedding across ports
  crossOriginEmbedderPolicy: false,
  // Keep default COOP; optionally relax if needed
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
}));

/**
 * CORS configuration
 */
const corsOptions = {
  origin: function (origin, callback) {
    // Allow all origins - useful for development and testing
    logger.info(`CORS: Allowing origin ${origin || 'no-origin'}`);
    return callback(null, true);
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'],
  credentials: true,
  optionsSuccessStatus: 200 // Some legacy browsers choke on 204
};

// Enable CORS with these options
app.use(cors(corsOptions));

// Handle preflight requests
app.options('*', cors(corsOptions));

/**
 * Compression middleware for response optimization
 */
app.use(compression());

/**
 * Body parsing middleware
 */
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

/**
 * Request logging middleware
 */
app.use((req, res, next) => {
  const start = Date.now();
  
  res.on('finish', () => {
    const duration = Date.now() - start;
    logger.info(`${req.method} ${req.originalUrl} - ${res.statusCode} - ${duration}ms`);
  });
  
  next();
});

// Build folder path cache at startup so ORD/topic computations work immediately
(async () => {
  try {
    const map = await rebuildFolderPathsCache();
    logger.info('Folder paths cache built', { count: Object.keys(map || {}).length });
  } catch (e) {
    logger.error('Failed to build folder paths cache on startup', { error: e?.message });
  }
})();

// Optional: Initialize database if DB_URI is configured
(async () => {
  try {
    if (process.env.DB_URI) {
      const { initDb } = await import('./config/db.js');
      await initDb();
      logger.info('Database initialized');
    } else {
      logger.debug('DB_URI not set; skipping database initialization');
    }
  } catch (e) {
    logger.warn('Database initialization skipped or failed:', e?.message || e);
  }
})();

/**
 * Health check endpoint
 */
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'development',
    version: process.env.npm_package_version || '1.0.0'
  });
});

/**
 * Health check endpoint under /api to support proxied checks from the frontend
 */
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'development',
    version: process.env.npm_package_version || '1.0.0'
  });
});

/**
 * Example backend API for connectivity test
 */
app.get('/api/hello', (req, res) => {
  res.json({ message: 'Hello from backend!' });
});

// Optional: Secure ping that requires a valid JWT only if JWT_SECRET is configured
(async () => {
  try {
    const useSecure = !!env.JWT_SECRET;
    if (useSecure) {
      const { authRequired } = await import('./middleware/auth.js');
      app.get('/api/secure/ping', authRequired, (req, res) => {
        res.json({ ok: true, user: req.user || null });
      });
    } else {
      app.get('/api/secure/ping', (req, res) => {
        res.json({ ok: true, note: 'JWT_SECRET not set; route is not enforced' });
      });
    }
  } catch (e) {
    logger.warn('Auth middleware not available; /api/secure/ping will be open.', e?.message || e);
    app.get('/api/secure/ping', (req, res) => {
      res.json({ ok: true, note: 'Auth middleware not available' });
    });
  }
})();

/**
 * API Routes
 */
// Mount upload at root to satisfy POST /upload requirement
app.use('/', uploadRoutes);

// Static files will be configured after API routes

app.use('/api', apiRoutes);

/**
 * Serve React build (static files) from ../public if present
 */
try {
  const svcRoot = getSvcRoot();
  // Serve uploaded project images from iot-simulator-svc/data/projectImages/
  try {
    const projectImagesDir = getProjectImagesDir();
    if (fs.existsSync(projectImagesDir)) {
      app.use('/projectImages', express.static(projectImagesDir, {
        index: false,
        etag: false,
        maxAge: 0,
        fallthrough: true,
        setHeaders: (res) => {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
          res.setHeader('Surrogate-Control', 'no-store');
          // Explicitly allow cross-origin embedding of images
          res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        },
      }));
    } else {
      // Ensure directory exists so future uploads are accessible immediately
      fs.mkdirSync(projectImagesDir, { recursive: true });
      app.use('/projectImages', express.static(projectImagesDir, {
        index: false,
        etag: false,
        maxAge: 0,
        fallthrough: true,
        setHeaders: (res) => {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
          res.setHeader('Surrogate-Control', 'no-store');
          // Explicitly allow cross-origin embedding of images
          res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        },
      }));
    }
    logger.info(`Static projectImages directory served at /projectImages from: ${projectImagesDir}`);
  } catch (e) {
    logger.error('Failed to configure projectImages static directory:', e);
  }
  const publicDir = getPublicDir();
  if (fs.existsSync(publicDir)) {
    app.use(express.static(publicDir, {
      index: false,
      etag: true,
      maxAge: '1d',
      fallthrough: true,
    }));
    logger.info(`Static frontend served from: ${publicDir}`);

    // SPA fallback for non-API routes -> serve index.html
    app.get(/^\/(?!api)(.*)/, (req, res, next) => {
      const indexPath = path.join(publicDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        return res.sendFile(indexPath);
      }
      return next();
    });
  } else {
    logger.warn(`Public directory not found at: ${publicDir}`);
  }
} catch (e) {
  logger.error('Failed to configure static frontend directory:', e);
}

/**
 * Static file serving for 3D models imported under data/models
 * This exposes models at /api/models/<relative_path_from_data_models>
 */
try {
  const svcRoot = getSvcRoot();
  const modelsDir = path.resolve(svcRoot, 'data', 'models');
  app.use('/api/models', express.static(modelsDir, {
    index: false,
    etag: true,
    maxAge: '1d',
    fallthrough: true,
  }));
  logger.info(`Static models directory served at /api/models from: ${modelsDir}`);
} catch (e) {
  logger.error('Failed to configure static models directory:', e);
}

/**
 * API info endpoint (moved from root to avoid conflict with React app)
 */
app.get('/api/info', (req, res) => {
  res.json({
    message: '🤖 IoT Simulator Service API',
    version: '1.0.0',
    endpoints: {
      health: '/health',
      users: '/api/users',
      containers: '/api/containers',
      sensors: '/api/sensors',
      models: '/api/models'
    }
  });
});

/**
 * SPA fallback - serve React app for non-API routes
 * This handles React Router client-side routing
 */
app.get('*', (req, res) => {
  // Skip API routes - let them 404 as JSON
  if (req.path.startsWith('/api/')) {
    logger.warn(`404 - API route not found: ${req.method} ${req.originalUrl}`);
    return res.status(404).json({
      error: 'API route not found',
      message: `Cannot ${req.method} ${req.originalUrl}`,
      timestamp: new Date().toISOString()
    });
  }

  // Serve React app for all other routes (SPA fallback)
  try {
    const svcRoot = getSvcRoot();
    const publicDir = path.resolve(svcRoot, 'public');
    const indexPath = path.join(publicDir, 'index.html');
    
    if (fs.existsSync(indexPath)) {
      res.sendFile(indexPath);
    } else {
      logger.error(`React index.html not found at: ${indexPath}`);
      res.status(404).send('React app not found. Please build the frontend first.');
    }
  } catch (error) {
    logger.error('Error serving React app:', error);
    res.status(500).send('Internal server error');
  }
});

/**
 * Global error handling middleware
 */
app.use((error, req, res, next) => {
  logger.error('Unhandled error:', error);
  
  // Don't leak error details in production
  const isDevelopment = process.env.NODE_ENV === 'development';
  
  res.status(error.status || 500).json({
    error: 'Internal Server Error',
    message: isDevelopment ? error.message : 'Something went wrong',
    ...(isDevelopment && { stack: error.stack }),
    timestamp: new Date().toISOString()
  });
});

export default app;

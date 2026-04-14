// src/routes/servicesRoutes.js
import express from 'express';
import { exportAllData, importAllData, exportFoldersData, cacheStats, getPointConfigById, getPointConfigByPointName, listPointConfigs } from '../controllers/servicesController.js';

const router = express.Router();

// GET /api/services/export
router.get('/export', exportAllData);

// GET /api/services/export/folders
router.get('/export/folders', exportFoldersData);

// POST /api/services/import
router.post('/import', importAllData);

// GET /api/services/cache-stats
router.get('/cache-stats', cacheStats);

// Point-config cache inspection routes
router.get('/point-config/by-id/:id', getPointConfigById);
router.get('/point-config/by-point-name/:pointName', getPointConfigByPointName);
router.get('/point-config/list', listPointConfigs);

// Note: rebuild-classifications endpoint removed as classificationService is not in use

export default router;

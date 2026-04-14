// Centralized API route grouping for all resources
import express from 'express';
import folderRoutes from './folderRoutes.js';
import preferencesRoutes from './preferencesRoutes.js';
import sensorsRoutes from './sensorsRoutes.js';
import placedSensorsRoutes from './placedSensorsRoutes.js';
import frontendJsonRoutes from './frontendJsonRoutes.js';
import servicesRoutes from './servicesRoutes.js';
import modelImportRoutes from './modelImportRoutes.js';
import uploadRoutes from './uploadRoutes.js';
import mqttRoutes from './mqttRoutes.js';
import opcRoutes from './opcRoutes.js';


const router = express.Router();

// Grouped endpoints: /api/folders, /api/preferences, /api/sensors, /api/placed-sensors, /api/frontend-json
router.use('/folders', folderRoutes);
router.use('/preferences', preferencesRoutes);
router.use('/sensors', sensorsRoutes);
router.use('/placed-sensors', placedSensorsRoutes);
router.use('/frontend-json', frontendJsonRoutes);
router.use('/services', servicesRoutes);
router.use('/mqtt', mqttRoutes);
router.use('/opc', opcRoutes);
router.use('/', modelImportRoutes);
router.use('/', uploadRoutes);


export default router;

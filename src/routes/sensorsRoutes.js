// routes/sensors.js - Express routes for sensors CRUD
import express from 'express';
import {
  getSensors,
  getSensorById,
  createSensor,
  updateSensor,
  updateSensorValue,
  deleteSensor,
  deleteMultipleSensors,
  getUserCreatedSensors,
  getSensorsByType,
  getSensorStatistics,
  exportSensors,
  importSensors,
  addToFrontendJson
} from '../controllers/sensorsController.js';

const router = express.Router();

// Main CRUD operations
router.get('/', getSensors);                    // GET /api/sensors - Get all sensors with optional filters
router.post('/', createSensor);                // POST /api/sensors - Create new sensor
router.get('/statistics', getSensorStatistics); // GET /api/sensors/statistics - Get sensor statistics
router.get('/export', exportSensors);          // GET /api/sensors/export - Export sensors
router.post('/import', importSensors);         // POST /api/sensors/import - Import sensors
router.post('/frontend-json', addToFrontendJson); // POST /api/sensors/frontend-json - Add sensor to frontend JSON
router.get('/user-created', getUserCreatedSensors); // GET /api/sensors/user-created - Get user-created sensors
router.delete('/bulk', deleteMultipleSensors); // DELETE /api/sensors/bulk - Delete multiple sensors
router.get('/type/:type', getSensorsByType);   // GET /api/sensors/type/:type - Get sensors by type
router.get('/:id', getSensorById);             // GET /api/sensors/:id - Get sensor by ID
router.put('/:id', updateSensor);              // PUT /api/sensors/:id - Update sensor
router.put('/:id/value', updateSensorValue);   // PUT /api/sensors/:id/value - Update sensor value only
router.delete('/:id', deleteSensor);           // DELETE /api/sensors/:id - Delete sensor

export default router;
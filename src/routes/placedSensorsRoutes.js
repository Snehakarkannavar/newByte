// Routes for placed sensors API endpoints
import express from 'express';
import {
  getPlacedSensors,
  createPlacedSensor,
  updatePlacedSensor,
  deletePlacedSensor,
  deleteMultiplePlacedSensors,
  bulkImportPlacedSensors,
  bulkDeletePlacedSensors,
  backfillPlacedSensorsOrd,
  overwriteSensorValue,
  resetOverwriteSensorValue
} from '../controllers/placedSensorsController.js';
import {
  getPlacedSensorsFromFile,
  savePlacedSensorsToFile
} from '../controllers/placedSensorsFileController.js';

const router = express.Router();

// GET /api/placed-sensors - Get all placed sensors
router.get('/', getPlacedSensors);

// POST /api/placed-sensors - Create a new placed sensor
router.post('/', createPlacedSensor);

// POST /api/placed-sensors/overwrite - Overwrite live sensor value
router.post('/overwrite', overwriteSensorValue);

// POST /api/placed-sensors/reset-overwrite - Clear overwritten value and resume simulation
router.post('/reset-overwrite', resetOverwriteSensorValue);

// Bulk operations
// POST /api/placed-sensors/bulk-import - Bulk import sensors
router.post('/bulk-import', bulkImportPlacedSensors);

// POST /api/placed-sensors/backfill-ord - Compute and persist full ORD for all existing sensors
router.post('/backfill-ord', backfillPlacedSensorsOrd);

// DELETE /api/placed-sensors/bulk-delete - Bulk delete sensors (define BEFORE :id)
router.delete('/bulk-delete', bulkDeletePlacedSensors);

// PUT /api/placed-sensors/:id - Update a placed sensor by ID
router.put('/:id', updatePlacedSensor);

// DELETE /api/placed-sensors/:id - Delete a placed sensor by ID
router.delete('/:id', deletePlacedSensor);

// DELETE /api/placed-sensors - Delete multiple placed sensors
router.delete('/', deleteMultiplePlacedSensors);

// File-based operations
// GET /api/placed-sensors/file - Get placed sensors directly from file
router.get('/file', getPlacedSensorsFromFile);

// POST /api/placed-sensors/file - Save placed sensors directly to file
router.post('/file', savePlacedSensorsToFile);

export default router;

// Express routes for preferences CRUD
import express from 'express';
import {
  getPreferences,
  getPreferenceById,
  createPreference,
  updatePreference,
  deletePreference,
  getAppPreferences,
  updateAppPreferences
} from '../controllers/preferencesController.js';

const router = express.Router();

router.get('/', getPreferences);
router.get('/app', getAppPreferences);
router.put('/app', updateAppPreferences);
router.get('/:id', getPreferenceById);
router.post('/', createPreference);
router.put('/:id', updatePreference);
router.delete('/:id', deletePreference);

export default router;

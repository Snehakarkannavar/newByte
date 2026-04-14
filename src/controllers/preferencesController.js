// Controller for CRUD operations on preferences.json
import { JsonDbDriver } from '../drivers/JsonDbDriver.js';

const db = new JsonDbDriver({ dataFolder: './data' });
const COLLECTION = 'preferences';

export async function getPreferences(req, res) {
  try {
    const result = await db.read(COLLECTION, {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
}

export async function getPreferenceById(req, res) {
  try {
    const { id } = req.params;
    const result = await db.read(COLLECTION, { filter: { id } });
    if (result.data.length === 0) return res.status(404).json({ success: false, error: 'Preference not found' });
    res.json(result.data[0]);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
}

export async function createPreference(req, res) {
  try {
    const preference = req.body;
    const created = await db.create(COLLECTION, preference);
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
}

export async function updatePreference(req, res) {
  try {
    const { id } = req.params;
    const update = req.body;
    const result = await db.update(COLLECTION, { id }, update);
    if (result.updatedCount === 0) return res.status(404).json({ success: false, error: 'Preference not found' });
    res.json({ updatedCount: result.updatedCount });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
}

export async function getAppPreferences(req, res) {
  try {
    const result = await db.read(COLLECTION, { filter: { id: 'app' } });
    let appPrefs;
    if (!result.data || result.data.length === 0) {
      // Default fallback if not found in DB
      appPrefs = {
        theme: 'dark',
        layout: 'grid',
        autoRefresh: true,
        refreshInterval: 5000
      };
    } else {
      appPrefs = result.data[0];
    }
    res.json({ success: true, data: appPrefs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
}

export async function updateAppPreferences(req, res) {
  try {
    const updates = req.body;
    const result = await db.update(COLLECTION, { id: 'app' }, updates);
    
    if (result.updatedCount === 0) {
      // If no existing app preferences, create them
      const newAppPrefs = { id: 'app', ...updates };
      const created = await db.create(COLLECTION, newAppPrefs);
      return res.json({ success: true, data: created });
    }
    
    res.json({ success: true, updatedCount: result.updatedCount });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
}

export async function deletePreference(req, res) {
  try {
    const { id } = req.params;
    const result = await db.delete(COLLECTION, { id });
    if (result.deletedCount === 0) return res.status(404).json({ success: false, error: 'Preference not found' });
    res.json({ deletedCount: result.deletedCount });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
}

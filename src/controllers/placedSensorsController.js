// Controller for CRUD operations on placed_sensors.json
import { JsonDbDriver } from '../drivers/JsonDbDriver.js';
import { validateSensorData, sanitizeSensorData } from '../models/sensorModel.js';
import schedulerService from '../services/schedulerService.js';
import { stimulatePointValue } from '../services/pointValueStimulator.js';
import cache from '../services/cacheService.js';
import wsProto from '../protocols/WebSocketProtocol.js';
import { QueueService } from '../services/queueService.js';
import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4, validate as uuidValidate } from 'uuid';
import { getDataDir } from '../utils/paths.js';

const db = new JsonDbDriver({ dataFolder: getDataDir() });
const COLLECTION = 'placedSensors';
const PLACED_SENSORS_FILE = path.join('./data', 'placedSensors.json');
const FOLDERS_FILE = path.join('./data', 'folder.json');

// Build folder path from folderId by walking parents
async function getFolderPathTitles(folderId) {
  if (!folderId) return [];
  try {
    const raw = await fs.readFile(FOLDERS_FILE, 'utf8');
    const folders = JSON.parse(raw);
    const byId = new Map(folders.map(f => [f.id, f]));
    const titles = [];
    let current = byId.get(folderId);
    // Protect against cycles
    const seen = new Set();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      // unshift to build from root->leaf
      titles.unshift(current.title || '');
      current = current.parentId ? byId.get(current.parentId) : null;
    }
    return titles.filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Reset a sensor's overwritten value so simulator resumes normal generation
 * Method: POST
 * Route: /api/placed-sensors/reset-overwrite
 * Query params: pointId
 */
export async function resetOverwriteSensorValue(req, res) {
  try {
    const { pointId } = req.query;
    if (!pointId) {
      return res.status(400).json({ success: false, message: 'pointId query parameter is required' });
    }

    // Load sensor
    const readRes = await db.read(COLLECTION, { filter: { id: pointId }, limit: 1 });
    const existing = Array.isArray(readRes?.data) ? readRes.data[0] : undefined;
    if (!existing) {
      return res.status(404).json({ success: false, message: `Sensor not found for id ${pointId}` });
    }

    // Unlock strategy choice and clear the overwrite. Preserve the existing scheduler configuration.
    // Set value to null so the UI shows a transition, then we'll immediately regenerate a fresh value.
    const updatedSensor = { 
      ...existing, 
      overwrittenValue: null,
      value: null,
      strategyLocked: false,
    };
    await db.update(COLLECTION, { id: pointId }, updatedSensor, { multi: false });

    // Update PointConfig cache
    const pointCfg = cache.setPointConfigFromSensor(updatedSensor);

    // Immediately stimulate a new value (publish now), and also enqueue for next cycles
    try {
      await stimulatePointValue(pointId);
    } catch (_) {}
    try { QueueService.addPointStimulationToQueue(pointId); } catch (_) {}

    return res.json({ success: true, id: pointId, message: 'Overwritten value reset. Fresh value generated and published.' });
  } catch (err) {
    console.error('Error resetting overwritten sensor value:', err);
    return res.status(500).json({ success: false, message: 'Failed to reset overwritten sensor value', error: err.message });
  }
}

/**
 * Overwrite a sensor's live value (and persist an overwrittenValue flag on the sensor)
 * Method: POST
 * Route: /api/placed-sensors/overwrite
 * Query params: pointId, pointValue
 */
export async function overwriteSensorValue(req, res) {
  try {
    const { pointId, pointValue } = req.query;
    if (!pointId || pointValue === undefined) {
      return res.status(400).json({
        success: false,
        message: 'pointId and pointValue query parameters are required'
      });
    }

    // Fetch existing sensor from file via driver
    const readRes = await db.read(COLLECTION, { filter: { id: pointId }, limit: 1 });
    const existing = Array.isArray(readRes?.data) ? readRes.data[0] : undefined;
    if (!existing) {
      return res.status(404).json({ success: false, message: `Sensor not found for id ${pointId}` });
    }

    // Coerce value according to sensor valueType if available (no min/max clamping)
    let coercedValue = pointValue;
    const vt = (existing.valueType || '').toLowerCase();
    if (vt === 'numeric') {
      const n = Number(pointValue);
      coercedValue = Number.isNaN(n) ? 0 : n;
    } else if (vt === 'boolean') {
      const s = String(pointValue).toLowerCase();
      coercedValue = s === 'true' || s === '1' || s === 'yes';
    } else {
      // string or others as-is
      coercedValue = String(pointValue);
    }

    // Persist overwrittenValue on the sensor object and also update value
    // Keep strategy locked while overwritten; if missing strategy fields (legacy), derive & persist
    const preservedStrategy = existing?.scheduler?.type || existing?.strategy || 'default';
    const updatedSensor = { 
      ...existing, 
      overwrittenValue: coercedValue, 
      value: coercedValue,
      strategy: preservedStrategy,
      strategyLocked: true,
    };
    await db.update(COLLECTION, { id: pointId }, updatedSensor, { multi: false });

    // Update PointConfig cache for this sensor
    const pointCfg = cache.setPointConfigFromSensor(updatedSensor);

    // Update live value cache for this point
    try {
      const { lastValueKey } = await import('../services/pointSimulatorUtils.js');
      cache.set(lastValueKey(pointId), coercedValue);
    } catch (_) { }

    // Publish the new value to all protocols
    try {
      await protocolManager.publishData(pointCfg || { id: pointId, pointName: existing.pointName, folderId: existing.folderId }, coercedValue);
    } catch (e) { try { console.warn('Failed to publish overwritten value:', e?.message || e); } catch {} }

    // Respond
    res.json({ success: true, id: pointId, value: coercedValue, message: 'Sensor value overwritten and published' });
  } catch (err) {
    console.error('Error overwriting sensor value:', err);
    res.status(500).json({ success: false, message: 'Failed to overwrite sensor value', error: err.message });
  }
}

// Normalize a placed sensor before persisting
function normalizePlacedSensorForStorage(input) {
  const src = { ...input };
  // Ensure UUID id
  if (!src.id || !uuidValidate(String(src.id))) {
    src.id = uuidv4();
  }
  // Use scheduler.cron to backfill schedule if needed
  if ((!src.schedule || typeof src.schedule !== 'string' || !src.schedule.trim()) && src.scheduler?.cron) {
    src.schedule = src.scheduler.cron;
  }
  // Always retain scheduler object for consistency (even for default strategy)
  if (src.scheduler && typeof src.scheduler === 'object') {
    // Ensure type defaults to 'default' when missing
    if (!src.scheduler.type) src.scheduler.type = 'default';
    // Ensure cron exists; if missing, promote from top-level schedule
    if (!src.scheduler.cron && typeof src.schedule === 'string' && src.schedule.trim()) {
      src.scheduler.cron = src.schedule;
    }
  } else {
    // If missing entirely, build a minimal scheduler from top-level schedule
    const cron = (typeof src.schedule === 'string' && src.schedule.trim()) ? src.schedule : '0 */5 * * * *';
    src.scheduler = { type: 'default', cron };
  }
  // Strip non-functional / redundant fields
  delete src.previousScheduler;
  delete src.placedAt;
  delete src.isPlaced;
  delete src.isUserCreated;
  delete src.description;
  delete src.canOverwrite;
  delete src.folderName;
  delete src.folderType;
  delete src.folderPath;
  delete src.parentFolderId;
  return src;
}

// Helper function to clean up MQTT topic when sensor is deleted
async function cleanupMqttTopic(sensor) {
  try {
    if (!sensor || !sensor.pointName) return;
    
    // Build the MQTT topic path for this sensor
    const folderPaths = cache.get('folderPaths') || {};
    const folderPath = folderPaths[sensor.folderId] || '';
    let topic = `${folderPath}/${sensor.pointName}`;
    topic = topic.replace(/\\+/g, '/').replace(/\/{2,}/g, '/').replace(/^\/+/, '');
    
    // Notify MQTT explorer UI to remove this topic
    try {
      wsProto.publishToId('#', {
        type: 'mqtt_topic_deleted',
        topic: topic,
        sensorId: sensor.id,
        pointName: sensor.pointName
      });
      console.log(`[MQTT Cleanup] Notified UI to remove topic: ${topic}`);
    } catch (e) {
      console.warn(`[MQTT Cleanup] Failed to notify UI about topic deletion: ${e.message}`);
    }
  } catch (error) {
    console.warn(`[MQTT Cleanup] Error cleaning up MQTT topic for sensor ${sensor.id}:`, error.message);
  }
}

// Helper function to notify MQTT explorer UI about new sensor/topic
async function notifyMqttTopicAdded(sensor) {
  try {
    if (!sensor || !sensor.pointName) return;
    
    // Build the MQTT topic path for this sensor
    const folderPaths = cache.get('folderPaths') || {};
    const folderPath = folderPaths[sensor.folderId] || '';
    let topic = `${folderPath}/${sensor.pointName}`;
    topic = topic.replace(/\\+/g, '/').replace(/\/{2,}/g, '/').replace(/^\/+/, '');
    
    // Notify MQTT explorer UI about the new topic
    try {
      wsProto.publishToId('#', {
        type: 'mqtt_topic_added',
        topic: topic,
        sensorId: sensor.id,
        pointName: sensor.pointName,
        value: sensor.value
      });
    } catch (e) {
      console.warn(`[MQTT Notify] Failed to notify UI about new topic: ${e.message}`);
    }
  } catch (error) {
    console.warn(`[MQTT Notify] Error notifying UI about new topic for sensor ${sensor.id}:`, error.message);
  }
}

async function buildOrdIfNeeded(sensor) {
  // Build ORD strictly from cached folder paths and pointName
  const point = (sensor.pointName || sensor.name || '').toString().trim();
  try {
    const folderPaths = cache.get('folderPaths') || {};
    const folderId = sensor.folderId || sensor.folderID || sensor.folder_id;
    let pathFromCache = folderId ? folderPaths[folderId] : undefined;
    if (typeof pathFromCache === 'string') {
      pathFromCache = pathFromCache.replace(/\\+/g, '/');
    }
    // If root or missing, ORD is just the point at root
    if (!pathFromCache || pathFromCache === '/' || pathFromCache.trim() === '') {
      return point ? `/${point}` : '';
    }
    // Keep full folder hierarchy from cache (cache already omits root title e.g., 'Config')
    const base = pathFromCache.endsWith('/') ? pathFromCache.slice(0, -1) : pathFromCache;
    const ordPath = `${base.startsWith('/') ? base : '/' + base}/${point}`;
    return ordPath.replace(/\/+/g, '/');
  } catch {
    return point ? `/${point}` : '';
  }
}

/**
 * Backfill ORD for all placed sensors in file
 */
export async function backfillPlacedSensorsOrd(req, res) {
  try {
    let sensors = [];
    try {
      const raw = await fs.readFile(PLACED_SENSORS_FILE, 'utf8');
      sensors = JSON.parse(raw);
    } catch {
      return res.status(404).json({ success: false, message: 'placedSensors.json not found' });
    }

    // Compute ORDs but do NOT persist them to file; only update cache and return preview
    const preview = [];
    for (const s of sensors) {
      const ord = await buildOrdIfNeeded(s);
      preview.push({ id: s.id, pointName: s.pointName, folderId: s.folderId, ord });
    }
    try { await cache.setPointConfigsFromSensors(sensors); } catch {}
    return res.json({ success: true, total: sensors.length, preview });
  } catch (err) {
    console.error('Error backfilling ORD:', err);
    return res.status(500).json({ success: false, message: 'Failed to backfill ORD', error: err.message });
  }
}

/**
 * Get all placed sensors
 */
export async function getPlacedSensors(req, res) {
  try {
    const { 
      filter, 
      sortBy = 'name', 
      sortOrder = 'asc', 
      folderId,
      sensorType,
    } = req.query;

    // Build filter object (keep basic filtering support)
    let filterObj = {};
    if (filter) {
      try {
        filterObj = JSON.parse(filter);
      } catch (e) {
        return res.status(400).json({ 
          success: false, 
          error: 'Invalid filter JSON format' 
        });
      }
    }
    if (folderId) filterObj.folderId = folderId;
    if (sensorType) filterObj.sensorType = sensorType;

    // Always return full list for frontend pagination
    const full = await db.read(COLLECTION, {
      filter: Object.keys(filterObj).length > 0 ? filterObj : undefined,
      sortBy,
      sortOrder,
      page: 1,
      limit: Number.MAX_SAFE_INTEGER,
    });
    const data = Array.isArray(full?.data) ? full.data : [];
    // Enrich each point with backend-built ORD from cache
    const enriched = [];
    for (const s of data) {
      try {
        const ord = await buildOrdIfNeeded(s);
        enriched.push({ ...s, ord });
      } catch {
        enriched.push(s);
      }
    }
    return res.json(enriched);
  } catch (err) {
    console.error('Error fetching placed sensors:', err);
    res.status(500).json({ 
      success: false, 
      error: err.message,
      message: 'Failed to fetch placed sensors'
    });
  }
}

/**
 * Create a new placed sensor (when dropped from palette)
 */
export async function createPlacedSensor(req, res) {
  try {
    const sensorData = req.body;
    const providedValue = sensorData?.value;
    
    // Validate sensor data
    const validation = validateSensorData(sensorData);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: validation.errors,
        message: 'Invalid sensor data provided'
      });
    }

    // Sanitize and set defaults
    const sanitizedData = sanitizeSensorData(sensorData);
    const normalized = normalizePlacedSensorForStorage({
      ...sanitizedData,
      status: 'active',
    });
    // Lock the stimulation strategy on placement; derive from scheduler.type (default/timeSlots/cumulative)
    const derivedStrategy = (normalized?.scheduler?.type) || 'default';
    normalized.strategy = derivedStrategy;
    normalized.strategyLocked = true;
    
    // Add placement-specific fields
    const placedSensorData = { ...normalized };

    // Create the placed sensor
    const created = await db.create(COLLECTION, placedSensorData);
    // Sync cache: store/update PointConfig for this placed sensor
    try { 
      await cache.setPointConfigFromSensor(created); 
      // Schedule this sensor for real-time value generation
      try {
        await schedulerService.scheduleSensor(created);
      } catch (scheduleError) {
        console.warn(`Failed to schedule sensor ${created.pointName}:`, scheduleError.message);
      }
      // If client supplied a value, persist it; else generate or set fixed value if overridden
      if (providedValue !== undefined) {
        const withValue = { ...created, value: providedValue };
        await db.update(COLLECTION, { id: created.id }, withValue);
        created.value = providedValue;
        try { await cache.setPointConfigFromSensor(withValue); } catch {}
      } else {
        const isOverridden = Boolean(created.isOverridden);
        if (isOverridden) {
          // Determine a fixed value to persist when overridden
          const fixed = (created.value !== undefined)
            ? created.value
            : (created.defaultValue !== undefined ? created.defaultValue : 0);
          const withValue = { ...created, value: fixed };
          await db.update(COLLECTION, { id: created.id }, withValue);
          created.value = fixed;
          try { await cache.setPointConfigFromSensor(withValue); } catch {}
        } else {
          // Generate initial value and persist 'value' field in DB
          try {
            const { value } = await stimulatePointValue(created.id);
            const withValue = { ...created, value };
            await db.update(COLLECTION, { id: created.id }, withValue);
            // reflect in response
            created.value = value;
            try { await cache.setPointConfigFromSensor(withValue); } catch {}
          } catch (stimErr) {
            console.warn(`Failed to generate initial value for ${created.pointName}:`, stimErr.message);
          }
        }
      }
    } catch {}

    // Compute ORD for response only (not stored in file)
    let ord = '';
    try { ord = await buildOrdIfNeeded(created); } catch {}

    // Notify MQTT explorer UI about the new sensor/topic
    try {
      await notifyMqttTopicAdded(created);
    } catch (e) {
      console.warn(`Failed to notify MQTT UI about new sensor: ${e.message}`);
    }

    res.status(201).json({ 
      success: true, 
      data: { ...created, ord }, 
      message: 'Placed sensor created successfully' 
    });
  } catch (err) {
    console.error('Error creating placed sensor:', err);
    res.status(500).json({ 
      success: false, 
      error: err.message,
      message: 'Failed to create placed sensor'
    });
  }
}

/**
 * Update a placed sensor by ID
 */
export async function updatePlacedSensor(req, res) {
  try {
    const { id } = req.params;
    const updateData = req.body;
    const providedValue = updateData?.value;
    
    if (!id) {
      return res.status(400).json({ 
        success: false, 
        error: 'Sensor ID is required' 
      });
    }

    // Validate update data
    const validation = validateSensorData(updateData);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: validation.errors,
        message: 'Invalid sensor data provided'
      });
    }

    // Read existing to enforce strategy lock semantics
    const existingRes = await db.read(COLLECTION, { filter: { id }, limit: 1 });
    const existing = Array.isArray(existingRes?.data) ? existingRes.data[0] : null;
    if (!existing) {
      return res.status(404).json({ 
        success: false, 
        error: 'Placed sensor not found',
        message: `Placed sensor with ID ${id} does not exist`
      });
    }

    // Sanitize and add update timestamp
    const sanitizedData = sanitizeSensorData({
      ...updateData,
      updatedAt: new Date().toISOString()
    });

    // Enforce strategy lock: do not allow changing scheduler.type when locked
    if (existing.strategyLocked) {
      const incomingType = sanitizedData?.scheduler?.type;
      const existingType = existing?.scheduler?.type || existing?.strategy || 'default';
      if (incomingType && incomingType !== existingType) {
        // Override incoming scheduler.type back to existing
        if (!sanitizedData.scheduler) sanitizedData.scheduler = {};
        sanitizedData.scheduler.type = existingType;
      }
      // Keep persistent strategy field
      sanitizedData.strategy = existing.strategy || existingType;
      sanitizedData.strategyLocked = true;
    } else {
      // If unlocked (after reset), accept new type and re-lock
      const chosen = sanitizedData?.scheduler?.type || existing?.scheduler?.type || 'default';
      sanitizedData.strategy = chosen;
      sanitizedData.strategyLocked = true;
    }

    const normalized = normalizePlacedSensorForStorage({ ...sanitizedData, id });

    // Persist update using proper filter signature
    const updRes = await db.update(COLLECTION, { id }, normalized, { multi: false });
    if (!updRes || updRes.updatedCount === 0) {
      return res.status(404).json({ 
        success: false, 
        error: 'Placed sensor not found',
        message: `Placed sensor with ID ${id} does not exist`
      });
    }

    // Read back the updated record
    const readRes = await db.read(COLLECTION, { filter: { id }, limit: 1 });
    const updated = Array.isArray(readRes?.data) ? readRes.data[0] : null;
    if (!updated) {
      return res.status(404).json({ 
        success: false, 
        error: 'Placed sensor not found after update',
        message: `Placed sensor with ID ${id} could not be retrieved after update`
      });
    }
    // Update PointConfig cache for this sensor and reschedule
    try { 
      await cache.setPointConfigFromSensor(updated); 
      // Cancel any existing job first to avoid duplicates
      try { schedulerService.cancelJob(`sensor_${id}`); } catch {}
      try {
        await schedulerService.scheduleSensor(updated);
      } catch (scheduleError) {
        console.warn(`Failed to reschedule sensor ${updated.pointName}:`, scheduleError.message);
      }
      // If client supplied a new value, persist it; else regenerate immediately unless overridden
      if (providedValue !== undefined) {
        updated.value = providedValue;
        await db.update(COLLECTION, { id: updated.id }, updated, { multi: false });
        try {
          const pointCfg = await cache.setPointConfigFromSensor(updated);
          // Publish explicitly provided value to protocols (e.g., MQTT)
          try {
            await protocolManager.publishData(
              pointCfg || { id: updated.id, pointName: updated.pointName, folderId: updated.folderId },
              providedValue
            );
          } catch (pubErr) {
            try { console.warn('Failed to publish updated value:', pubErr?.message || pubErr); } catch {}
          }
        } catch {}
      } else {
        if (updated.isOverridden) {
          // Do not regenerate; keep existing value and ensure cache reflects it
          try { await cache.setPointConfigFromSensor(updated); } catch {}
        } else {
          // Regenerate value immediately and persist
          try {
            const { value } = await stimulatePointValue(updated.id);
            updated.value = value;
            await db.update(COLLECTION, { id: updated.id }, updated, { multi: false });
            try { await cache.setPointConfigFromSensor(updated); } catch {}
          } catch (stimErr) {
            console.warn(`Failed to regenerate value for ${updated.pointName}:`, stimErr.message);
          }
        }
      }
    } catch {}

    // Compute ORD for response only
    let ord = '';
    try { ord = await buildOrdIfNeeded(updated); } catch {}
    res.json({ 
      success: true, 
      data: { ...updated, ord }, 
      message: 'Placed sensor updated successfully' 
    });
  } catch (err) {
    console.error('Error updating placed sensor:', err);
    res.status(500).json({ 
      success: false, 
      error: err.message,
      message: 'Failed to update placed sensor'
    });
  }
}

/**
 * Delete a placed sensor by ID
 */
export async function deletePlacedSensor(req, res) {
  try {
    const { id } = req.params;
    
    console.log('🗑️ DELETE REQUEST - Sensor ID:', id);
    
    if (!id) {
      return res.status(400).json({ 
        success: false, 
        error: 'Sensor ID is required' 
      });
    }

    // Get sensor data before deletion for MQTT cleanup
    console.log('🔍 READING FROM COLLECTION:', COLLECTION);
    console.log('🔍 DATA DIRECTORY PATH:', getDataDir());
    console.log('🔍 FULL FILE PATH:', path.join(getDataDir(), 'placedSensors.json'));
    
    const existingResult = await db.read(COLLECTION, { filter: { id } });
    console.log('🔍 READ RESULT:', existingResult);
    const sensorToDelete = existingResult?.data?.[0];
    
    console.log('🔍 FOUND SENSOR TO DELETE:', sensorToDelete);

    if (!sensorToDelete) {
      console.log('❌ SENSOR NOT FOUND IN DATABASE - trying to read all sensors');
      const allSensors = await db.read(COLLECTION);
      console.log('📋 ALL SENSORS IN DATABASE:', allSensors);
      
      // Let's also check if the file exists and what it contains
      try {
        const filePath = path.join(getDataDir(), 'placedSensors.json');
        console.log('🔍 CHECKING FILE EXISTENCE:', filePath);
        const fileExists = await fs.access(filePath).then(() => true).catch(() => false);
        console.log('🔍 FILE EXISTS:', fileExists);
        
        if (fileExists) {
          const fileContent = await fs.readFile(filePath, 'utf8');
          const parsedContent = JSON.parse(fileContent);
          console.log('🔍 FILE CONTENT LENGTH:', parsedContent.length);
          console.log('🔍 SENSOR IDS IN FILE:', parsedContent.map(s => s.id));
          console.log('🔍 LOOKING FOR ID:', id);
          const foundInFile = parsedContent.find(s => s.id === id);
          console.log('🔍 FOUND IN FILE:', foundInFile ? 'YES' : 'NO');
        }
      } catch (fileError) {
        console.log('🔍 FILE CHECK ERROR:', fileError.message);
      }
    }

    const deleted = await db.delete(COLLECTION, { id }, { multi: false });
    
    console.log('🗑️ DELETE RESULT:', deleted);
    
    if (!deleted || deleted.deletedCount === 0) {
      return res.status(404).json({ 
        success: false, 
        error: 'Placed sensor not found',
        message: `Placed sensor with ID ${id} does not exist`
      });
    }

    // Clean up MQTT topic from explorer UI
    if (sensorToDelete) {
      await cleanupMqttTopic(sensorToDelete);
    }

    // After successful DB delete, cancel any scheduled job for this sensor
    try { 
      schedulerService.cancelJob(`sensor_${id}`);
    } catch {}
    
    // Sync cache: remove PointConfig entry and index for this sensor
    try {
      const existing = cache.getPointConfigById(id);
      if (existing) {
        cache.remove(cache.pointConfigKey(id));
        if (existing.pointName) {
          cache.remove(`PointConfigIndex:pointName:${existing.pointName}`);
        }
      }
    } catch {}

    console.log('✅ SENSOR DELETED SUCCESSFULLY');
    res.json({ 
      success: true, 
      message: 'Placed sensor deleted successfully' 
    });
  } catch (err) {
    console.error('Error deleting placed sensor:', err);
    res.status(500).json({ 
      success: false, 
      error: err.message,
      message: 'Failed to delete placed sensor'
    });
  }
}

/**
 * Delete multiple placed sensors
 */
export async function deleteMultiplePlacedSensors(req, res) {
  try {
    const { ids } = req.body;
    
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Sensor IDs array is required',
        message: 'Provide an array of sensor IDs to delete'
      });
    }

    const results = [];
    for (const id of ids) {
      try {
        // Get sensor data before deletion for MQTT cleanup
        const existingResult = await db.read(COLLECTION, { filter: { id } });
        const sensorToDelete = existingResult?.data?.[0];

        const deleted = await db.delete(COLLECTION, { id });
        const success = Boolean(deleted && deleted.deletedCount > 0);
        
        if (success) {
          // Clean up MQTT topic from explorer UI
          if (sensorToDelete) {
            await cleanupMqttTopic(sensorToDelete);
          }

          // After successful DB delete, cancel any scheduled job for this sensor
          try { 
            schedulerService.cancelJob(`sensor_${id}`); 
          } catch {}
          // Sync cache: remove PointConfig entry and index for this sensor
          try {
            const existing = cache.getPointConfigById(id);
            if (existing) {
              cache.remove(cache.pointConfigKey(id));
              if (existing.pointName) {
                cache.remove(`PointConfigIndex:pointName:${existing.pointName}`);
              }
            }
          } catch {}
        }
        results.push({ id, success, deletedCount: deleted?.deletedCount || 0 });
      } catch (error) {
        results.push({ id, success: false, error: error.message });
      }
    }

    const successCount = results.filter(r => r.success).length;
    res.json({ 
      success: true, 
      data: results,
      message: `Successfully deleted ${successCount} of ${ids.length} placed sensors` 
    });
  } catch (err) {
    console.error('Error deleting multiple placed sensors:', err);
    res.status(500).json({ 
      success: false, 
      error: err.message,
      message: 'Failed to delete placed sensors'
    });
  }
}

/**
 * Bulk import sensors endpoint
 */
export async function bulkImportPlacedSensors(req, res) {
  try {
    console.log('📥 Bulk import request received');
    const { sensors, importedCount } = req.body;
    
    if (!Array.isArray(sensors)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid sensors data - must be an array'
      });
    }

    // Validate required fields for each sensor
    const requiredFields = ['id', 'name', 'sensorType', 'pointName'];
    for (let i = 0; i < sensors.length; i++) {
      const sensor = sensors[i];
      for (const field of requiredFields) {
        if (!sensor[field]) {
          return res.status(400).json({
            success: false,
            message: `Missing required field '${field}' in sensor at index ${i}`
          });
        }
      }
    }

    // Normalize for storage (do NOT include ord in file)
    const enriched = [];
    for (const s of sensors) {
      const sanitized = sanitizeSensorData(s);
      const normalized = normalizePlacedSensorForStorage(sanitized);
      // Ensure ord is not present before storage
      delete normalized.ord;
      enriched.push(normalized);
    }

    // Write to placedSensors.json
    await fs.writeFile(PLACED_SENSORS_FILE, JSON.stringify(enriched, null, 2), 'utf8');
    
    // Update cache for all imported placed sensors and schedule them
    try { 
      await cache.setPointConfigsFromSensors(enriched); 
      
      // Schedule each sensor for real-time value generation
      for (const sensor of enriched) {
        try {
          await schedulerService.scheduleSensor(sensor);
        } catch (scheduleError) {
          console.warn(`Failed to schedule sensor ${sensor.pointName}:`, scheduleError.message);
        }
      }
    } catch {}
    
    console.log(`✅ Successfully imported ${importedCount} sensors. Total: ${sensors.length}`);
    
    // Return preview including computed ords without writing them
    const preview = [];
    for (const s of enriched) {
      const ord = await buildOrdIfNeeded(s);
      preview.push({ ...s, ord });
    }
    res.json({
      success: true,
      imported: importedCount,
      total: sensors.length,
      preview,
      message: `Successfully imported ${importedCount} sensors`
    });

  } catch (error) {
    console.error('❌ Error in bulk import:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error during bulk import',
      error: error.message
    });
  }
}

/**
 * Bulk delete sensors endpoint
 */
export async function bulkDeletePlacedSensors(req, res) {
  try {
    console.log('🗑️ Bulk delete request received');
    const { sensorIds } = req.body;
    
    if (!Array.isArray(sensorIds) || sensorIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid sensor IDs - must be a non-empty array'
      });
    }

    // Read current sensors
    let existingSensors = [];
    try {
      const data = await fs.readFile(PLACED_SENSORS_FILE, 'utf8');
      existingSensors = JSON.parse(data);
    } catch (error) {
      console.warn('Could not read existing sensors file, treating as empty');
    }

    // Get sensor data before deletion for MQTT cleanup
    const sensorsToDelete = existingSensors.filter(sensor => sensorIds.includes(sensor.id));

    // Filter out sensors to be deleted
    const initialCount = existingSensors.length;
    const filteredSensors = existingSensors.filter(sensor => !sensorIds.includes(sensor.id));
    const deletedCount = initialCount - filteredSensors.length;

    // Write updated sensors back to file
    await fs.writeFile(PLACED_SENSORS_FILE, JSON.stringify(filteredSensors, null, 2), 'utf8');
    
    // Clean up MQTT topics and remove deleted sensors from cache and cancel their schedules
    try {
      for (const sensorToDelete of sensorsToDelete) {
        // Clean up MQTT topic from explorer UI
        await cleanupMqttTopic(sensorToDelete);
      }
      
      for (const id of sensorIds) {
        const existing = cache.getPointConfigById(id);
        if (existing) {
          cache.remove(cache.pointConfigKey(id));
          if (existing.pointName) {
            cache.remove(`PointConfigIndex:pointName:${existing.pointName}`);
          }
        }
        // Cancel any scheduled job for this sensor
        try {
          schedulerService.cancelJob(`sensor_${id}`);
        } catch (e) {
          console.warn(`Failed to cancel job for sensor ${id}:`, e.message);
        }
      }
    } catch {}
    
    console.log(`✅ Successfully deleted ${deletedCount} sensors. Remaining: ${filteredSensors.length}`);
    
    res.json({
      success: true,
      deleted: deletedCount,
      remaining: filteredSensors.length,
      message: `Successfully deleted ${deletedCount} sensors`
    });

  } catch (error) {
    console.error('❌ Error in bulk delete:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error during bulk delete',
      error: error.message
    });
  }
}


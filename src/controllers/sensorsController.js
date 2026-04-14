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
 * Name: sensorsController.js
 * Purpose: Controller for CRUD operations on sensors.json data storage
 * Author: Pratham Malji.
 * Revision History:
 * Pratham M         - 2025-09-13 -  File Created
 * Pratham M         - 2025-09-13 -  Fixed missing imports for fileURLToPath, path, and classificationService
 */

// Controller for CRUD operations on sensors.json
import { JsonDbDriver } from '../drivers/JsonDbDriver.js';
import { validateSensorData, sanitizeSensorData } from '../models/sensorModel.js';
import schedulerService from '../services/schedulerService.js';
import path from 'path';
import { fileURLToPath } from 'url';

// Create a placeholder for classificationService - you may need to implement this
const classificationService = {
  syncSensorClassification: async (sensor) => {
    console.log('Classification service not implemented yet for sensor:', sensor.name);
    return Promise.resolve();
  }
};

const db = new JsonDbDriver({ dataFolder: './data' });
const COLLECTION = 'sensors';
const USER_SENSORS_COLLECTION = 'user_created_sensors';

/**
 * Get all sensors (with optional filter, sort, pagination)
 */
export async function getSensors(req, res) {
  try {
    const { 
      filter, 
      sortBy = 'name', 
      sortOrder = 'asc', 
      page = 1, 
      limit = 100,
      sensorType,
      driverType,
      valueType,
      canBeSet,
      hasTimeSlots
    } = req.query;

    // Build filter object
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
    
    // Add query parameter filters
    if (sensorType) filterObj.sensorType = sensorType;
    if (driverType) filterObj.driverType = driverType;
    if (valueType) filterObj.valueType = valueType;
    if (canBeSet !== undefined) filterObj.canBeSet = canBeSet === 'true';
    if (hasTimeSlots !== undefined) filterObj.hasTimeSlots = hasTimeSlots === 'true';

    const result = await db.read(COLLECTION, {
      filter: Object.keys(filterObj).length > 0 ? filterObj : undefined,
      sortBy,
      sortOrder,
      page: parseInt(page),
      limit: parseInt(limit),
    });

    // Return the data array directly (not wrapped in result object)
    res.json(result.data);
  } catch (err) {
    console.error('Error fetching sensors:', err);
    res.status(500).json({ 
      success: false, 
      error: err.message,
      message: 'Failed to fetch sensors'
    });
  }
}

/**
 * Get a sensor by ID
 */
export async function getSensorById(req, res) {
  try {
    const { id } = req.params;
    
    if (!id) {
      return res.status(400).json({ 
        success: false, 
        error: 'Sensor ID is required' 
      });
    }

    const result = await db.read(COLLECTION, { filter: { id } });
    
    if (result.data.length === 0) {
      return res.status(404).json({ 
        success: false, 
        error: 'Sensor not found',
        message: `Sensor with ID ${id} does not exist`
      });
    }

    res.json({ 
      success: true, 
      data: result.data[0], 
      message: 'Sensor retrieved successfully' 
    });
  } catch (err) {
    console.error('Error fetching sensor by ID:', err);
    res.status(500).json({ 
      success: false, 
      error: err.message,
      message: 'Failed to fetch sensor'
    });
  }
}

/**
 * Create a new sensor
 */
export async function createSensor(req, res) {
  try {
    const sensorData = req.body;
    
    // Validate sensor data
    console.log('🔍 Backend received sensor data:', JSON.stringify(sensorData, null, 2));
    const validation = validateSensorData(sensorData);
    console.log('🔍 Validation result:', validation);
    
    if (!validation.isValid) {
      console.error('❌ Validation failed with errors:', validation.errors);
      return res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: validation.errors,
        message: 'Invalid sensor data provided'
      });
    }

    // Sanitize and set defaults
    const sanitizedData = sanitizeSensorData(sensorData);
    
    // Check if pointName already exists
    const existingPoint = await db.read(COLLECTION, { 
      filter: { pointName: sanitizedData.pointName } 
    });
    
    if (existingPoint.data.length > 0) {
      return res.status(409).json({
        success: false,
        error: 'Point name already exists',
        message: `A sensor with point name "${sanitizedData.pointName}" already exists`
      });
    }

    // Create the sensor
    const created = await db.create(COLLECTION, sanitizedData);
    
    // Schedule the sensor for value generation
    try {
      await schedulerService.scheduleSensor(created);
    } catch (schedulerError) {
      console.warn('Failed to schedule sensor for value generation:', schedulerError.message);
    }

    // Sync classification files (numeric/string/boolean and subtype)
    try {
      await classificationService.syncSensorClassification(created);
    } catch (classificationError) {
      console.warn('Failed to sync classification files:', classificationError.message);
    }
    
    
    // If saveToFrontendJson flag is set, also save to frontend JSON file
    if (req.body.saveToFrontendJson) {
      try {
        console.log(' Also saving to frontend JSON file');
        const fs = await import('fs/promises');
        const { getSvcRoot } = await import('../utils/paths.js');
        
        // Use relative path from project root - more flexible for different deployments
        const svcRoot = getSvcRoot();
        const frontendSensorsPath = path.resolve(svcRoot, '..', 'iot-simulator-web', 'jsonFiles', 'sensors.json');
        console.log(' Frontend sensors path:', frontendSensorsPath);
        
        // Read existing sensors
        let existingSensors = [];
        try {
          const data = await fs.readFile(frontendSensorsPath, 'utf8');
          existingSensors = JSON.parse(data);
        } catch (error) {
          console.log(' Frontend sensors.json not found, starting with empty array');
          existingSensors = [];
        }
        
        // Add the new sensor
        existingSensors.push(created);
        
        // Ensure directory exists
        const dir = path.dirname(frontendSensorsPath);
        await fs.mkdir(dir, { recursive: true });
        
        // Write back to file
        await fs.writeFile(frontendSensorsPath, JSON.stringify(existingSensors, null, 2), 'utf8');
        
        console.log(` Successfully added sensor to frontend JSON. Total sensors: ${existingSensors.length}`);
      } catch (frontendError) {
        console.error(' Error saving to frontend JSON:', frontendError);
        // Don't fail the main request if frontend save fails
      }
    }
    
    res.status(201).json({ 
      success: true, 
      data: created, 
      message: 'Sensor created successfully',
      totalSensors: req.body.saveToFrontendJson ? existingSensors.length : undefined
    });
  } catch (err) {
    console.error('Error creating sensor:', err);
    res.status(500).json({ 
      success: false, 
      error: err.message,
      message: 'Failed to create sensor'
    });
  }
}

/**
 * Update a sensor by ID
 */
export async function updateSensor(req, res) {
  try {
    const { id } = req.params;
    const updates = req.body;
    
    if (!id) {
      return res.status(400).json({ 
        success: false, 
        error: 'Sensor ID is required' 
      });
    }
    
    if (!updates || Object.keys(updates).length === 0) {
      return res.status(400).json({ 
        success: false, 
        error: 'Update data is required' 
      });
    }

    // Get existing sensor
    const existing = await db.read(COLLECTION, { filter: { id } });
    if (existing.data.length === 0) {
      return res.status(404).json({ 
        success: false, 
        error: 'Sensor not found',
        message: `Sensor with ID ${id} does not exist`
      });
    }

    const existingSensor = existing.data[0];
    const updatedData = { ...existingSensor, ...updates };
    
    // Validate updated data
    const validation = validateSensorData(updatedData);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: validation.errors,
        message: 'Invalid sensor data provided'
      });
    }

    // Check if pointName conflicts with other sensors (if pointName is being updated)
    if (updates.pointName && updates.pointName !== existingSensor.pointName) {
      const conflictCheck = await db.read(COLLECTION, { 
        filter: (sensor) => sensor.pointName === updates.pointName && sensor.id !== id
      });
      
      if (conflictCheck.data.length > 0) {
        return res.status(409).json({
          success: false,
          error: 'Point name already exists',
          message: `A sensor with point name "${updates.pointName}" already exists`
        });
      }
    }

    // Sanitize the updated data
    const sanitizedUpdates = sanitizeSensorData(updatedData);
    
    // Perform the update
    const result = await db.update(COLLECTION, { id }, sanitizedUpdates);
    
    if (result.updatedCount === 0) {
      return res.status(404).json({ 
        success: false, 
        error: 'Sensor not found or no changes made',
        message: 'No sensor was updated'
      });
    }

    // Get the updated sensor to return
    const updatedSensor = await db.read(COLLECTION, { filter: { id } });
    
    // Sync classification files (numeric/string/boolean and subtype)
    try {
      await classificationService.syncSensorClassification(updatedSensor.data[0]);
    } catch (classificationError) {
      console.warn('Failed to sync classification files:', classificationError.message);
    }
    
    res.json({ 
      success: true, 
      data: updatedSensor.data[0], 
      message: 'Sensor updated successfully' 
    });
  } catch (err) {
    console.error('Error updating sensor:', err);
    res.status(500).json({ 
      success: false, 
      error: err.message,
      message: 'Failed to update sensor'
    });
  }
}

/**
 * Update sensor value only (for real-time updates)
 */
export async function updateSensorValue(req, res) {
  try {
    const { id } = req.params;
    const { value } = req.body;
    
    if (!id) {
      return res.status(400).json({ 
        success: false, 
        error: 'Sensor ID is required' 
      });
    }
    
    if (value === undefined) {
      return res.status(400).json({ 
        success: false, 
        error: 'Value is required' 
      });
    }

    // Get existing sensor to validate value type
    const existing = await db.read(COLLECTION, { filter: { id } });
    if (existing.data.length === 0) {
      return res.status(404).json({ 
        success: false, 
        error: 'Sensor not found',
        message: `Sensor with ID ${id} does not exist`
      });
    }

    const sensor = existing.data[0];
    
    // Validate value type
    if (sensor.valueType === 'numeric' && typeof value !== 'number') {
      return res.status(400).json({
        success: false,
        error: 'Invalid value type',
        message: `Expected numeric value for sensor ${sensor.name}`
      });
    }
    
    if (sensor.valueType === 'boolean' && typeof value !== 'boolean') {
      return res.status(400).json({
        success: false,
        error: 'Invalid value type',
        message: `Expected boolean value for sensor ${sensor.name}`
      });
    }

    // Validate numeric range
    if (sensor.valueType === 'numeric') {
      if (sensor.minValue !== undefined && value < sensor.minValue) {
        return res.status(400).json({
          success: false,
          error: 'Value out of range',
          message: `Value ${value} is below minimum ${sensor.minValue}`
        });
      }
      if (sensor.maxValue !== undefined && value > sensor.maxValue) {
        return res.status(400).json({
          success: false,
          error: 'Value out of range',
          message: `Value ${value} is above maximum ${sensor.maxValue}`
        });
      }
    }

    const updateData = {
      value: value,
      lastUpdate: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const result = await db.update(COLLECTION, { id }, updateData);
    
    if (result.updatedCount === 0) {
      return res.status(404).json({ 
        success: false, 
        error: 'Sensor not found or no changes made' 
      });
    }

    res.json({ 
      success: true, 
      data: { value, lastUpdate: updateData.lastUpdate }, 
      message: 'Sensor value updated successfully' 
    });
  } catch (err) {
    console.error('Error updating sensor value:', err);
    res.status(500).json({ 
      success: false, 
      error: err.message,
      message: 'Failed to update sensor value'
    });
  }
}

/**
 * Delete a sensor by ID
 */
export async function deleteSensor(req, res) {
  try {
    const { id } = req.params;
    
    if (!id) {
      return res.status(400).json({ 
        success: false, 
        error: 'Sensor ID is required' 
      });
    }

    // Read sensor first to know its pointName for cascading delete
    const existing = await db.read(COLLECTION, { filter: { id } });
    const sensorToDelete = existing?.data?.[0];
    const result = await db.delete(COLLECTION, { id });
    
    if (result.deletedCount === 0) {
      return res.status(404).json({ 
        success: false, 
        error: 'Sensor not found',
        message: `Sensor with ID ${id} does not exist`
      });
    }

    
    // NOTE: Deleting a catalog sensor should NOT delete placed sensors
    // Catalog sensors are templates, placed sensors are instances on the map
    // Users should be able to delete templates without affecting placed instances

    res.json({ 
      success: true, 
      data: { deletedCount: result.deletedCount }, 
      message: 'Sensor deleted successfully' 
    });
  } catch (err) {
    console.error('Error deleting sensor:', err);
    res.status(500).json({ 
      success: false, 
      error: err.message,
      message: 'Failed to delete sensor'
    });
  }
}

/**
 * Delete multiple sensors
 */
export async function deleteMultipleSensors(req, res) {
  try {
    const { sensorIds } = req.body;
    
    if (!sensorIds || !Array.isArray(sensorIds) || sensorIds.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Sensor IDs array is required',
        message: 'Provide an array of sensor IDs to delete'
      });
    }

    const results = [];
    let totalDeleted = 0;
    let totalPlacedDeleted = 0;
    
    for (const id of sensorIds) {
      try {
        // Read sensor to get pointName
        const existing = await db.read(COLLECTION, { filter: { id } });
        const sensor = existing?.data?.[0];
        const result = await db.delete(COLLECTION, { id });
        results.push({ 
          id, 
          success: result.deletedCount > 0, 
          deletedCount: result.deletedCount 
        });
        totalDeleted += result.deletedCount;
        
        // Cascade delete placed sensors by pointName
        if (result.deletedCount > 0) {
          try {
            if (sensor && sensor.pointName) {
              const r = await db.delete('placedSensors', { pointName: sensor.pointName });
              const d = r?.deletedCount || 0;
              totalPlacedDeleted += d;
              if (d > 0) console.log(`Deleted ${d} placed sensors for pointName ${sensor.pointName}`);
            }
          } catch (e) {
            console.warn('Failed cascading delete of placed sensors for sensor:', id, e.message);
          }
        }
      } catch (error) {
        results.push({ 
          id, 
          success: false, 
          error: error.message 
        });
      }
    }
    
    const successful = results.filter(r => r.success);
    const failed = results.filter(r => !r.success);

    res.json({
      success: failed.length === 0,
      data: {
        results,
        successful: successful.map(r => r.id),
        failed: failed.map(r => ({ id: r.id, error: r.error })),
        total: results.length,
        successCount: successful.length,
        failCount: failed.length,
        totalDeleted,
        totalPlacedDeleted
      },
      message: `${successful.length}/${results.length} sensors deleted successfully${totalPlacedDeleted ? `, and ${totalPlacedDeleted} placed sensors removed` : ''}`
    });
  } catch (err) {
    console.error('Error deleting multiple sensors:', err);
    res.status(500).json({ 
      success: false, 
      error: err.message,
      message: 'Failed to delete sensors'
    });
  }
}

/**
 * Get all user-created sensors
 */
export async function getUserCreatedSensors(req, res) {
  try {
    const { sortBy = 'createdAt', sortOrder = 'desc', page = 1, limit = 100 } = req.query;
    
    const result = await db.read(USER_SENSORS_COLLECTION, {
      sortBy,
      sortOrder,
      page: parseInt(page),
      limit: parseInt(limit),
    });
    
    res.json(result);
  } catch (err) {
    console.error('Error fetching user-created sensors:', err);
    res.status(500).json({ 
      success: false, 
      error: err.message,
      message: 'Failed to fetch user-created sensors'
    });
  }
}

/**
 * Get sensors by type
 */
export async function getSensorsByType(req, res) {
  try {
    const { type } = req.params;
    const { page = 1, limit = 50 } = req.query;
    
    if (!type) {
      return res.status(400).json({
        success: false,
        error: 'Sensor type is required'
      });
    }

    const result = await db.read(COLLECTION, {
      filter: { sensorType: type },
      page: parseInt(page),
      limit: parseInt(limit)
    });

    res.json({
      success: true,
      data: result.data,
      pagination: result.pagination,
      message: `Sensors of type '${type}' retrieved successfully`
    });
  } catch (err) {
    console.error('Error fetching sensors by type:', err);
    res.status(500).json({
      success: false,
      error: err.message,
      message: 'Failed to fetch sensors by type'
    });
  }
}

/**
 * Get sensor statistics
 */
export async function getSensorStatistics(req, res) {
  try {
    const result = await db.read(COLLECTION, { limit: 1000 }); // Get all sensors
    const sensors = result.data;
    
    const stats = {
      total: sensors.length,
      byType: {},
      byDriverType: {},
      byValueType: {},
      canBeSet: 0,
      hasTimeSlots: 0,
      byDataType: {},
      byResetPeriod: {},
      byAccumulationRate: {}
    };
    
    sensors.forEach(sensor => {
      // Count by sensor type
      stats.byType[sensor.sensorType] = (stats.byType[sensor.sensorType] || 0) + 1;
      
      // Count by driver type
      stats.byDriverType[sensor.driverType] = (stats.byDriverType[sensor.driverType] || 0) + 1;
      
      // Count by value type
      stats.byValueType[sensor.valueType] = (stats.byValueType[sensor.valueType] || 0) + 1;
      
      // Count by data type
      stats.byDataType[sensor.dataType] = (stats.byDataType[sensor.dataType] || 0) + 1;
      
      // Count by reset period
      stats.byResetPeriod[sensor.resetPeriod] = (stats.byResetPeriod[sensor.resetPeriod] || 0) + 1;
      
      // Count by accumulation rate
      stats.byAccumulationRate[sensor.accumulationRate] = (stats.byAccumulationRate[sensor.accumulationRate] || 0) + 1;
      
      // Count capabilities
      if (sensor.canBeSet) stats.canBeSet++;
      if (sensor.hasTimeSlots) stats.hasTimeSlots++;
    });
    
    res.json({
      success: true,
      data: stats,
      message: 'Sensor statistics retrieved successfully'
    });
  } catch (err) {
    console.error('Error getting sensor statistics:', err);
    res.status(500).json({
      success: false,
      error: err.message,
      message: 'Failed to get sensor statistics'
    });
  }
}

/**
 * Export sensors in various formats
 */
export async function exportSensors(req, res) {
  try {
    const { format = 'json', sensorType, driverType } = req.query;
    
    let filter = {};
    if (sensorType) filter.sensorType = sensorType;
    if (driverType) filter.driverType = driverType;
    
    const result = await db.read(COLLECTION, {
      filter: Object.keys(filter).length > 0 ? filter : undefined,
      limit: 10000 // Large limit for export
    });
    
    const sensors = result.data;
    
    if (format === 'json') {
      res.setHeader('Content-Disposition', 'attachment; filename=sensors.json');
      res.setHeader('Content-Type', 'application/json');
      res.json(sensors);
    } else if (format === 'csv') {
      // Convert to CSV format
      const csvHeader = 'id,name,sensorType,pointName,valueType,unit,driverType,frequency,canBeSet,hasTimeSlots,dataType,resetPeriod\n';
      const csvRows = sensors.map(sensor => 
        `${sensor.id},${sensor.name},${sensor.sensorType},${sensor.pointName},${sensor.valueType},${sensor.unit},${sensor.driverType},${sensor.frequency},${sensor.canBeSet},${sensor.hasTimeSlots},${sensor.dataType},${sensor.resetPeriod}`
      ).join('\n');
      
      res.setHeader('Content-Disposition', 'attachment; filename=sensors.csv');
      res.setHeader('Content-Type', 'text/csv');
      res.send(csvHeader + csvRows);
    } else {
      return res.status(400).json({
        success: false,
        error: 'Unsupported format',
        message: 'Supported formats: json, csv'
      });
    }
  } catch (err) {
    console.error('Error exporting sensors:', err);
    res.status(500).json({
      success: false,
      error: err.message,
      message: 'Failed to export sensors'
    });
  }
}

/**
 * Import sensors from file/data
 */
export async function importSensors(req, res) {
  try {
    const { sensors, options = {} } = req.body;
    
    if (!sensors || !Array.isArray(sensors)) {
      return res.status(400).json({
        success: false,
        error: 'Sensors array is required',
        message: 'Provide an array of sensor objects to import'
      });
    }
    
    const results = {
      imported: [],
      skipped: [],
      errors: [],
      total: sensors.length
    };
    
    for (let i = 0; i < sensors.length; i++) {
      const sensorData = sensors[i];
      
      try {
        // Validate sensor data
        const validation = validateSensorData(sensorData);
        if (!validation.isValid) {
          results.errors.push({
            index: i,
            sensor: sensorData,
            errors: validation.errors
          });
          continue;
        }
        
        // Check if sensor with same pointName exists
        const existing = await db.read(COLLECTION, { 
          filter: { pointName: sensorData.pointName } 
        });
        
        if (existing.data.length > 0) {
          if (options.skipDuplicates) {
            results.skipped.push({
              index: i,
              sensor: sensorData,
              reason: 'Point name already exists'
            });
            continue;
          } else if (options.overwrite) {
            // Update existing sensor
            const sanitizedData = sanitizeSensorData(sensorData);
            await db.update(COLLECTION, 
              { pointName: sensorData.pointName }, 
              sanitizedData
            );
            results.imported.push({
              index: i,
              sensor: sanitizedData,
              action: 'updated'
            });
            continue;
          } else {
            results.errors.push({
              index: i,
              sensor: sensorData,
              errors: ['Point name already exists']
            });
            continue;
          }
        }
        
        // Create new sensor
        const sanitizedData = sanitizeSensorData(sensorData);
        const created = await db.create(COLLECTION, sanitizedData);
        
        results.imported.push({
          index: i,
          sensor: created,
          action: 'created'
        });
        
      } catch (error) {
        results.errors.push({
          index: i,
          sensor: sensorData,
          errors: [error.message]
        });
      }
    }
    
    res.json({
      success: results.errors.length === 0,
      data: results,
      message: `Import completed: ${results.imported.length} imported, ${results.skipped.length} skipped, ${results.errors.length} errors`
    });
  } catch (err) {
    console.error('Error importing sensors:', err);
    res.status(500).json({
      success: false,
      error: err.message,
      message: 'Failed to import sensors'
    });
  }
}

/**
 * Add sensor to frontend sensors.json file
 */
export async function addToFrontendJson(req, res) {
  try {
    const sensorData = req.body;
    console.log('💾 Adding sensor to frontend sensors.json:', sensorData.name);
    
    // Import fs
    const fs = await import('fs/promises');
    
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    
    // Path to frontend sensors.json - using absolute path
    const frontendSensorsPath = path.resolve(__dirname, '../../../../iot-simulator-web/jsonFiles/sensors.json');
    console.log('📁 Frontend sensors path:', frontendSensorsPath);
    
    // Read existing sensors
    let existingSensors = [];
    try {
      const data = await fs.readFile(frontendSensorsPath, 'utf8');
      existingSensors = JSON.parse(data);
    } catch (error) {
      console.log('📄 Frontend sensors.json not found, starting with empty array');
      existingSensors = [];
    }
    
    // Add the new sensor
    existingSensors.push(sensorData);
    
    // Ensure directory exists
    const dir = path.dirname(frontendSensorsPath);
    await fs.mkdir(dir, { recursive: true });
    
    // Write back to file
    await fs.writeFile(frontendSensorsPath, JSON.stringify(existingSensors, null, 2), 'utf8');
    
    console.log(`✅ Successfully added sensor to frontend JSON. Total sensors: ${existingSensors.length}`);
    res.json({
      success: true,
      message: 'Sensor added to frontend JSON successfully',
      sensor: sensorData,
      totalSensors: existingSensors.length
    });
  } catch (error) {
    console.error('❌ Error adding sensor to frontend JSON:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to add sensor to frontend JSON',
      message: error.message
    });
  }
}
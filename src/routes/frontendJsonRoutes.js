import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import { getSvcRoot } from '../utils/paths.js';

const router = express.Router();
// Path to the frontend sensors.json file (relative to service root)
const FRONTEND_SENSORS_PATH = path.resolve(getSvcRoot(), '..', 'iot-simulator-web', 'jsonFiles', 'sensors.json');

// GET /api/frontend-json/sensors - Get all sensors from frontend JSON
router.get('/sensors', async (req, res) => {
  try {
    console.log('📖 Reading frontend sensors from:', FRONTEND_SENSORS_PATH);
    
    // Check if file exists
    try {
      await fs.access(FRONTEND_SENSORS_PATH);
    } catch (error) {
      console.log('📄 Frontend sensors.json not found, creating empty array');
      return res.json([]);
    }

    const data = await fs.readFile(FRONTEND_SENSORS_PATH, 'utf8');
    const sensors = JSON.parse(data);
    
    console.log(`✅ Successfully read ${sensors.length} sensors from frontend JSON`);
    res.json(sensors);
  } catch (error) {
    console.error('❌ Error reading frontend sensors:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to read frontend sensors',
      message: error.message
    });
  }
});

// POST /api/frontend-json/sensors - Add a sensor to frontend JSON
router.post('/sensors', async (req, res) => {
  try {
    const newSensor = req.body;
    console.log('📝 Adding sensor to frontend JSON:', newSensor.name);
    
    // Read existing sensors
    let existingSensors = [];
    try {
      const data = await fs.readFile(FRONTEND_SENSORS_PATH, 'utf8');
      existingSensors = JSON.parse(data);
    } catch (error) {
      console.log('📄 Frontend sensors.json not found, starting with empty array');
      existingSensors = [];
    }
    
    // Add the new sensor
    existingSensors.push(newSensor);
    
    // Ensure directory exists
    const dir = path.dirname(FRONTEND_SENSORS_PATH);
    await fs.mkdir(dir, { recursive: true });
    
    // Write back to file
    await fs.writeFile(FRONTEND_SENSORS_PATH, JSON.stringify(existingSensors, null, 2), 'utf8');
    
    console.log(`✅ Successfully added sensor to frontend JSON. Total sensors: ${existingSensors.length}`);
    res.json({
      success: true,
      message: 'Sensor added to frontend JSON successfully',
      sensor: newSensor,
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
});

// PUT /api/frontend-json/sensors - Update entire sensors array in frontend JSON
router.put('/sensors', async (req, res) => {
  try {
    const sensors = req.body;
    console.log(`📝 Updating frontend JSON with ${sensors.length} sensors`);
    
    // Ensure directory exists
    const dir = path.dirname(FRONTEND_SENSORS_PATH);
    await fs.mkdir(dir, { recursive: true });
    
    // Write to file
    await fs.writeFile(FRONTEND_SENSORS_PATH, JSON.stringify(sensors, null, 2), 'utf8');
    
    console.log(`✅ Successfully updated frontend JSON with ${sensors.length} sensors`);
    res.json({
      success: true,
      message: 'Frontend sensors JSON updated successfully',
      totalSensors: sensors.length
    });
  } catch (error) {
    console.error('❌ Error updating frontend sensors JSON:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update frontend sensors JSON',
      message: error.message
    });
  }
});

// DELETE /api/frontend-json/sensors/:id - Remove a sensor from frontend JSON
router.delete('/sensors/:id', async (req, res) => {
  try {
    const sensorId = req.params.id;
    console.log('🗑️ Removing sensor from frontend JSON:', sensorId);
    
    // Read existing sensors
    let existingSensors = [];
    try {
      const data = await fs.readFile(FRONTEND_SENSORS_PATH, 'utf8');
      existingSensors = JSON.parse(data);
    } catch (error) {
      console.log('📄 Frontend sensors.json not found');
      return res.status(404).json({
        success: false,
        error: 'Frontend sensors file not found'
      });
    }
    
    // Filter out the sensor
    const filteredSensors = existingSensors.filter(sensor => sensor.id !== sensorId);
    
    if (filteredSensors.length === existingSensors.length) {
      return res.status(404).json({
        success: false,
        error: 'Sensor not found in frontend JSON'
      });
    }
    
    // Write back to file
    await fs.writeFile(FRONTEND_SENSORS_PATH, JSON.stringify(filteredSensors, null, 2), 'utf8');
    
    console.log(`✅ Successfully removed sensor from frontend JSON. Remaining sensors: ${filteredSensors.length}`);
    res.json({
      success: true,
      message: 'Sensor removed from frontend JSON successfully',
      totalSensors: filteredSensors.length
    });
  } catch (error) {
    console.error('❌ Error removing sensor from frontend JSON:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to remove sensor from frontend JSON',
      message: error.message
    });
  }
});

export default router;

// Controller for file-based operations on placedSensors.json
import fs from 'fs/promises';
import path from 'path';
import { getDataDir } from '../utils/paths.js';
// cache disabled for placed sensors persistence

const PLACED_SENSORS_FILE = path.join(getDataDir(), 'placedSensors.json');

/**
 * Get placed sensors directly from file
 */
export async function getPlacedSensorsFromFile(req, res) {
  try {
    console.log('🔍 DEBUG: Reading placed sensors from file:', PLACED_SENSORS_FILE);
    let data = [];
    
    try {
      const fileContent = await fs.readFile(PLACED_SENSORS_FILE, 'utf8');
      console.log('🔍 DEBUG: File content length:', fileContent.length);
      console.log('🔍 DEBUG: First 100 chars:', fileContent.substring(0, 100));
      
      data = JSON.parse(fileContent);
      console.log('🔍 DEBUG: Parsed data length:', Array.isArray(data) ? data.length : 'not array');
      
      if (!Array.isArray(data)) {
        console.log('🔍 DEBUG: Data is not array, setting to empty array');
        data = [];
      }
    } catch (error) {
      // File doesn't exist or is invalid, return empty array
      console.log('🔍 DEBUG: Error reading file:', error.message);
      console.log('No placed sensors file found or invalid content, returning empty array');
      data = [];
    }
    
    console.log('🔍 DEBUG: Returning data with length:', data.length);
    res.json(data);
  } catch (error) {
    console.error('Error reading placed sensors file:', error);
    res.status(500).json({
      success: false,
      error: error.message,
      message: 'Failed to read placed sensors file'
    });
  }
}

/**
 * Save placed sensors directly to file
 */
export async function savePlacedSensorsToFile(req, res) {
  try {
    const sensorsData = req.body;
    
    if (!Array.isArray(sensorsData)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid data format',
        message: 'Expected an array of sensor objects'
      });
    }
    
    // Ensure data directory exists
    const dataDir = path.dirname(PLACED_SENSORS_FILE);
    try {
      await fs.access(dataDir);
    } catch {
      await fs.mkdir(dataDir, { recursive: true });
    }
    
    // Write to file
    await fs.writeFile(PLACED_SENSORS_FILE, JSON.stringify(sensorsData, null, 2), 'utf8');

    console.log(`✅ Saved ${sensorsData.length} placed sensors to file`);

    res.json({
      success: true,
      message: 'Placed sensors saved to file successfully',
      count: sensorsData.length,
      cacheCount: 0
    });
  } catch (error) {
    console.error('Error saving placed sensors to file:', error);
    res.status(500).json({
      success: false,
      error: error.message,
      message: 'Failed to save placed sensors to file'
    });
  }
}
// DEBUG: Added logging

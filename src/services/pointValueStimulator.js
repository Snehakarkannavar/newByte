// Service: Point Value Stimulator (stub)
// Implementations will go here for stimulating point values.

/**
 * Empty method placeholder for stimulating a point value.
 * @param {string} pointName - Identifier of the point/sensor.
 * @param {object} options - Optional parameters for stimulation.
 */
import cache from './cacheService.js';
import { lastValueKey } from './pointSimulatorUtils.js';
export { default as numericValueSimulator } from '../helper/numericValueSimulator.js';
export { default as booleanValueSimulator } from '../helper/booleanValueSimulator.js';
export { default as stringValueSimulator } from '../helper/stringValueSimulator.js';
import numericValueSimulator from '../helper/numericValueSimulator.js';
import booleanValueSimulator from '../helper/booleanValueSimulator.js';
import stringValueSimulator from '../helper/stringValueSimulator.js';
import protocolManager from '../protocols/ProtocolManager.js';

// Strategy map for simulators by valueType
const simulators = Object.freeze({
  numeric: numericValueSimulator,
  boolean: booleanValueSimulator,
  string: stringValueSimulator,
});
 

// Simulators are now split into separate files and imported above.

// MQTT Publishing Function for Real-time Values
async function publishSensorValueToMQTT(sensorConfig, value) {
  try {
    const mqtt = protocolManager.getMqtt();
    if (!mqtt || !mqtt.connected) {
      console.warn('MQTT not connected, skipping value publish');
      return;
    }

    // Get folder path from cache
    const folderPaths = cache.get('folderPaths') || {};
    const folderPath = folderPaths[sensorConfig.folderId] || '/';
    
    // Create MQTT topic with config -> folder -> sensor structure
    const cleanFolderPath = folderPath.replace(/^\/+/, '').replace(/\s+/g, '_') || 'root';
    const topic = `config/${cleanFolderPath}/${sensorConfig.pointName}`;
    
    // Publish just the value directly (not JSON)
    const payload = value;
    
    // Publish to MQTT
    await mqtt.publishTopic(topic, payload.toString(), {
      qos: 1,
      retain: true
    });
    
    console.log(`📡 Published sensor value to MQTT: ${topic} = ${value}`);
    
  } catch (error) {
    console.error('❌ Failed to publish sensor value to MQTT:', error);
  }
}

/**
 * Stimulate a point value by pointId using cached PointConfig: `PointConfig:{id}`
 * Returns { value, timestamp }
 */
export async function stimulatePointValue(pointId) {
  if (!pointId) throw new Error('stimulatePointValue: pointId is required');
  const cfg = cache.getItem('PointConfig',pointId);
  if (!cfg) throw new Error(`stimulatePointValue: PointConfig not found for id ${pointId}`);

  // If an overwrittenValue is set, return it immediately (highest precedence)
  if (cfg.overwrittenValue !== undefined && cfg.overwrittenValue !== null) {
    const value = cfg.overwrittenValue;
    try {
      cache.set(lastValueKey(cfg.id), value);
      protocolManager.publishData({
        id: cfg.id,
        pointName: cfg.pointName,
        folderId: cfg.folderId,
      }, value);
    } catch (_) {}
    return { value, timestamp: new Date().toISOString() };
  }

  // If sensor is overridden, publish the current value as-is and skip simulation
  if (cfg.isOverridden && cfg.currentValue !== undefined) {
    try {
      // Publish the fixed override value
      protocolManager.publishData({
        id: cfg.id,
        pointName: cfg.pointName,
        folderId: cfg.folderId,
      }, cfg.currentValue);
    } catch (_) {}
    return { value: cfg.currentValue, timestamp: new Date().toISOString() };
  }

  // Pick simulator via Strategy map; default to numeric
  const simulator = simulators[cfg.valueType] ?? numericValueSimulator;
  const value = simulator(cfg);

  // Save last value for continuity
  try { 
    cache.set(lastValueKey(cfg.id), value);

    // protocol manger publish 
    protocolManager.publishData(cfg, value);
   } catch (_) {}

  return { value, timestamp: new Date().toISOString() };
}

export default {
  stimulatePointValue,
  numericValueSimulator,
  booleanValueSimulator,
  stringValueSimulator,
};


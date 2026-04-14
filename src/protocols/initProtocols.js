// src/protocols/initProtocols.js
// Initializes the registered protocols (MQTT and OPC UA) using the ProtocolManager singleton

import protocolManager from './ProtocolManager.js';
import mqttStatusBridge from './status/MqttStatusBridge.js';

// Optional overrides example:
// initProtocols({
//   mqtt: { url: 'mqtt://test.mosquitto.org:1883' },
//   opcua: { port: 4840, resourcePath: '/UA/IOTSim' }
// })
export async function initProtocols(overrides = {}) {
  const configs = {
    mqtt: {
      url: process.env.MQTT_BROKER_URL || 'mqtt://localhost:1883',
      username: process.env.MQTT_USERNAME,
      password: process.env.MQTT_PASSWORD,
      clientId: process.env.MQTT_CLIENT_ID,
      clean: true,
      keepalive: 60,
      reconnectPeriod: 2000,
      ...(overrides.mqtt || {})
    },
    opcua: {
      port: Number(process.env.OPCUA_PORT) || 4840,
      resourcePath: process.env.OPCUA_RESOURCE_PATH || '/UA/IOTSim',
      // Security configuration (server auto-creates certificates when not provided)
      allowAnonymous: (process.env.OPCUA_ALLOW_ANONYMOUS || 'true').toLowerCase() !== 'false',
      securityPolicies: (process.env.OPCUA_SECURITY_POLICIES || 'Basic256Sha256')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean),
      securityModes: (process.env.OPCUA_SECURITY_MODES || 'SignAndEncrypt')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean),
      ...(overrides.opcua || {})
    }
  };

  await protocolManager.initAll(configs);
  // Start generic status bridges after protocols are initialized
  try { mqttStatusBridge.start(); } catch {}
  return configs;
}

export default initProtocols;

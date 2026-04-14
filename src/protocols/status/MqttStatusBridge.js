// src/protocols/status/MqttStatusBridge.js
// Generic bridge to publish MQTT connection lifecycle over WebSockets
// Emits on id = 'mqtt:status' so web UI (Navbar, etc.) can subscribe uniformly

import wsProto from '../WebSocketProtocol.js';
import protocolManager from '../ProtocolManager.js';
import { logger } from '../../config/logger.js';

class MqttStatusBridge {
  constructor() {
    this.initialized = false;
    this.boundHandlers = false;
  }

  start() {
    if (this.initialized) return;
    const mqtt = protocolManager.getMqtt?.();
    if (!mqtt) {
      try { logger.warn('[MqttStatusBridge] MQTT protocol not found; skipping status bridge'); } catch {}
      return;
    }
    const client = mqtt.client;
    if (!client) {
      try { logger.warn('[MqttStatusBridge] MQTT client not yet created; skipping'); } catch {}
      return;
    }

    // Attach once
    if (this.boundHandlers) return;

    // Publish an initial snapshot so UI doesn't stay red until first event
    try {
      const initial = { connected: Boolean(mqtt.connected || client.connected), ts: Date.now() };
      wsProto.publishToId('mqtt:status', initial);
    } catch (e) {
      try { logger.error('[MqttStatusBridge] failed to publish initial status', { error: e?.message }); } catch {}
    }

    client.on('connect', () => {
      try {
        wsProto.publishToId('mqtt:status', { connected: true, ts: Date.now() });
      } catch (e) {
        try { logger.error('[MqttStatusBridge] failed to publish connect status', { error: e?.message }); } catch {}
      }
    });

    client.on('close', () => {
      try {
        wsProto.publishToId('mqtt:status', { connected: false, reason: 'close', ts: Date.now() });
      } catch (e) {
        try { logger.error('[MqttStatusBridge] failed to publish close status', { error: e?.message }); } catch {}
      }
    });

    client.on('end', () => {
      try {
        wsProto.publishToId('mqtt:status', { connected: false, reason: 'end', ts: Date.now() });
      } catch (e) {
        try { logger.error('[MqttStatusBridge] failed to publish end status', { error: e?.message }); } catch {}
      }
    });

    client.on('reconnect', () => {
      try {
        wsProto.publishToId('mqtt:status', { reconnecting: true, connected: false, ts: Date.now() });
      } catch (e) {
        try { logger.error('[MqttStatusBridge] failed to publish reconnect status', { error: e?.message }); } catch {}
      }
    });

    // Also forward 'offline' and 'error' for completeness
    client.on('offline', () => {
      try {
        wsProto.publishToId('mqtt:status', { connected: false, reason: 'offline', ts: Date.now() });
      } catch (e) {
        try { logger.error('[MqttStatusBridge] failed to publish offline status', { error: e?.message }); } catch {}
      }
    });
    client.on('error', (err) => {
      try {
        wsProto.publishToId('mqtt:status', { connected: false, reason: 'error', message: err?.message, ts: Date.now() });
      } catch (e) {
        try { logger.error('[MqttStatusBridge] failed to publish error status', { error: e?.message }); } catch {}
      }
    });

    this.boundHandlers = true;
    this.initialized = true;
    try { logger.info('[MqttStatusBridge] initialized'); } catch {}
  }
}

const bridge = new MqttStatusBridge();
export default bridge;

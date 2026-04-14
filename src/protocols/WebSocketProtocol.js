// src/protocols/WebSocketProtocol.js
// Lightweight WebSocket server with subscription per pointId and publish helpers
// Usage: import wsProto from './WebSocketProtocol.js'; wsProto.start({ port: 8080 })



/* 
one socket  -> point 
 many sockets  -> point 
*/
import { WebSocketServer } from 'ws';
import cache from '../services/cacheService.js';
import { lastValueKey } from '../services/pointSimulatorUtils.js';
import { logger } from '../config/logger.js';
import protocolManager from './ProtocolManager.js';

export class WebSocketProtocol {
  constructor() {
    this.wss = null; // WebSocketServer instance
    // Map<pointId, Set<WebSocket>>
    this.subscriptions = new Map();
    // Default topic template used to extract pointId from MQTT topics
    this.mqttTopicTemplate = process.env.MQTT_TOPIC_TEMPLATE || 'sensors/{id}/data';
    // Internal flags for global MQTT bridge
    this._globalMqttBridged = false;
    this._globalBridgeRetry = null;
  }

  start({ port, server } = {}) {
    logger.info('[WebSocketProtocol.start] initializing', { hasServer: !!server, port });
    if (this.wss) return this.wss; // already started
    if (server) {
      // Attach to the existing HTTP(S) server and serve WS under a fixed path '/ws'
      this.wss = new WebSocketServer({ server, path: '/ws' });
      logger.info('🔌 WebSocket attached to existing server');
    } else {
      const p = port ?? 8080;
      this.wss = new WebSocketServer({ port: p, path: '/ws' });
      logger.info(`🔌 WebSocket listening on ws://localhost:${p}/ws`);
    }

    this.wss.on('connection', (ws) => {
      logger.info('[WebSocketProtocol] new client connected');
      ws.on('message', (msg) => this.#handleWsMessage(ws, msg));
      ws.on('close', () => this.#removeClientFromAll(ws));
    });

    return this.wss;
  }

  // Alternate explicit helper
  startWithServer(server) {
    logger.info('[WebSocketProtocol.startWithServer]');
    return this.start({ server });
  }

  // ======== Public API ========
  subscribeClient(ws, id) {
    if (!id) return;
    if(id == "#") {
      try {
        const mqtt = protocolManager.getMqtt();
        const tryBridge = () => {
          try {
            if (this._globalMqttBridged) return true;
            if (mqtt && typeof mqtt.isConnected === 'function' && mqtt.isConnected()) {
              mqtt.subscribeAll((topic, message, isGlobal) => {
                // Forward MQTT messages to WebSocket subscribers on global "#" channel
                this.publishToId("#", { topic, payload: message }, false);
              });
              this._globalMqttBridged = true;
              if (this._globalBridgeRetry) { clearInterval(this._globalBridgeRetry); this._globalBridgeRetry = null; }
              logger.info('[WebSocketProtocol] Bridged MQTT # to WebSocket');
              return true;
            }
            return false;
          } catch (e) {
            logger.warn('[WebSocketProtocol] Failed to bridge MQTT on attempt:', e?.message || e);
            return false;
          }
        };
        // Attempt immediately, then schedule retries if not yet connected
        const ok = tryBridge();
        if (!ok) {
          logger.warn('[WebSocketProtocol] MQTT not yet connected; scheduling bridge retry');
          if (!this._globalBridgeRetry) {
            this._globalBridgeRetry = setInterval(() => {
              tryBridge();
            }, 2000);
          }
        }
      } catch (err) {
        logger.warn('[WebSocketProtocol] Failed to subscribe to MQTT:', err.message);
      }
    }
    // Each pointId maintains its own Set<WebSocket> so multiple clients can subscribe
    if (!this.subscriptions.has(id)) this.subscriptions.set(id, new Set());
    this.subscriptions.get(id).add(ws);
  }

  unsubscribeClient(ws, id) {
    if (!id) return;
    const set = this.subscriptions.get(id);
    if (!set) return;
    set.delete(ws);
    // Cleanup the entry if no more subscribers for this id
    if (set.size === 0) this.subscriptions.delete(id);
  }

  
  // No longer required: publishing is centralized in ProtocolManager.publishToId
  publishToId(id, payload, isGlobal = false) {
    const clients = this.subscriptions.get(id);
    if (!clients || clients.size === 0) return;
    const msg = JSON.stringify({ id, payload, ts: Date.now() });
    for (const client of Array.from(clients)) {
      if (client.readyState === 1) {
        try { client.send(msg); } catch (err) { logger.error('[WebSocketProtocol.publishToId] send failed', { id, error: err?.message }); }
      }
    }
  }

  // Bridge helper: forward an MQTT message to WS subscribers
  // Maps MQTT topic to sensor ID using database lookup
  // forwardFromMqtt(topic, normalizedPayload) {
  //   logger.info('[WebSocketProtocol.forwardFromMqtt] start', { topic });
  //   // For your structure: topic = "folderPath/pointName", need to find matching sensor ID
  //   const id = this.findSensorIdByTopic(topic);
  //   if (!id) return;
  //   const payload = normalizedPayload?.type === 'json' ? normalizedPayload.data : normalizedPayload?.data ?? normalizedPayload;
  //   // Update cache so new WS subscribers get the latest value snapshot
  //   try { cache.set(lastValueKey(id), payload); } catch (_) {}
  //   // Broadcast to current subscribers
  //   protocolManager.publishToId(id, payload);
  //   // Additionally, broadcast the raw MQTT message on a global channel '#'
  //   try {
  //     protocolManager.publishToId('#', { topic, payload: normalizedPayload, ts: Date.now() });
  //   } catch (_) {}
  // }

  // Find sensor ID by matching MQTT topic to sensor ord field
  findSensorIdByTopic(topic) {
    logger.info('[WebSocketProtocol.findSensorIdByTopic] start', { topic });
    try {
      if (!topic) return null;
      // Normalize topic
      const norm = String(topic).replace(/\\+/g, '/').replace(/\/+/, '/');
      const noLead = norm.startsWith('/') ? norm.slice(1) : norm;
      const parts = noLead.split('/').filter(Boolean);
      if (parts.length === 0) return null;
      const pointName = parts[parts.length - 1];
      const folderPath = parts.slice(0, -1).join('/'); // may be '' for root

      // Fast path: use pointName index to get id, then verify folder path via folderId
      const idFromIndex = cache.get(`PointConfigIndex:pointName:${pointName}`);
      if (idFromIndex) {
        const cfg = cache.getItem ? cache.getItem('PointConfig', idFromIndex) : null;
        if (cfg && cfg.id) {
          const folderPaths = cache.get('folderPaths') || {};
          const fp = cfg.folderId ? folderPaths[cfg.folderId] || '' : '';
          const expected = `${fp ? (fp.startsWith('/') ? fp.slice(1) : fp) : ''}`;
          const expectedPath = expected; // already without leading '/'
          if (expectedPath === folderPath) return cfg.id;
        }
      }

      // Fallback: scan all PointConfigs and match by computed topic
      const allCfgs = cache.listItems ? cache.listItems('PointConfig', 100000) : [];
      const folderPaths = cache.get('folderPaths') || {};
      for (const cfg of allCfgs) {
        const fp = cfg?.folderId ? folderPaths[cfg.folderId] || '' : '';
        const expectedNoLead = (fp ? (fp.startsWith('/') ? fp.slice(1) : fp) : '');
        const built = [expectedNoLead, cfg?.pointName].filter(Boolean).join('/');
        if (built === noLead) return cfg.id;
      }
      return null;
    } catch (e) {
      logger.error('[WebSocketProtocol.findSensorIdByTopic] error', { error: e?.message });
      // Fallback: try to extract ID from topic directly if it contains numeric ID
      const match = topic.match(/\/(\d+)$/);
      return match ? match[1] : null;
    }
  }

  // Legacy method - kept for backward compatibility
  extractIdFromTopic(topic, template = this.mqttTopicTemplate) {
    logger.info('[WebSocketProtocol.extractIdFromTopic] start', { topic, template });
    if (!topic || !template) return null;
    const tParts = template.split('/');
    const parts = topic.split('/');
    if (tParts.length !== parts.length) return null;
    let id = null;
    for (let i = 0; i < tParts.length; i++) {
      if (tParts[i] === '{id}') id = parts[i];
      else if (tParts[i] !== parts[i]) return null;
    }
    return id;
  }

  // ======== Internals ========
  #handleWsMessage(ws, msg) {
    try {
      const data = typeof msg === 'string' ? JSON.parse(msg) : JSON.parse(msg.toString());
      if (data.type === 'subscribe') {
        this.subscribeClient(ws, data.id);
        ws.send(JSON.stringify({ type: 'subscribed', id: data.id }));
        // Immediately push the last cached value (if available) so client doesn't wait
        try {
          const last = cache.get(lastValueKey(data.id));
          if (last !== undefined) {
            const snapshot = { id: data.id, payload: last, ts: Date.now() };
            if (ws.readyState === 1 /* WebSocket.OPEN */) {
              ws.send(JSON.stringify(snapshot));
            }
          }
        } catch (err) { logger.error('[WebSocketProtocol] error sending cached snapshot', { id: data.id, error: err?.message }); }
      } else if (data.type === 'unsubscribe') {
        this.unsubscribeClient(ws, data.id);
        ws.send(JSON.stringify({ type: 'unsubscribed', id: data.id }));
      } else if (data.type === 'publish') {
        // Handle MQTT publish from UI - forward to MQTT broker
        if (data.topic && data.payload !== undefined) {
          try {
            const mqtt = protocolManager.getMqtt();
            if (mqtt && mqtt.publishTopic) {
              mqtt.publishTopic(data.topic, data.payload, { qos: 0, retain: false });
            }
          } catch (err) {
            logger.error('[WebSocketProtocol] MQTT publish failed', { topic: data.topic, error: err?.message });
          }
        } else {
          protocolManager.publishToId(data.id, data.payload);
        }
      }
    } catch (e) {
      logger.error('[WebSocketProtocol.#handleWsMessage] malformed message or processing error', { error: e?.message });
    }
  }

  #removeClientFromAll(ws) {
    for (const clients of this.subscriptions.values()) clients.delete(ws);
  }
}

const wsProto = new WebSocketProtocol();
export default wsProto;

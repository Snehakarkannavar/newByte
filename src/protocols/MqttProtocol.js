// src/protocols/MqttProtocol.js
// Concrete implementation of Protocol for MQTT using the 'mqtt' npm package

import mqtt from 'mqtt';
import Protocol from './Protocol.js';
import wsProto from './WebSocketProtocol.js';
import { logger } from '../config/logger.js';
import cache from '../services/cacheService.js';

export default class MqttProtocol extends Protocol {
  constructor() {
    super('mqtt');
    this.client = null;
    this.options = {};
    this.subscriptions = new Map(); // topic -> callback
    this.connected = false;
    this.lastMessages = [];
    this.maxMessages = 200;
    // Track last seen payload per topic to log only on changes
    this._lastByTopic = new Map(); // topic -> stringified payload.data
  }

  // Convert arbitrary input into a JSON object for storage
  toJson(value) {
    if (value === null || value === undefined) return { type: 'null', data: null };
    if (typeof value === 'object') return { type: 'json', data: value };
    const s = value?.toString?.() ?? String(value);
    try {
      const parsed = JSON.parse(s);
      return { type: 'json', data: parsed };
    } catch {}
    const trimmed = s.trim();
    if (trimmed.startsWith('<') && trimmed.endsWith('>')) {
      return { type: 'xml', data: trimmed };
    }
    return { type: 'text', data: s };
  }

  // Connect to the MQTT broker
  async initConnection(config = {}) {
    const url = config.url || 'mqtt://localhost:1883';
    const clientId = config.clientId || `iot-sim-${Math.random().toString(16).slice(2)}`;

    const options = {
      clientId,
      username: config.username,
      password: config.password,
      clean: config.clean ?? true,
      keepalive: config.keepalive ?? 60,
      reconnectPeriod: config.reconnectPeriod ?? 5000, // Increased reconnect period
      ...config.options,
    };

    this.options = { url, ...options };

    if (this.client) return this.client; // already connected/connecting

    this.client = mqtt.connect(url, options);

    await new Promise((resolve, reject) => {
      const onConnect = () => {
        // [status moved] Notify UI via WebSocket about MQTT connection status (handled by MqttStatusBridge)
        // try { wsProto.publishToId('mqtt:status', { connected: true, ts: Date.now() }); } catch {}
        this.connected = true;
        // Cache + publish unified status key for UI consumers
        try {
          const status = { connected: true, ts: Date.now(), url };
          try { cache.set('mqtt_connection', status); } catch {}
          try { wsProto.publishToId('mqtt_connection', status); } catch {}
          try { wsProto.publishToId('mqtt:status', status); } catch {}
        } catch {}
        try { logger.info(`✅ MQTT connected: ${url} (clientId=${clientId})`); } catch {}
        // Auto-subscribe to all topics so messages are captured for Explorer/UI
        try {
          this.client.subscribe('#', { qos: 0 }, (err) => {
            if (err) {
              try { logger.warn(`⚠️ MQTT auto-subscribe to '#' failed: ${err.message || err}`); } catch {}
            } else {
              try { logger.info("🔔 MQTT auto-subscribed to '#'"); } catch {}
              this.subscriptions.set('#', () => {});
            }
          });
        } catch {}
        cleanup();
        resolve();
      };
      const onError = (err) => {
        try { logger.error(`❌ MQTT connection error to ${url}: ${err?.message || err}`); } catch {}
        cleanup();
        reject(err);
      };
      const cleanup = () => {
        this.client.off('connect', onConnect);
        this.client.off('error', onError);
      };
      this.client.on('connect', onConnect);
      this.client.on('error', onError);
    });

    // Global message dispatcher
    this.client.on('message', (topic, payload) => {
      const raw = payload?.toString?.() ?? String(payload);
      const normalized = this.toJson(raw);
      const topicNorm = String(topic || '')
        .replace(/\\+/g, '/')
        .replace(/\/{2,}/g, '/')
        .replace(/^\/+/, '');
      const message = {
        topic: topicNorm,
        payload: normalized,
        timestamp: new Date().toISOString(),
      };
      this.lastMessages.unshift(message);
      if (this.lastMessages.length > this.maxMessages) this.lastMessages.pop();

      // Change-detection logging: log only when value actually changes for this topic
      try {
        const currentStr = (() => {
          try { return JSON.stringify(normalized?.data); } catch { return String(normalized?.data); }
        })();
        const prevStr = this._lastByTopic.get(topic);
        if (prevStr !== currentStr) {
          this._lastByTopic.set(topic, currentStr);
          console.log('[MQTT] Value changed', { topic, type: normalized?.type, data: normalized?.data });
        }
      } catch {}

      const cb = this.subscriptions.get(topicNorm) || this.subscriptions.get(topic);
      if (cb) {
        try { cb(message); } catch {}
      }

      // Bridge inbound MQTT messages to WebSocket subscribers (based on topic template)
      // try {
      //   wsProto.forwardFromMqtt(topic, normalized);
      // } catch {}
    });

    this.client.on('close', () => {
      this.connected = false;
      try {
        const status = { connected: false, reason: 'close', ts: Date.now(), url: this.options?.url };
        try { cache.set('mqtt_connection', status); } catch {}
        try { wsProto.publishToId('mqtt_connection', status); } catch {}
        try { wsProto.publishToId('mqtt:status', status); } catch {}
      } catch {}
      try { logger.warn('🔌 MQTT connection closed'); } catch {}
    });
    this.client.on('end', () => {
      this.connected = false;
      try {
        const status = { connected: false, reason: 'end', ts: Date.now(), url: this.options?.url };
        try { cache.set('mqtt_connection', status); } catch {}
        try { wsProto.publishToId('mqtt_connection', status); } catch {}
        try { wsProto.publishToId('mqtt:status', status); } catch {}
      } catch {}
      try { logger.warn('🛑 MQTT client ended'); } catch {}
    });
    this.client.on('reconnect', () => {
      try {
        const status = { reconnecting: true, connected: false, ts: Date.now(), url: this.options?.url };
        try { cache.set('mqtt_connection', status); } catch {}
        try { wsProto.publishToId('mqtt_connection', status); } catch {}
        try { wsProto.publishToId('mqtt:status', status); } catch {}
      } catch {}
      try { logger.info('♻️ MQTT reconnecting...'); } catch {}
      /* keep state, will flip on connect */
      // Ensure subscription will be restored when connection is up
      try {
        this.client.subscribe('#', { qos: 0 }, () => {});
        this.subscriptions.set('#', () => {});
      } catch {}
    });

    return this.client;
  }

  // Publish value to topic derived from pointConfig.pointOrd
  async publish(pointConfig, value) {
    if (!this.client) throw new Error('MQTT not connected');
    const folderPaths = cache.get('folderPaths');
    const folderPath = folderPaths[pointConfig.folderId];
     
    // Build topic from folderPath and pointName and normalize
    let topic = `${folderPath || ''}/${pointConfig.pointName || ''}`;
    topic = String(topic)
      .replace(/\\+/g, '/')
      .replace(/\/{2,}/g, '/')
      .replace(/^\/+/, '');
    // const topic = typeof pointConfig === 'string' ? pointConfig : pointConfig?.pointOrd;
    if (!topic) throw new Error('pointConfig.pointOrd (or string topic) is required');

    const payload = typeof value === 'string' ? value : JSON.stringify(value);
    await new Promise((resolve, reject) => {
      this.client.publish(topic, payload, { qos: 0, retain: true }, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
  }

  // Publish to an arbitrary topic with options
  async publishTopic(topic, data, options = {}) {
    if (!this.client) throw new Error('MQTT not connected');
    if (!topic) throw new Error('topic is required');
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    const { qos = 0, retain = true } = options;
    await new Promise((resolve, reject) => {
      this.client.publish(topic, payload, { qos, retain }, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
  }

  // Subscribe to topic derived from pointId (or pointConfig.pointOrd)
  async subscribe(pointId, callback) {
    if (!this.client) throw new Error('MQTT not connected');
    const topic = typeof pointId === 'string' ? pointId : pointId?.pointOrd;
    if (!topic) throw new Error('pointId (string) or pointConfig.pointOrd is required');

    await new Promise((resolve, reject) => {
      this.client.subscribe(topic, { qos: 0 }, (err) => {
        if (err) return reject(err);
        this.subscriptions.set(topic, typeof callback === 'function' ? callback : () => {});
        resolve();
      });
    });
  }
   
  // Subscribe to all topics (#) - only allow one global subscription
  async subscribeAll(callback) {
    if (!this.client) throw new Error('MQTT not connected');
    
    // Prevent multiple subscriptions to '#'
    if (this.subscriptions.has('#')) {
      return; // Already subscribed to all topics
    }
    
    await this.client.subscribe('#');
    this.subscriptions.set('#', callback);
    
    // Only add one message handler for global subscription
    if (!this._globalMessageHandler) {
      this._globalMessageHandler = (topic, message) => {
        const globalCallback = this.subscriptions.get('#');
        if (globalCallback) {
          try {
            // message is a Buffer; convert to UTF-8 string
            const text = (message && typeof message.toString === 'function') ? message.toString('utf8') : String(message);
            // Try to parse JSON; if it fails, use the raw string
            let normalized = text;
            try {
              normalized = JSON.parse(text);
            } catch (_) {
              // keep as string
            }
            globalCallback(topic, normalized, true);
          } catch (_) {
            // Fallback to raw payload on error
            globalCallback(topic, message, true);
          }
        }
      };
      this.client.on('message', this._globalMessageHandler);
    }
  }

  async unSubscribeAll() {
    if (!this.client) throw new Error('MQTT not connected');
    await this.client.unsubscribe('#');
    this.subscriptions.delete('#');
    if (this._globalMessageHandler) {
      this.client.removeListener('message', this._globalMessageHandler);
      this._globalMessageHandler = null;
    }
  }



  // Unsubscribe from a specific topic
  async unsubscribe(topic) {
    if (!this.client) throw new Error('MQTT not connected');
    const t = typeof topic === 'string' ? topic : topic?.pointOrd || topic;
    if (!t) throw new Error('topic is required');

    await new Promise((resolve, reject) => {
      try {
        this.client.unsubscribe(t, (err) => {
          if (err) return reject(err);
          this.subscriptions.delete(t);
          resolve();
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  // Disconnect from the broker
  async disconnect() {
    if (!this.client) return;
    const c = this.client;
    this.client = null;
    this.subscriptions.clear();
    this.connected = false;
    await new Promise((resolve) => c.end(true, {}, resolve));
  }

  // Expose connection status
  getStatus() {
    return {
      connected: this.connected,
      options: this.options,
      subscriptions: Array.from(this.subscriptions.keys()),
    };
  }

  // Simple boolean helper used by WebSocketProtocol to know if MQTT is ready
  isConnected() {
    return !!this.connected;
  }

  // Get recent MQTT messages
  getMessages(limit = 100) {
    const n = Math.max(0, Math.min(limit, this.maxMessages));
    return this.lastMessages.slice(0, n);
  }
}


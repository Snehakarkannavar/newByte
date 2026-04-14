import mqtt from 'mqtt';
import BaseProtocol from '../MqttProtocol.js';

export default class MqttDriver extends BaseProtocol {
  constructor() {
    super('mqtt');
    this.client = null;
    this.config = {};
    this.subscriptions = new Map(); // topic -> handler
    this.lastMessages = []; // { topic, payload(object), qos, retain, timestamp }
    this.maxMessages = 200;
  }

  // Convert arbitrary input into a JSON object for storage
  toJson(value) {
    if (value === null || value === undefined) return { type: 'null', data: null };
    if (typeof value === 'object') return { type: 'json', data: value };
    const s = value?.toString?.() ?? String(value);
    // Try JSON
    try {
      const parsed = JSON.parse(s);
      return { type: 'json', data: parsed };
    } catch {}
    // Heuristic: XML if starts with '<' and ends with '>'
    const trimmed = s.trim();
    if (trimmed.startsWith('<') && trimmed.endsWith('>')) {
      return { type: 'xml', data: trimmed };
    }
    return { type: 'text', data: s };
  }

  async init(config = {}) {
    this.config = {
      url: config.url || 'mqtt://localhost:1883',
      clientId: config.clientId || `iot-sim-${Math.random().toString(16).slice(2)}`,
      username: config.username,
      password: config.password,
      clean: config.clean ?? true,
      keepalive: config.keepalive ?? 60,
      reconnectPeriod: config.reconnectPeriod ?? 2000,
      ...config.options,
    };
    this.initialized = true;
    return this.config;
  }

  async connect() {
    if (!this.initialized) throw new Error('MqttDriver not initialized. Call init(config) first.');
    if (this.client) return this.client;

    const { url, ...opts } = this.config;
    this.client = mqtt.connect(url, opts);

    await new Promise((resolve, reject) => {
      const onConnect = () => {
        this.connected = true;
        cleanup();
        resolve();
      };
      const onError = (err) => {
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

    this.client.on('message', (topic, payload, packet) => {
      const raw = payload?.toString?.() ?? String(payload);
      const normalized = this.toJson(raw);
      const msg = {
        topic,
        payload: normalized,
        qos: packet?.qos ?? 0,
        retain: packet?.retain ?? false,
        timestamp: new Date().toISOString(),
      };
      this.lastMessages.unshift(msg);
      if (this.lastMessages.length > this.maxMessages) this.lastMessages.pop();

      const handler = this.subscriptions.get(topic);
      if (handler) {
        try { handler(msg); } catch {}
      }
    });

    return this.client;
  }

  async disconnect() {
    if (!this.client) return;
    await new Promise((resolve) => {
      this.client.end(true, {}, () => {
        this.connected = false;
        this.client = null;
        resolve();
      });
    });
  }

  async publish(pointConfig , payload) {
    if (!this.client) throw new Error('MQTT not connected');
     // todo: 
     
     // get the folder path from folders cache -> get folder path from pointConfig
     const folderPath = cache.get('folderPaths')[pointConfig.folderId];
     
    const topic = `${folderPath}/${pointConfig.name}`;
    const data = typeof payload === 'string' ? payload : JSON.stringify(payload);
    return new Promise((resolve, reject) => {
      this.client.publish(topic, data, { qos: 0, retain: true }, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
  }

  // Direct publish to a topic with configurable QoS/retain (used by API)
  async publishTopic(topic, payload, options = {}) {
    if (!this.client) throw new Error('MQTT not connected');
    if (!topic) throw new Error('topic is required');
    const data = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const qos = Number.isInteger(options.qos) ? options.qos : 0;
    const retain = options.retain ?? true;
    return new Promise((resolve, reject) => {
      this.client.publish(topic, data, { qos, retain }, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
  }

  async subscribe(topic, options = {}, handler) {
    if (!this.client) throw new Error('MQTT not connected');
    return new Promise((resolve, reject) => {
      this.client.subscribe(topic, { qos: options.qos ?? 0 }, (err, granted) => {
        if (err) return reject(err);
        if (handler) this.subscriptions.set(topic, handler);
        resolve(granted);
      });
    });
  }

  async unsubscribe(topic) {
    if (!this.client) throw new Error('MQTT not connected');
    return new Promise((resolve, reject) => {
      this.client.unsubscribe(topic, (err) => {
        if (err) return reject(err);
        this.subscriptions.delete(topic);
        resolve();
      });
    });
  }

  getStatus() {
    return {
      initialized: this.initialized,
      connected: this.connected,
      url: this.config?.url,
      clientId: this.config?.clientId,
      subscriptions: Array.from(this.subscriptions.keys()),
      lastMessages: this.lastMessages.slice(0, 20),
    };
  }
}

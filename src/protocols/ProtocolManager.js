// src/protocols/ProtocolManager.js
// Singleton manager to orchestrate multiple protocol implementations

import MqttProtocol from './MqttProtocol.js';
import OpcProtocol from './OpcProtocol.js';
import wsProto from './WebSocketProtocol.js';

export class ProtocolManager {
  constructor() {
    this.protocols = [];
  }

  // Add a protocol instance to the manager
  registerProtocol(protocol) {
    if (!protocol) return this;
    // avoid duplicates by constructor name
    const exists = this.protocols.some(p => p.constructor === protocol.constructor);
    if (!exists) this.protocols.push(protocol);
    return this;
  }

  // Retrieve a protocol by its name (e.g., 'mqtt', 'opcua') or constructor
  getProtocol(identifier) {
    if (!identifier) return undefined;
    if (typeof identifier === 'string') {
      return this.protocols.find(p => p.name === identifier);
    }
    return this.protocols.find(p => p instanceof identifier);
  }

  // Convenience getter for MQTT protocol instance
  getMqtt() {
    return this.getProtocol('mqtt');
  }

  // Initialize all protocols with their respective configs
  // configs: { [key: string]: any } keyed by protocol.name (e.g., 'mqtt', 'opcua')
  async initAll(configs = {}) {
    for (const p of this.protocols) {
      const cfg = configs[p.name] || configs[p.constructor.name] || {};
      if (typeof p.initConnection === 'function') {
        await p.initConnection(cfg);
      }
    }
  }

  // Publish the same data across all registered protocols
  async publishData(pointConfig, value) {
    for (const p of this.protocols) {
      if (typeof p.publish === 'function') {
        try {
          await p.publish(pointConfig, value);
        } catch (e) {
          try { console.warn(`ProtocolManager.publishData: failed to publish to ${p.name}:`, e?.message || e); } catch {}
        }
      }
    }

    // Also notify WebSocket subscribers for this point
    try {
      const pointId = pointConfig?.id || pointConfig?.pointId || pointConfig?.name || pointConfig?.ord;
      if (pointId) wsProto.publishToId(pointId, value);
    } catch { }
  }

  // Publish to WebSocket subscribers by id directly from ProtocolManager
  // Uses wsProto.subscriptions to find connected clients and sends a JSON message
  // publishToId(id, payload) {
  //   try { console.info('[ProtocolManager.publishToId] start', { id }); } catch {}
  //   try {
  //     const clients = wsProto?.subscriptions?.get?.(id);
  //     if (!clients || clients.size === 0) return;
  //     const msg = JSON.stringify({ id, payload, ts: Date.now() });
  //     for (const client of Array.from(clients)) {
  //       if (client?.readyState === 1 /* WebSocket.OPEN */) {
  //         try { client.send(msg); } catch (err) { try { console.error('[ProtocolManager.publishToId] send failed', { id, error: err?.message || String(err) }); } catch {} }
  //       }
  //     }
  //   } catch (_) { /* swallow */ }
  // }

  // Disconnect all protocols
  async disconnectAll() {
    for (const p of this.protocols) {
      if (typeof p.disconnect === 'function') {
        try {
          await p.disconnect();
        } catch { }
      }
    }
  }

}

// Create the singleton instance and pre-register MQTT and OPC UA protocols
const protocolManager = new ProtocolManager()
  .registerProtocol(new MqttProtocol())
  .registerProtocol(new OpcProtocol());

export default protocolManager;

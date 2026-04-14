// src/protocols/OpcProtocol.js
// OPC UA server-side implementation of Protocol using 'node-opcua'

import { OPCUAServer, Variant, DataType, SecurityPolicy, MessageSecurityMode } from 'node-opcua';
import Protocol from './Protocol.js';
import wsProto from './WebSocketProtocol.js';
import { logger } from '../config/logger.js';
import cache from '../services/cacheService.js';

function inferDataType(value) {
  const t = typeof value;
  if (t === 'number') return DataType.Double;
  if (t === 'boolean') return DataType.Boolean;
  if (t === 'string') return DataType.String;
  // Fallback to JSON string
  return DataType.String;
}

function dataTypeFromPointType(pointType, fallbackValue) {
  if (!pointType) return inferDataType(fallbackValue);
  switch (String(pointType).toLowerCase()) {
    case 'number':
      return DataType.Double;
    case 'boolean':
      return DataType.Boolean;
    case 'string':
      return DataType.String;
    default:
      return inferDataType(fallbackValue);
  }
}

function toVariant(value) {
  const dt = inferDataType(value);
  const val = dt === DataType.String && typeof value !== 'string' ? JSON.stringify(value) : value;
  return { dataType: dt, value: val };
}

export default class OpcProtocol extends Protocol {
  constructor() {
    super('opcua');
    this.server = null;
    this.namespace = null;
    this.rootFolder = null;
    this.variables = new Map(); // key: pointOrd -> UA Variable node
    this.subscribers = new Map(); // key: pointOrd -> Set(callback)
    this.options = {};
    this.connected = false;
    // Cache for created folder nodes to avoid duplicates: key is '/A/B/C'
    this.folderNodes = new Map();
  }

  // Start an OPC UA server and initialize a namespace/folder
  async initConnection(config = {}) {
    const port = config.port || 4840;
    const resourcePath = config.resourcePath || '/UA/IOTSim';
    const allowAnonymous = typeof config.allowAnonymous === 'boolean' ? config.allowAnonymous : true;

    // Map human-friendly config to enums with safe defaults
    const policyNames = Array.isArray(config.securityPolicies) && config.securityPolicies.length
      ? config.securityPolicies
      : ['Basic256Sha256'];
    const modeNames = Array.isArray(config.securityModes) && config.securityModes.length
      ? config.securityModes
      : ['SignAndEncrypt'];

    const securityPolicies = policyNames
      .map((p) => (SecurityPolicy[p] !== undefined ? SecurityPolicy[p] : null))
      .filter((x) => x !== null);
    const securityModes = modeNames
      .map((m) => (MessageSecurityMode[m] !== undefined ? MessageSecurityMode[m] : null))
      .filter((x) => x !== null);

    if (this.server) return this.server; // already started

    this.server = new OPCUAServer({
      port,
      resourcePath,
      // Let node-opcua generate certificates automatically if not provided
      // and expose only the configured secure endpoints by default
      securityPolicies: securityPolicies.length ? securityPolicies : [SecurityPolicy.Basic256Sha256],
      securityModes: securityModes.length ? securityModes : [MessageSecurityMode.SignAndEncrypt],
      allowAnonymous,
      buildInfo: {
        productName: 'IOT Simulator OPC UA Server',
        buildNumber: '1',
        buildDate: new Date()
      }
    });

    await this.server.initialize();

    const addressSpace = this.server.engine.addressSpace;
    const namespace = addressSpace.getOwnNamespace();
    // Create a root folder for app variables
    const objectsFolder = addressSpace.rootFolder.objects;
    const rootFolder = namespace.addFolder(objectsFolder, { browseName: 'IOTSim' });

    this.namespace = namespace;
    this.rootFolder = rootFolder;
    this.options = {
      port,
      resourcePath,
      allowAnonymous,
      securityPolicies: policyNames,
      securityModes: modeNames
    };

    try { await this.server.start(); } catch (err) {
      try { logger.error(`❌ OPC UA server failed to start on port ${port}: ${err?.message || err}`); } catch {}
      this.connected = false;
      const failed = { connected: false, reason: 'error', ts: Date.now(), url: `opc.tcp://localhost:${port}${resourcePath}` };
      try { cache.set('opc_connection', failed); } catch {}
      try { wsProto.publishToId('opc_connection', failed); } catch {}
      try { wsProto.publishToId('opc:status', failed); } catch {}
      throw err;
    }

    // Mark connected and broadcast/cache status
    this.connected = true;
    const endpointUrl = this.server.getEndpointUrl?.() || `opc.tcp://localhost:${port}${resourcePath}`;
    try {
      const status = {
        connected: true,
        ts: Date.now(),
        url: endpointUrl,
        allowAnonymous,
        securityPolicies: policyNames,
        securityModes: modeNames
      };
      try { cache.set('opc_connection', status); } catch {}
      try { wsProto.publishToId('opc_connection', status); } catch {}
      try { wsProto.publishToId('opc:status', status); } catch {}
      try {
        logger.info(`✅ OPC UA server started at ${endpointUrl} | allowAnonymous=${allowAnonymous} | policies=${policyNames.join(',')} | modes=${modeNames.join(',')}`);
      } catch {}
    } catch {}

    return this.server;
  }

  // Ensure hierarchical folders exist for a given path array under root 'IOTSim'
  // segments: ['Building', 'Floor1', 'RoomA'] -> returns the leaf folder node
  _getOrCreateFolderForPath(segments) {
    if (!Array.isArray(segments) || segments.length === 0) return this.rootFolder;
    let currentPath = '';
    let parent = this.rootFolder;
    for (const seg of segments) {
      const safeSeg = String(seg).trim();
      if (!safeSeg) continue;
      currentPath += `/${safeSeg}`;
      let node = this.folderNodes.get(currentPath);
      if (!node) {
        node = this.namespace.addFolder(parent, { browseName: safeSeg });
        this.folderNodes.set(currentPath, node);
      }
      parent = node;
    }
    return parent;
  }

  // Create or update a variable with id=pointConfig.pointOrd and set its value
  async publish(pointConfig, value) {
    if (!this.server) throw new Error('OPC UA server not started. Call initConnection first.');
    const isStringArg = typeof pointConfig === 'string';
    let pointOrd = isStringArg ? pointConfig : pointConfig?.pointOrd;
    // Derive pointOrd if not provided using folderId + pointName mapping from cache
    if (!pointOrd && !isStringArg && pointConfig?.pointName) {
      try {
        const folderPaths = cache.get('folderPaths') || {};
        let base = pointConfig?.folderId ? folderPaths[pointConfig.folderId] : '/';
        if (!base || typeof base !== 'string') base = '/';
        // Normalize and clean folder path similar to MQTT topic construction
        // - remove leading slashes for segmentation
        // - replace whitespace with underscores in folder names
        // - keep pointName as-is
        const cleanSegments = base
          .replace(/\\+/g, '/')
          .replace(/^\/+/, '')
          .split('/')
          .filter(Boolean)
          .map(seg => seg.replace(/\s+/g, '_'));
        const folderPart = cleanSegments.length ? `/${cleanSegments.join('/')}` : '/';
        pointOrd = `${folderPart}${folderPart.endsWith('/') ? '' : '/'}${pointConfig.pointName}`
          .replace(/\/+/g, '/')
          .replace(/\/+$/, '');
      } catch {}
    }
    if (!pointOrd) throw new Error('pointConfig.pointOrd (or folderId+pointName or string id) is required');
    const desiredType = isStringArg ? undefined : pointConfig?.type; // 'number' | 'string' | 'boolean'

    // Create variable if it does not exist
    let node = this.variables.get(pointOrd);
    if (!node) {
      const segments = pointOrd.split('/').filter(Boolean);
      const browseName = segments.length ? segments[segments.length - 1] : pointOrd;
      const folderSegments = segments.slice(0, -1);
      // Ensure folder hierarchy exists and use the leaf as organizer
      const parentFolder = this._getOrCreateFolderForPath(folderSegments);
      const dataType = dataTypeFromPointType(desiredType, value);
      const initial = (() => {
        // Convert value into correct JS type based on DataType
        if (dataType === DataType.Double) return Number(value);
        if (dataType === DataType.Boolean) return Boolean(value);
        if (dataType === DataType.String) return typeof value === 'string' ? value : JSON.stringify(value);
        return typeof value === 'string' ? value : JSON.stringify(value);
      })();
      node = this.namespace.addVariable({
        organizedBy: parentFolder,
        browseName,
        nodeId: `s=${pointOrd}`,
        dataType,
        value: new Variant({ dataType, value: initial })
      });
      this.variables.set(pointOrd, node);
    } else {
      // Update with appropriate datatype each time
      const dataType = dataTypeFromPointType(desiredType, value);
      const converted = (() => {
        if (dataType === DataType.Double) return Number(value);
        if (dataType === DataType.Boolean) return Boolean(value);
        if (dataType === DataType.String) return typeof value === 'string' ? value : JSON.stringify(value);
        return typeof value === 'string' ? value : JSON.stringify(value);
      })();
      node.setValueFromSource(new Variant({ dataType, value: converted }));
    }

    // Notify local subscribers (server-side callbacks for convenience)
    const subs = this.subscribers.get(pointOrd);
    if (subs && subs.size) {
      const payload = {
        pointOrd,
        value,
        timestamp: new Date().toISOString()
      };
      for (const cb of subs) {
        try { cb(payload); } catch {}
      }
    }
  }

  // Lightweight server-side subscription helper (not OPC UA client subscription)
  async subscribe(pointId, callback) {
    const pointOrd = typeof pointId === 'string' ? pointId : pointId?.pointOrd;
    if (!pointOrd) throw new Error('pointId (string) or pointConfig.pointOrd is required');
    const set = this.subscribers.get(pointOrd) || new Set();
    if (typeof callback === 'function') set.add(callback);
    this.subscribers.set(pointOrd, set);
  }

  // Shutdown OPC UA server
  async disconnect() {
    if (!this.server) return;
    const s = this.server;
    this.server = null;
    this.namespace = null;
    this.rootFolder = null;
    this.variables.clear();
    this.subscribers.clear();
    try { await s.shutdown(1000); } finally {
      this.connected = false;
      const url = `opc.tcp://localhost:${this.options?.port || 4840}${this.options?.resourcePath || '/UA/IOTSim'}`;
      try {
        const status = { connected: false, reason: 'shutdown', ts: Date.now(), url };
        try { cache.set('opc_connection', status); } catch {}
        try { wsProto.publishToId('opc_connection', status); } catch {}
        try { wsProto.publishToId('opc:status', status); } catch {}
        try { logger.warn('🛑 OPC UA server shutdown completed'); } catch {}
      } catch {}
    }
  }
}

// Generic in-memory cache service
// - Basic CRUD for arbitrary keys
// - Typed helpers that format keys as `${dataType}:${id}`
// - Backward-compatible PointConfig helpers used across the codebase

// Internal store
const _store = new Map();

function setRaw(key, value) {
  if (typeof key !== 'string' || !key) throw new Error('cache.setRaw: key must be a non-empty string');
  _store.set(key, value);
  return value;
}

function getRaw(key) {
  return _store.get(key);
}

function has(key) {
  return _store.has(key);
}

function remove(key) {
  return _store.delete(key);
}

function clear() {
  _store.clear();
}

function size() {
  return _store.size;
}

function keys() {
  return _store.keys();
}

function entries() {
  return _store.entries();
}

async function getOrSet(key, factory) {
  if (_store.has(key)) return _store.get(key);
  const value = await factory();
  _store.set(key, value);
  return value;
}

// Dedicated update method (raw keys) - keep as helper
function updateRaw(key, valueOrUpdater) {
  if (!_store.has(key)) throw new Error(`cache.updateRaw: key not found: ${key}`);
  const current = _store.get(key);
  const next = typeof valueOrUpdater === 'function' ? valueOrUpdater(current) : valueOrUpdater;
  _store.set(key, next);
  return next;
}


function typedKey(dataType, id) {
  if (!dataType) throw new Error('typedKey: dataType is required');
  if (!id) throw new Error('typedKey: id is required');
  return `${dataType}:${id}`;
}

function setItem(dataType, id, data) {
  return setRaw(typedKey(dataType, id), data);
}

function getItem(dataType, id) {
  return getRaw(typedKey(dataType, id));
}

function deleteItem(dataType, id) {
  return remove(typedKey(dataType, id));
}

function listItems(dataType, limit = 100) {
  const out = [];
  for (const [k, v] of _store.entries()) {
    if (typeof k === 'string' && k.startsWith(`${dataType}:`)) {
      out.push(v);
      if (out.length >= limit) break;
    }
  }
  return out;
}

// Typed update: delete existing and set fresh
function updateItem(dataType, id, data) {
  const key = typedKey(dataType, id);
  if (_store.has(key)) {
    _store.delete(key);
  }
  _store.set(key, data);
  return data;
}

export default {
  // raw
  set: setRaw,
  get: getRaw,
  // typed update API as requested
  update: updateItem,
  remove,
  clear,
  has,
  size,
  keys,
  entries,
  getOrSet,
  // typed
  typedKey,
  setItem,
  getItem,
  deleteItem,
  listItems,
  // expose raw updater in case callers need it
  updateRaw,
  // PointConfig helpers (back-compat used elsewhere)
  pointConfigKey: (id) => typedKey('PointConfig', id),
  /**
   * Transform a sanitized sensor into a PointConfig used by simulators
   */
  toPointConfig(sensor) {
    if (!sensor || !sensor.id) return sensor;
    const scheduler = sensor.scheduler || {};
    const dataType = sensor.dataType || scheduler.type || 'default';
    // Normalize reset period keywords coming from UI (hour/day/week/month) to simulator tokens
    const normalizePeriod = (p) => {
      const v = (p || '').toString().toLowerCase();
      if (v === 'hour') return 'hourly';
      if (v === 'day' || v === 'daily') return 'daily';
      if (v === 'week' || v === 'weekly') return 'weekly';
      if (v === 'month' || v === 'monthly') return 'monthly';
      if (v === 'year' || v === 'yearly') return 'yearly';
      return v || undefined;
    };
    // Normalize reset type keywords (threshold -> count)
    const normalizeResetType = (t) => {
      const v = (t || '').toString().toLowerCase();
      if (v === 'threshold') return 'count';
      return v || undefined;
    };
    const numeric = {
      min: typeof sensor.minValue === 'number' ? sensor.minValue : 0,
      max: typeof sensor.maxValue === 'number' ? sensor.maxValue : 100,
      defaultValue: sensor.defaultValue !== undefined ? sensor.defaultValue : 0,
    };
    const string = {
      options: Array.isArray(sensor.stringOptions)
        ? sensor.stringOptions
        : (Array.isArray(sensor.stringValues) ? sensor.stringValues : []),
      defaultValue: typeof sensor.defaultValue === 'string' ? sensor.defaultValue : '',
    };
    return {
      id: sensor.id,
      pointName: sensor.pointName,
      valueType: sensor.valueType,
      dataType,
      numeric,
      string,
      // Override awareness for simulators
      isOverridden: Boolean(sensor.isOverridden),
      currentValue: sensor.value,
      overwrittenValue: sensor.overwrittenValue,
      timeSlots: Array.isArray(scheduler.timeSlots) && scheduler.timeSlots.length
        ? scheduler.timeSlots
        : (Array.isArray(sensor.timeSlots) ? sensor.timeSlots : []),
      scheduler: {
        type: scheduler.type || dataType || 'default',
        cron: scheduler.cron || sensor.schedule,
        resetType: normalizeResetType(scheduler.resetType || sensor.resetType),
        resetPeriod: normalizePeriod(scheduler.resetPeriod || sensor.resetPeriod),
        threshold: scheduler.threshold || sensor.thresholdValue,
        // Pass-through generation settings for cumulative strategy
        generation: scheduler.generation ? {
          type: scheduler.generation.type,
          fixedValue: scheduler.generation.fixedValue,
          randomMin: scheduler.generation.randomMin,
          randomMax: scheduler.generation.randomMax,
        } : undefined,
      },
      folderId: sensor.folderId,
      unit: sensor.unit,
    };
  },
  /**
   * Store PointConfig derived from a sensor and index by pointName
   */
  setPointConfigFromSensor(sensor) {
    if (!sensor || !sensor.id) return undefined;
    const cfg = this.toPointConfig(sensor);
    setItem('PointConfig', sensor.id, cfg);
    if (cfg && cfg.pointName) {
      setRaw(`PointConfigIndex:pointName:${cfg.pointName}`, sensor.id);
    }
    return cfg;
  },
  /**
   * Bulk store PointConfigs for a list of sensors
   */
  setPointConfigsFromSensors(sensors = []) {
    if (!Array.isArray(sensors)) return 0;
    let n = 0;
    for (const s of sensors) {
      if (s && s.id) {
        this.setPointConfigFromSensor(s);
        n++;
      }
    }
    return n;
  },
  /** Get PointConfig by id */
  getPointConfigById(id) {
    if (!id) return undefined;
    return getItem('PointConfig', id);
  },
  /** Get PointConfig by pointName */
  getPointConfigByPointName(pointName) {
    if (!pointName) return undefined;
    const id = getRaw(`PointConfigIndex:pointName:${pointName}`);
    return id ? getItem('PointConfig', id) : undefined;
  },
};

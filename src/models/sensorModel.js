// Sensor model for sensors.json
// This defines the schema for a sensor record

export const SensorModel = {
  // Basic identification
  id: 'string', // Unique identifier
  name: 'string', // Display name
  
  // Visual properties
  icon: 'string', // Icon component name
  color: 'string', // Hex color code
  
  // Sensor configuration
  sensorType: 'string', // Type of sensor (temperature, humidity, etc.)
  pointName: 'string', // Unique point identifier
  unit: 'string', // Measurement unit (°C, %, etc.)
  
  // Value configuration
  valueType: 'string', // 'numeric', 'boolean', 'string'
  defaultValue: 'any', // Default value based on valueType
  minValue: 'number', // Minimum value (for numeric)
  maxValue: 'number', // Maximum value (for numeric)
  
  // Device configuration
  driverType: 'string', // Communication driver (MQTT, HTTP, etc.)
  schedule: 'string', // Cron expression for scheduling
  // Optional richer scheduler object used by web: { type: 'default'|'timeSlots'|'cumulative', cron, timeSlots?, resetType?, ... }
  scheduler: 'object',
  canBeSet: 'boolean', // Whether sensor value can be set
  
  // Time slot configuration
  hasTimeSlots: 'boolean', // Whether sensor uses time slots
  enableTimeSlots: 'boolean', // Whether time slots are enabled
  timeSlots: 'array', // Array of time slot objects
  
  // Data handling
  dataType: 'string', // 'default', 'slots', 'cumulative'
  startValue: 'number', // Starting value for cumulative data
  range: 'object', // { start: number, end: number }
  resetPeriod: 'string', // 'hourly', 'daily', 'weekly', 'monthly', 'yearly'
  accumulationRate: 'string', // 'continuous', 'event_based', 'variable'
  
  // Metadata (optional)
  description: 'string',
  createdAt: 'string', // ISO date string
  updatedAt: 'string', // ISO date string
  createdBy: 'string', // User identifier
  isUserCreated: 'boolean' // Whether created by user
};

/**
 * Validate sensor data against the model
 */
export function validateSensorData(data) {
  const errors = [];
  
  // // Required fields
  // if (!data.name || typeof data.name !== 'string') {
  //   errors.push('name is required and must be a string');
  // }
  
  // if (!data.sensorType || typeof data.sensorType !== 'string') {
  //   errors.push('sensorType is required and must be a string');
  // }
  
  // if (!data.pointName || typeof data.pointName !== 'string') {
  //   errors.push('pointName is required and must be a string');
  // }
  
  // // Value type validation
  // const validValueTypes = ['numeric', 'boolean', 'string'];
  // if (!validValueTypes.includes(data.valueType)) {
  //   errors.push('valueType must be one of: ' + validValueTypes.join(', '));
  // }
  
  // // Data type validation
  // const validDataTypes = ['default', 'slots', 'cumulative'];
  // if (data.dataType && !validDataTypes.includes(data.dataType)) {
  //   errors.push('dataType must be one of: ' + validDataTypes.join(', '));
  // }
  
  // // Driver type validation
  // const validDriverTypes = ['MQTT', 'HTTP', 'TCP/IP', 'RS485', 'SNMP', 'IP', 'ModBus'];
  // if (data.driverType && !validDriverTypes.includes(data.driverType)) {
  //   errors.push('driverType must be one of: ' + validDriverTypes.join(', '));
  // }
  
  // Schedule validation - accept cron expressions
  if (data.schedule !== undefined) {
    if (typeof data.schedule !== 'string') {
      errors.push('schedule must be a string (cron expression)');
    } else if (data.schedule.trim().length === 0) {
      errors.push('schedule cannot be empty');
    } else {
      // Basic cron validation - should have 6 or 7 parts (seconds optional)
      const cronParts = data.schedule.trim().split(/\s+/);
      if (cronParts.length < 5 || cronParts.length > 7) {
        errors.push('schedule must be a valid cron expression (5-7 parts: [seconds] minutes hours day month weekday [year])');
      }
    }
  }
  
  // Numeric value validation
  if (data.valueType === 'numeric') {
    if (data.minValue !== undefined && typeof data.minValue !== 'number') {
      errors.push('minValue must be a number when valueType is numeric');
    }
    if (data.maxValue !== undefined && typeof data.maxValue !== 'number') {
      errors.push('maxValue must be a number when valueType is numeric');
    }
  }
  
  // String value validation
  if (data.valueType === 'string') {
    if (data.defaultValue !== undefined && typeof data.defaultValue !== 'string') {
      errors.push('defaultValue must be a string when valueType is string');
    }
    if (data.stringOptions !== undefined) {
      if (!Array.isArray(data.stringOptions)) {
        errors.push('stringOptions must be an array of strings when valueType is string');
      } else {
        const nonStrings = data.stringOptions.filter(v => typeof v !== 'string');
        if (nonStrings.length > 0) {
          errors.push('stringOptions must contain only strings');
        }
      }
    }
  }
  
  // Time slots validation (accept either top-level timeSlots or scheduler.timeSlots)
  const slots = Array.isArray(data.timeSlots)
    ? data.timeSlots
    : (data.scheduler && Array.isArray(data.scheduler.timeSlots) ? data.scheduler.timeSlots : null);
  if (slots) {
    slots.forEach((slot, index) => {
      if (!slot.from || !slot.to) {
        errors.push(`timeSlots[${index}] must have 'from' and 'to' properties`);
      }

      // Validate time format (HH:MM)
      const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
      if (slot.from && !timeRegex.test(slot.from)) {
        errors.push(`timeSlots[${index}].from must be in HH:MM format`);
      }
      if (slot.to && !timeRegex.test(slot.to)) {
        errors.push(`timeSlots[${index}].to must be in HH:MM format`);
      }

      // Validate slot values based on sensor value type
      if (data.valueType === 'boolean') {
        if (slot.value !== undefined && typeof slot.value !== 'boolean') {
          errors.push(`timeSlots[${index}].value must be boolean when sensor valueType is boolean`);
        }
      } else if (data.valueType === 'numeric') {
        if (slot.minValue !== undefined && typeof slot.minValue !== 'number') {
          errors.push(`timeSlots[${index}].minValue must be a number when sensor valueType is numeric`);
        }
        if (slot.maxValue !== undefined && typeof slot.maxValue !== 'number') {
          errors.push(`timeSlots[${index}].maxValue must be a number when sensor valueType is numeric`);
        }
      } else if (data.valueType === 'string') {
        if (slot.value !== undefined && typeof slot.value !== 'string') {
          errors.push(`timeSlots[${index}].value must be a string when sensor valueType is string`);
        }
      }
    });
  }
  
  // Range validation
  if (data.range) {
    if (typeof data.range !== 'object' || data.range === null) {
      errors.push('range must be an object');
    } else {
      if (typeof data.range.start !== 'number' || typeof data.range.end !== 'number') {
        errors.push('range.start and range.end must be numbers');
      }
      if (data.range.start >= data.range.end) {
        errors.push('range.start must be less than range.end');
      }
    }
  }
  
  return {
    isValid: errors.length === 0,
    errors
  };
}

/**
 * Sanitize sensor data and set defaults
 */
export function sanitizeSensorData(data) {
  // Determine strategy from scheduler/timeSlots/valueType
  const scheduler = data.scheduler || {};
  const hasSchedulerSlots = Array.isArray(scheduler.timeSlots) && scheduler.timeSlots.length > 0;
  const topLevelSlots = Array.isArray(data.timeSlots) && data.timeSlots.length > 0 ? data.timeSlots : null;
  const strategy = hasSchedulerSlots || topLevelSlots
    ? 'slots'
    : (data.valueType === 'cumulative' || scheduler.type === 'cumulative')
    ? 'cumulative'
    : (data.dataType || 'default');

  const base = {
    ...data,
    icon: data.icon || 'SensorsIcon',
    color: data.color || '#3b82f6',
    unit: data.unit || '',
    valueType: strategy === 'cumulative' ? 'cumulative' : (data.valueType || 'numeric'),
    driverType: data.driverType || 'MQTT',
    // Store schedule as human-readable by default; fall back to legacy scheduler.cron if provided
    schedule: (typeof data.schedule === 'string' && data.schedule.trim())
      ? data.schedule
      : (typeof scheduler.cron === 'string' && scheduler.cron.trim())
      ? scheduler.cron
      : 'every 5 minutes',
    canBeSet: data.canBeSet !== undefined ? data.canBeSet : false,
    dataType: strategy,
    // Timestamps
    createdAt: data.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  let sanitized = { ...base };

  if (strategy === 'slots') {
    // Only keep scheduler with timeSlots; remove default and cumulative-only fields
    const finalSlots = hasSchedulerSlots ? scheduler.timeSlots : (topLevelSlots || []);
    sanitized.scheduler = {
      type: 'timeSlots',
      cron: scheduler.cron || base.schedule,
      timeSlots: finalSlots
    };
    // Preserve defaultValue for string sensors as a fallback when no active slot
    if (base.valueType !== 'string') {
      delete sanitized.defaultValue;
    } else if (typeof sanitized.defaultValue !== 'string') {
      sanitized.defaultValue = (sanitized.defaultValue != null) ? String(sanitized.defaultValue) : '';
    }
    // Normalize string options: accept either stringOptions or legacy stringValues from frontend
    if (Array.isArray(data.stringOptions)) {
      sanitized.stringOptions = data.stringOptions;
    } else if (Array.isArray(data.stringValues)) {
      sanitized.stringOptions = data.stringValues;
    }
    delete sanitized.minValue;
    delete sanitized.maxValue;
    delete sanitized.hasTimeSlots;
    delete sanitized.enableTimeSlots;
    // Legacy top-level timeSlots retained only if already used elsewhere; otherwise, store under scheduler
    if (sanitized.timeSlots) delete sanitized.timeSlots;
  } else if (strategy === 'cumulative') {
    // Keep cumulative settings; remove defaults and timeslots
    sanitized.valueType = 'cumulative';
    const gen = (scheduler.generation && typeof scheduler.generation === 'object') ? scheduler.generation : {};
    sanitized.scheduler = {
      type: 'cumulative',
      cron: scheduler.cron || base.schedule,
      // Prefer scheduler.* fields from UI; fallback to top-level legacy fields
      resetType: scheduler.resetType || data.resetType,
      resetPeriod: scheduler.resetPeriod || data.resetPeriod || 'daily',
      threshold: scheduler.threshold || data.thresholdValue,
      generation: {
        type: gen.type || data.valueGenerationType || data.valueType,
        fixedValue: (gen.fixedValue !== undefined ? gen.fixedValue : data.fixedValue),
        randomMin: (gen.randomMin !== undefined ? gen.randomMin : data.randomMin),
        randomMax: (gen.randomMax !== undefined ? gen.randomMax : data.randomMax),
      }
    };
    // Keep optional min/max when provided so cumulative simulator can clamp within bounds
    delete sanitized.defaultValue;
    delete sanitized.timeSlots;
    delete sanitized.hasTimeSlots;
    delete sanitized.enableTimeSlots;
  } else {
    // Default strategy: include defaults; remove timeSlots and cumulative-only fields
    const vt = base.valueType;
    sanitized.defaultValue = data.defaultValue !== undefined ? (vt === 'string' ? String(data.defaultValue) : data.defaultValue) : (vt === 'boolean' ? false : vt === 'numeric' ? 0 : '');
    if (vt === 'numeric') {
      // Do not impose default min/max; only persist if provided
      if (data.minValue !== undefined) sanitized.minValue = data.minValue;
      if (data.maxValue !== undefined) sanitized.maxValue = data.maxValue;
    } else {
      delete sanitized.minValue;
      delete sanitized.maxValue;
    }
    sanitized.scheduler = { type: 'default', cron: scheduler.cron || base.schedule };
    // Normalize string options: accept either stringOptions or legacy stringValues from frontend
    if (vt === 'string') {
      if (Array.isArray(data.stringOptions)) {
        sanitized.stringOptions = data.stringOptions;
      } else if (Array.isArray(data.stringValues)) {
        sanitized.stringOptions = data.stringValues;
      }
    } else {
      delete sanitized.stringOptions;
    }
    delete sanitized.timeSlots;
    delete sanitized.hasTimeSlots;
    delete sanitized.enableTimeSlots;
    delete sanitized.resetType;
    delete sanitized.resetPeriod;
    delete sanitized.accumulationRate;
    delete sanitized.startValue;
    delete sanitized.range;
  }

  return sanitized;
}

/**
 * Create a new sensor instance from template
 */
export function createSensorFromTemplate(template, overrides = {}) {
  const baseData = {
    ...template,
    ...overrides,
    id: undefined, // Will be generated
    isTemplate: false
  };
  
  return sanitizeSensorData(baseData);
}
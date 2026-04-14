import cache from '../services/cacheService.js';
import { lastValueKey, getActiveTimeSlot } from '../services/pointSimulatorUtils.js';

/**
 * Boolean value simulator
 * Modes:
 *  - default: keep last with small flip probability
 *  - timeSlots: if slot.value is boolean, honor it; else default flip behavior
 */
export default function booleanValueSimulator(pointCfg) {
  const { id, dataType } = pointCfg || {};
  // Resolve defaultValue from top-level, fallback to legacy boolean.defaultValue
  const defaultValue = (typeof pointCfg?.defaultValue === 'boolean')
    ? pointCfg.defaultValue
    : (typeof pointCfg?.boolean?.defaultValue === 'boolean' ? pointCfg.boolean.defaultValue : false);

  // Choose slots from top-level or scheduler
  const slots = Array.isArray(pointCfg?.timeSlots) && pointCfg.timeSlots.length
    ? pointCfg.timeSlots
    : (Array.isArray(pointCfg?.scheduler?.timeSlots) ? pointCfg.scheduler.timeSlots : null);

  if ((dataType === 'slots' || dataType === 'timeSlots') && Array.isArray(slots) && slots.length) {
    const active = getActiveTimeSlot(slots);
    if (active && typeof active.value === 'boolean') return active.value;
  }

  const last = cache.get(lastValueKey(id));
  if (typeof last === 'boolean') {
    // 10% flip chance
    return Math.random() < 0.1 ? !last : last;
  }
  return !!defaultValue;
}

import { pickOne, getActiveTimeSlot } from '../services/pointSimulatorUtils.js';

/**
 * String value simulator
 * Modes:
 *  - default/options: pick random from string.options, else defaultValue
 *  - timeSlots: if active slot provides value/options, use them
 */
export default function stringValueSimulator(pointCfg) {
  const { dataType } = pointCfg || {};
  // Resolve options/defaultValue from top-level, fallback to legacy string.*
  const options = Array.isArray(pointCfg?.stringOptions)
    ? pointCfg.stringOptions
    : (Array.isArray(pointCfg?.string?.options) ? pointCfg.string.options : []);
  const defaultValue = (typeof pointCfg?.defaultValue === 'string')
    ? pointCfg.defaultValue
    : (typeof pointCfg?.string?.defaultValue === 'string' ? pointCfg.string.defaultValue : '');

  // Choose slots from top-level or scheduler
  const slots = Array.isArray(pointCfg?.timeSlots) && pointCfg.timeSlots.length
    ? pointCfg.timeSlots
    : (Array.isArray(pointCfg?.scheduler?.timeSlots) ? pointCfg.scheduler.timeSlots : null);

  if ((dataType === 'slots' || dataType === 'timeSlots') && Array.isArray(slots) && slots.length) {
    const active = getActiveTimeSlot(slots);
    if (active) {
      if (typeof active.value === 'string') return active.value;
      if (Array.isArray(active.options) && active.options.length > 0) {
        const v = pickOne(active.options);
        if (typeof v === 'string') return v;
      }
    }
  }

  const v = pickOne(options);
  return typeof v === 'string' ? v : (defaultValue || '');
}

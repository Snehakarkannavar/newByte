import cache from '../services/cacheService.js';
import { lastValueKey, clamp, randInRange, getActiveTimeSlot } from '../services/pointSimulatorUtils.js';

/**
 * Numeric value simulator
 * Modes supported by UI/data:
 *  - default/random between min/max
 *  - timeSlots: use slot minValue/maxValue when active
 *  - cumulative: small incremental growth within bounds
 */
export default function numericValueSimulator(pointCfg) {
  const { id, dataType } = pointCfg || {};
  // Resolve min/max/defaultValue from top-level with fallback to legacy numeric.*
  let min = typeof pointCfg?.minValue === 'number' ? pointCfg.minValue : (typeof pointCfg?.numeric?.min === 'number' ? pointCfg.numeric.min : 0);
  let max = typeof pointCfg?.maxValue === 'number' ? pointCfg.maxValue : (typeof pointCfg?.numeric?.max === 'number' ? pointCfg.numeric.max : 100);
  let defaultValue = (typeof pointCfg?.defaultValue === 'number')
    ? pointCfg.defaultValue
    : (typeof pointCfg?.numeric?.defaultValue === 'number' ? pointCfg.numeric.defaultValue : 0);

  // Collect timeSlots from either top-level or scheduler
  const slots = Array.isArray(pointCfg?.timeSlots) && pointCfg.timeSlots.length
    ? pointCfg.timeSlots
    : (Array.isArray(pointCfg?.scheduler?.timeSlots) ? pointCfg.scheduler.timeSlots : null);

  // If timeslots are used, prefer slot-specific range
  if ((dataType === 'slots' || dataType === 'timeSlots') && Array.isArray(slots) && slots.length) {
    const active = getActiveTimeSlot(slots);
    if (active && typeof active.minValue === 'number' && typeof active.maxValue === 'number') {
      min = active.minValue; max = active.maxValue;
    }
  }

  // Cumulative mode (by dataType)
  if (dataType === 'cumulative') {
    const now = new Date();
    const scheduler = pointCfg?.scheduler || {};

    // helpers
    const periodKey = (period) => `CumulativePeriod:${id}:${period}`;
    const countKey = `CumulativeCount:${id}`;
    const currentPeriodToken = (period) => {
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      const hh = String(now.getHours()).padStart(2, '0');
      const week = Math.floor((now.getDate() - 1 + (new Date(y, now.getMonth(), 1).getDay() || 7)) / 7) + 1; // rough week-of-month
      switch (period) {
        case 'hourly': return `${y}-${m}-${d}-${hh}`;
        case 'daily': return `${y}-${m}-${d}`;
        case 'weekly': return `${y}-${String(week).padStart(2, '0')}`;
        case 'monthly': return `${y}-${m}`;
        case 'yearly': return `${y}`;
        default: return `${y}-${m}-${d}`; // default daily
      }
    };

    const getStartValue = () => {
      if (typeof pointCfg?.startValue === 'number') return pointCfg.startValue;
      if (typeof defaultValue === 'number') return defaultValue;
      return min;
    };

    // determine base (consider reset rules)
    let last = cache.get(lastValueKey(id));
    let base = typeof last === 'number' ? last : getStartValue();

    // Reset by period
    if (scheduler?.resetType === 'period') {
      const period = scheduler?.resetPeriod || 'daily';
      const token = currentPeriodToken(period);
      const k = periodKey(period);
      const lastToken = cache.get(k);
      if (lastToken !== token) {
        // new period: reset base and record token
        base = getStartValue();
        cache.set(k, token);
      }
    }

    // Reset by count
    if (scheduler?.resetType === 'count') {
      const threshold = Number(scheduler?.threshold) || 0;
      let cnt = Number(cache.get(countKey)) || 0;
      if (threshold > 0) {
        if (cnt >= threshold) {
          base = getStartValue();
          cnt = 0; // reset counter
        }
        // increment for this cycle
        cache.set(countKey, cnt + 1);
      }
    }

    // Determine increment based on generation strategy
    let inc;
    const gen = scheduler?.generation || {};
    const genType = (gen.type || '').toString().toLowerCase();
    if (genType === 'fixed') {
      const fv = Number(gen.fixedValue);
      inc = Number.isFinite(fv) ? fv : Math.max(1, (max - min) * 0.01);
    } else if (genType === 'random') {
      const rmin = Number(gen.randomMin);
      const rmax = Number(gen.randomMax);
      if (Number.isFinite(rmin) && Number.isFinite(rmax)) {
        const lo = Math.min(rmin, rmax);
        const hi = Math.max(rmin, rmax);
        inc = randInRange(lo, hi);
      } else {
        inc = Math.max(1, (max - min) * 0.01);
      }
    } else {
      // Default small growth
      inc = Math.max(1, (max - min) * 0.01);
    }

    return clamp(base + inc, min, max);
  }

  // Default/random with continuity jitter
  const last = cache.get(lastValueKey(id));
  if (typeof last === 'number' && isFinite(last)) {
    const span = Math.max(0.5, (max - min) * 0.05); // 5% band
    const jitter = (Math.random() - 0.5) * 2 * span;
    return clamp(last + jitter, min, max);
  }

  // First value biased to default
  const bias = typeof defaultValue === 'number' ? defaultValue : min;
  const rnd = randInRange(min, max);
  return clamp(0.6 * bias + 0.4 * rnd, min, max);
}

// Cumulative reset rules implemented above:
// 1) By period: hourly/daily/weekly/monthly/yearly via scheduler.resetType='period', scheduler.resetPeriod
// 2) By count: reset after N increments via scheduler.resetType='count', scheduler.threshold
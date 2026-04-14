// Shared utilities for point value simulators

// Key used to cache last simulated value for a point
export const lastValueKey = (id) => `PointLastValue:${id}`;

export function clamp(num, min, max) {
  if (typeof min !== 'number' || typeof max !== 'number') return num;
  if (min > max) return num;
  return Math.max(min, Math.min(max, num));
}

export function randInRange(min = 0, max = 100) {
  if (min === max) return min;
  return Math.random() * (max - min) + min;
}

export function pickOne(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return undefined;
  const i = Math.floor(Math.random() * arr.length);
  return arr[i];
}

// time in minutes since midnight
export function toMinutes(hhmm = '00:00') {
  const [h, m] = String(hhmm).split(':').map((n) => parseInt(n, 10) || 0);
  return (h % 24) * 60 + (m % 60);
}

export function getActiveTimeSlot(timeSlots) {
  if (!Array.isArray(timeSlots) || timeSlots.length === 0) return undefined;
  const now = new Date();
  const curMin = now.getHours() * 60 + now.getMinutes();
  for (const slot of timeSlots) {
    const start = toMinutes(slot.from);
    const end = toMinutes(slot.to);
    if (start <= end) {
      if (curMin >= start && curMin <= end) return slot;
    } else {
      // overnight range
      if (curMin >= start || curMin <= end) return slot;
    }
  }
  return undefined;
}

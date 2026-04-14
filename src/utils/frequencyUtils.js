// frequencyUtils.js - Helper functions for parsing and formatting frequency values
// Converts between backend format ("1d20h15min") and UI format ({ days: 1, hours: 20, minutes: 15 })

/**
 * Parse backend frequency string to UI object
 * @param {string} freqStr - Backend frequency string (e.g., "1d20h15min")
 * @returns {object} UI frequency object { days, hours, minutes }
 */
function parseFrequency(freqStr) {
  if (!freqStr || typeof freqStr !== 'string') {
    return { days: 0, hours: 0, minutes: 5 }; // Default to 5 minutes
  }

  // Handle legacy numeric values (convert minutes to object)
  if (!isNaN(freqStr)) {
    const totalMinutes = parseInt(freqStr);
    const days = Math.floor(totalMinutes / (24 * 60));
    const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
    const minutes = totalMinutes % 60;
    return { days, hours, minutes };
  }

  // Parse string format like "1d20h15min"
  const days = parseInt(freqStr.match(/(\d+)d/)?.[1] || 0);
  const hours = parseInt(freqStr.match(/(\d+)h/)?.[1] || 0);
  const minutes = parseInt(freqStr.match(/(\d+)min/)?.[1] || 0);
  
  return { days, hours, minutes };
}

/**
 * Format UI frequency object to backend string
 * @param {object} freqObj - UI frequency object { days, hours, minutes }
 * @returns {string} Backend frequency string (e.g., "1d20h15min")
 */
function formatFrequency({ days = 0, hours = 0, minutes = 0 }) {
  let str = "";
  
  if (days > 0) str += `${days}d`;
  if (hours > 0) str += `${hours}h`;
  if (minutes > 0) str += `${minutes}min`;
  
  // Default to 5 minutes if all values are zero
  return str || "5min";
}

/**
 * Convert frequency object to total minutes (for calculations)
 * @param {object} freqObj - UI frequency object { days, hours, minutes }
 * @returns {number} Total minutes
 */
function frequencyToMinutes({ days = 0, hours = 0, minutes = 0 }) {
  return (days * 24 * 60) + (hours * 60) + minutes;
}

/**
 * Convert total minutes to frequency object
 * @param {number} totalMinutes - Total minutes
 * @returns {object} UI frequency object { days, hours, minutes }
 */
function minutesToFrequency(totalMinutes) {
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  return { days, hours, minutes };
}

/**
 * Validate frequency object
 * @param {object} freqObj - UI frequency object { days, hours, minutes }
 * @returns {object} { isValid: boolean, errors: string[] }
 */
function validateFrequency({ days = 0, hours = 0, minutes = 0 }) {
  const errors = [];
  
  if (days < 0 || hours < 0 || minutes < 0) {
    errors.push('Frequency values must be non-negative');
  }
  
  if (hours >= 24) {
    errors.push('Hours must be less than 24');
  }
  
  if (minutes >= 60) {
    errors.push('Minutes must be less than 60');
  }
  
  const totalMinutes = frequencyToMinutes({ days, hours, minutes });
  if (totalMinutes === 0) {
    errors.push('Frequency must be greater than 0');
  }
  
  if (totalMinutes > 365 * 24 * 60) { // Max 1 year
    errors.push('Frequency cannot exceed 1 year');
  }
  
  return {
    isValid: errors.length === 0,
    errors
  };
}

/**
 * Get human-readable frequency description
 * @param {string|object} frequency - Backend string or UI object
 * @returns {string} Human-readable description
 */
function getFrequencyDescription(frequency) {
  const freqObj = typeof frequency === 'string' ? parseFrequency(frequency) : frequency;
  const { days, hours, minutes } = freqObj;
  
  const parts = [];
  if (days > 0) parts.push(`${days} day${days !== 1 ? 's' : ''}`);
  if (hours > 0) parts.push(`${hours} hour${hours !== 1 ? 's' : ''}`);
  if (minutes > 0) parts.push(`${minutes} minute${minutes !== 1 ? 's' : ''}`);
  
  if (parts.length === 0) return 'Invalid frequency';
  if (parts.length === 1) return `Every ${parts[0]}`;
  if (parts.length === 2) return `Every ${parts.join(' and ')}`;
  return `Every ${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

module.exports = {
  parseFrequency,
  formatFrequency,
  frequencyToMinutes,
  minutesToFrequency,
  validateFrequency,
  getFrequencyDescription
};

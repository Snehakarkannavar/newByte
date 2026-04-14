// src/config/env.js
// Centralized access to backend environment variables.
// These are loaded at runtime on the server and are NOT exposed to the React build.

export const env = {
  // Server
  PORT: process.env.PORT || '3006',
  HOST: process.env.HOST || 'localhost',
  PROTOCOL: process.env.PROTOCOL || 'http',
  NODE_ENV: process.env.NODE_ENV || 'development',

  // Database / Auth (optional; wire where needed)
  DB_URI: process.env.DB_URI || '',
  JWT_SECRET: process.env.JWT_SECRET || '',

  // Logging
  LOG_LEVEL: process.env.LOG_LEVEL || process.env.REACT_APP_LOG_LEVEL || 'info',
};

export default env;

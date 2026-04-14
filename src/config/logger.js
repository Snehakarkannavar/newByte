/**
 * Logger configuration using log4js
 * Provides environment-based logging levels and file rotation
 */

import log4js from 'log4js';

// Get configuration from environment variables
const NODE_ENV = process.env.NODE_ENV || 'development';
const LOG_LEVEL = process.env.LOG_LEVEL || (NODE_ENV === 'production' ? 'error' : 'debug');
const LOG_FILE_PATH = process.env.LOG_FILE_PATH || './logs/app.log';
const LOG_MAX_FILE_SIZE = parseInt(process.env.LOG_MAX_FILE_SIZE) || 10485760; // 10MB
const LOG_BACKUP_COUNT = parseInt(process.env.LOG_BACKUP_COUNT) || 5;

/**
 * Log4js configuration object
 */
const logConfig = {
  appenders: {
    // Console appender for development
    console: {
      type: 'console',
      layout: {
        type: 'pattern',
        pattern: '%d{yyyy-MM-dd hh:mm:ss.SSS} [%p] %c - %m'
      }
    },
    // File appender with rotation
    file: {
      type: 'file',
      filename: LOG_FILE_PATH,
      maxLogSize: LOG_MAX_FILE_SIZE,
      backups: LOG_BACKUP_COUNT,
      layout: {
        type: 'pattern',
        pattern: '%d{yyyy-MM-dd hh:mm:ss.SSS} [%p] %c - %m'
      }
    },
    // Error file appender
    errorFile: {
      type: 'file',
      filename: LOG_FILE_PATH.replace('.log', '-error.log'),
      maxLogSize: LOG_MAX_FILE_SIZE,
      backups: LOG_BACKUP_COUNT,
      layout: {
        type: 'pattern',
        pattern: '%d{yyyy-MM-dd hh:mm:ss.SSS} [%p] %c - %m'
      }
    },
    // Filter for error logs only
    errorFilter: {
      type: 'logLevelFilter',
      appender: 'errorFile',
      level: 'error'
    }
  },
  categories: {
    default: {
      appenders: NODE_ENV === 'production' 
        ? ['file', 'errorFilter'] 
        : ['console', 'file', 'errorFilter'],
      level: LOG_LEVEL,
      enableCallStack: NODE_ENV === 'development'
    }
  }
};

// Configure log4js
log4js.configure(logConfig);

/**
 * Get logger instance
 * @param {string} category - Logger category (optional)
 * @returns {Logger} Logger instance
 */
export const getLogger = (category = 'default') => {
  return log4js.getLogger(category);
};

/**
 * Default logger instance
 */
export const logger = getLogger();

/**
 * Shutdown log4js gracefully
 */
export const shutdownLogger = () => {
  return new Promise((resolve) => {
    log4js.shutdown(() => {
      resolve();
    });
  });
};

// Log the current configuration on startup
logger.info('🔧 Logger initialized');
logger.info(`📊 Log level: ${LOG_LEVEL}`);
logger.info(`📁 Log file: ${LOG_FILE_PATH}`);
logger.info(`🌍 Environment: ${NODE_ENV}`);

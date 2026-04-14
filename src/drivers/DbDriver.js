/**
 * Abstract Database Driver Class
 * Defines the interface for all database operations
 * Similar to C# interfaces, provides a contract for concrete implementations
 */

import { logger } from '../config/logger.js';

/**
 * Abstract base class for database drivers
 * All concrete database drivers must extend this class and implement its methods
 */
export class DbDriver {
  constructor(config = {}) {
    if (this.constructor === DbDriver) {
      throw new Error('DbDriver is an abstract class and cannot be instantiated directly');
    }
    
    this.config = config;
    this.logger = logger;
  }

  /**
   * Create a new record in the database
   * @param {string} collection - Collection/table name
   * @param {Object} data - Data to insert
   * @returns {Promise<Object>} Created record with generated ID
   * @abstract
   */
  async create(collection, data) {
    throw new Error('create() method must be implemented by concrete driver');
  }

  /**
   * Read records from the database with filtering, sorting, and pagination
   * @param {string} collection - Collection/table name
   * @param {Object} options - Query options
   * @param {Object|Function} options.filter - Filter criteria (object) or filter function
   * @param {string} options.sortBy - Field to sort by
   * @param {string} options.sortOrder - Sort order ('asc' or 'desc')
   * @param {number} options.page - Page number (1-based)
   * @param {number} options.limit - Records per page
   * @returns {Promise<Object>} Result object with data, pagination info, and total count
   * @abstract
   */
  async read(collection, options = {}) {
    throw new Error('read() method must be implemented by concrete driver');
  }

  /**
   * Update records in the database
   * @param {string} collection - Collection/table name
   * @param {Object|Function} filter - Filter criteria or filter function
   * @param {Object} updateData - Data to update
   * @param {Object} options - Update options
   * @param {boolean} options.upsert - Create if not exists
   * @param {boolean} options.multi - Update multiple records
   * @returns {Promise<Object>} Update result with count of modified records
   * @abstract
   */
  async update(collection, filter, updateData, options = {}) {
    throw new Error('update() method must be implemented by concrete driver');
  }

  /**
   * Delete records from the database
   * @param {string} collection - Collection/table name
   * @param {Object|Function} filter - Filter criteria or filter function
   * @param {Object} options - Delete options
   * @param {boolean} options.multi - Delete multiple records
   * @returns {Promise<Object>} Delete result with count of deleted records
   * @abstract
   */
  async delete(collection, filter, options = {}) {
    throw new Error('delete() method must be implemented by concrete driver');
  }

  /**
   * Check if a collection exists
   * @param {string} collection - Collection/table name
   * @returns {Promise<boolean>} True if collection exists
   * @abstract
   */
  async collectionExists(collection) {
    throw new Error('collectionExists() method must be implemented by concrete driver');
  }

  /**
   * Create a collection if it doesn't exist
   * @param {string} collection - Collection/table name
   * @returns {Promise<boolean>} True if collection was created
   * @abstract
   */
  async createCollection(collection) {
    throw new Error('createCollection() method must be implemented by concrete driver');
  }

  /**
   * Get connection status
   * @returns {Promise<boolean>} True if connected
   * @abstract
   */
  async isConnected() {
    throw new Error('isConnected() method must be implemented by concrete driver');
  }

  /**
   * Close database connection
   * @returns {Promise<void>}
   * @abstract
   */
  async close() {
    throw new Error('close() method must be implemented by concrete driver');
  }

  /**
   * Utility method to generate unique IDs
   * @returns {string} Unique identifier
   */
  generateId() {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Utility method to validate required fields
   * @param {Object} data - Data to validate
   * @param {Array<string>} requiredFields - Required field names
   * @throws {Error} If required fields are missing
   */
  validateRequiredFields(data, requiredFields = []) {
    const missingFields = requiredFields.filter(field => 
      data[field] === undefined || data[field] === null || data[field] === ''
    );

    if (missingFields.length > 0) {
      throw new Error(`Missing required fields: ${missingFields.join(', ')}`);
    }
  }

  /**
   * Utility method to sanitize data for storage
   * @param {Object} data - Data to sanitize
   * @returns {Object} Sanitized data
   */
  sanitizeData(data) {
    const sanitized = { ...data };
    
    // Add timestamps if not present
    if (!sanitized.createdAt) {
      sanitized.createdAt = new Date().toISOString();
    }
    
    if (!sanitized.updatedAt) {
      sanitized.updatedAt = new Date().toISOString();
    }

    return sanitized;
  }
}

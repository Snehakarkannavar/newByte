/**
 * JSON Database Driver Implementation
 * Extends DbDriver to provide file-based JSON storage
 * Stores data in JSON files within a configurable data folder
 */

import fs from 'fs/promises';
import path from 'path';
import { DbDriver } from './DbDriver.js';

/**
 * JSON-based database driver implementation
 * Stores collections as JSON files in the data directory
 */
/**
 * JsonDbDriver implements the generic DbDriver interface for file-based JSON storage.
 *
 * This class is designed for easy extension: any future driver (e.g., MongoDbDriver)
 * should implement the same methods, so you can swap drivers without changing application code.
 */
export class JsonDbDriver extends DbDriver {
  /**
   * Initialize the JSON DB driver.
   * @param {Object} config - Configuration object
   *   - dataFolder: Directory for storing collection JSON files (default: ./data)
   */
  constructor(config = {}) {
    super(config);
    // Set default data folder path
    this.dataFolder = config.dataFolder || path.join(process.cwd(), 'data');
    this.fileExtension = '.json';
    this.locks = new Map();
  }

  async _acquireLock(collection) {
    while (this.locks.get(collection)) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    this.locks.set(collection, true);
  }

  _releaseLock(collection) {
    this.locks.delete(collection);
  }

  /**
   * Get the file path for a collection
   */
  /**
   * Get the full file path for a given collection name.
   * @param {string} collection - Collection name
   * @returns {string} Path to the collection's JSON file
   */
  _getCollectionPath(collection) {
    return path.join(this.dataFolder, `${collection}${this.fileExtension}`);
  }

  /**
   * Read data from a collection file
   */
  /**
   * Read all records from a collection JSON file.
   * @param {string} collection - Collection name
   * @returns {Promise<Array>} Array of records (empty if file does not exist)
   */
  async _readCollectionFile(collection) {
    const filePath = this._getCollectionPath(collection);
    try {
      const data = await fs.readFile(filePath, 'utf8');
      return JSON.parse(data);
    } catch (error) {
      if (error.code === 'ENOENT') {
        return [];
      }
      throw new Error(`Failed to read collection ${collection}: ${error.message}`);
    }
  }

  /**
   * Write data to a collection file
   */
  async _writeCollectionFile(collection, data) {
    const filePath = this._getCollectionPath(collection);
    await fs.mkdir(this.dataFolder, { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
  }

  /**
   * Filter records by filter object or function
   */
  _applyFilter(records, filter) {
    if (!filter) return records;
    if (typeof filter === 'function') {
      return records.filter(filter);
    }
    if (typeof filter === 'object') {
      return records.filter(record => {
        return Object.keys(filter).every(key => {
          if (filter[key] instanceof RegExp) {
            return filter[key].test(record[key]);
          }
          return record[key] === filter[key];
        });
      });
    }
    return records;
  }

  /**
   * Sort records by a field and order
   */
  _applySorting(records, sortBy, sortOrder = 'asc') {
    if (!sortBy) return records;
    return records.sort((a, b) => {
      if (a[sortBy] < b[sortBy]) return sortOrder === 'asc' ? -1 : 1;
      if (a[sortBy] > b[sortBy]) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }

  /**
   * Paginate records
   */
  _applyPagination(records, page = 1, limit = 0) {
    const totalCount = records.length;
    // If limit is 0, return all records without pagination
    if (Number(limit) === 0) {
      return {
        data: records,
        pagination: { page: 1, limit: 0, totalCount, totalPages: 1 },
      };
    }
    const totalPages = Math.ceil(totalCount / limit);
    const startIndex = (page - 1) * limit;
    const paginatedData = records.slice(startIndex, startIndex + limit);
    return {
      data: paginatedData,
      pagination: { page, limit, totalCount, totalPages },
    };
  }

  /**
   * Create a new record in the collection
   */
  async create(collection, data) {
    await this._acquireLock(collection);
    try {
      const records = await this._readCollectionFile(collection);
      // Preserve provided ID if present to keep frontend and backend in sync
      const sanitized = this.sanitizeData(data);
      const newRecord = { id: sanitized.id || this.generateId(), ...sanitized };
      records.push(newRecord);
      await this._writeCollectionFile(collection, records);
      return newRecord;
    } finally {
      this._releaseLock(collection);
    }
  }

  /**
   * Read records with filter, sort, and pagination
   */
  async read(collection, options = {}) {
    await this._acquireLock(collection);
    try {
      const { filter, sortBy, sortOrder = 'asc', page = 1, limit = 0 } = options;
      let records = await this._readCollectionFile(collection);
      records = this._applyFilter(records, filter);
      records = this._applySorting(records, sortBy, sortOrder);
      const result = this._applyPagination(records, page, limit);
      return result;
    } finally {
      this._releaseLock(collection);
    }
  }

  /**
   * Update records matching a filter
   */
  async update(collection, filter, updateData, options = {}) {
    await this._acquireLock(collection);
    try {
      const { multi = true } = options;
      let records = await this._readCollectionFile(collection);
      let updatedCount = 0;
      records = records.map(record => {
        const match = typeof filter === 'function' ? filter(record) : Object.keys(filter).every(key => record[key] === filter[key]);
        if (match && (multi || updatedCount === 0)) {
          updatedCount++;
          return { ...record, ...updateData, updatedAt: new Date().toISOString() };
        }
        return record;
      });
      await this._writeCollectionFile(collection, records);
      return { updatedCount };
    } finally {
      this._releaseLock(collection);
    }
  }

  /**
   * Delete records matching a filter with transaction-like behavior
   */
  async delete(collection, filter, options = {}) {
    await this._acquireLock(collection);
    try {
      const { multi = true } = options;
      let records = await this._readCollectionFile(collection);
      let deletedCount = 0;
      const deletedRecords = [];
      
      console.log('🗑️ JsonDbDriver DELETE - Original records count:', records.length);
      console.log('🗑️ JsonDbDriver DELETE - Filter:', filter);
      console.log('🗑️ JsonDbDriver DELETE - Multi:', multi);
      
      const newRecords = records.filter(record => {
        const match = typeof filter === 'function' ? filter(record) : Object.keys(filter).every(key => {
          console.log(`🔍 Comparing filter[${key}] = "${filter[key]}" with record[${key}] = "${record[key]}"`);
          return record[key] === filter[key];
        });
        console.log(`🔍 Record ${record.id} (${record.name}) - Match: ${match}`);
        if (match && (multi || deletedCount === 0)) {
          deletedCount++;
          deletedRecords.push(record);
          console.log('🗑️ JsonDbDriver DELETE - Deleting record:', record.id, record.name);
          return false; // Remove this record
        }
        return true; // Keep this record
      });
      
      console.log('🗑️ JsonDbDriver DELETE - New records count:', newRecords.length);
      console.log('🗑️ JsonDbDriver DELETE - Deleted count:', deletedCount);
      
      // Write updated records file
      await this._writeCollectionFile(collection, newRecords);
      
      // Return deleted records for cascading operations
      return { 
        deletedCount,
        deletedRecords
      };
    } finally {
      this._releaseLock(collection);
    }
  }
}
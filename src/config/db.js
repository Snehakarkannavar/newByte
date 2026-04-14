// src/config/db.js
// MongoDB connection using mongoose. Optional: only used if DB_URI is set.
import mongoose from 'mongoose';
import { logger } from '../config/logger.js';

let connected = false;

export async function initDb() {
  const uri = process.env.DB_URI;
  if (!uri) {
    logger.warn('DB_URI not set; skipping Mongo connection');
    return;
  }
  if (connected) {
    return;
  }
  try {
    // Recommended options for modern mongoose
    await mongoose.connect(uri, {
      // bufferCommands: false, // optional
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      family: 4,
    });
    connected = true;
    const dbName = mongoose.connection?.name || '(unknown)';
    logger.info(`📦 Mongo connected: db=${dbName}`);

    mongoose.connection.on('disconnected', () => {
      connected = false;
      logger.warn('Mongo disconnected');
    });
    mongoose.connection.on('error', (err) => {
      logger.error('Mongo connection error:', err?.message || err);
    });
  } catch (err) {
    logger.error('Failed to connect to Mongo:', err?.message || err);
    throw err;
  }
}

export async function closeDb() {
  if (!connected) return;
  try {
    await mongoose.disconnect();
    connected = false;
    logger.info('📦 Mongo disconnected');
  } catch (err) {
    logger.error('Error during Mongo disconnect:', err?.message || err);
  }
}

export function isDbConnected() {
  return connected;
}

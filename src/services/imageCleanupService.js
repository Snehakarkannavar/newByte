import fs from 'fs';
import path from 'path';
import { getSvcRoot, getProjectImagesDir as getPIHelper } from '../utils/paths.js';
import { logger } from '../config/logger.js';
import { JsonDbDriver } from '../drivers/JsonDbDriver.js';

// Resolve service root similar to app.js
function getServiceRoot() {
  return getSvcRoot();
}

function getProjectImagesDir() {
  return getPIHelper();
}

async function readReferencedImages() {
  try {
    const db = new JsonDbDriver();
    const res = await db.read('folder', { limit: 100000 });
    const items = Array.isArray(res?.data) ? res.data : [];
    const refs = new Set();
    for (const it of items) {
      const url = it?.imageUrl;
      const data = it?.data;
      // Prefer imageUrl like "/projectImages/<file>"
      if (typeof url === 'string' && url.startsWith('/projectImages/')) {
        refs.add(url.replace('/projectImages/', ''));
      } else if (typeof data === 'string') {
        // Fallback if data stores filename
        refs.add(data);
      }
    }
    return refs;
  } catch (e) {
    logger.error('imageCleanupService: failed reading folder collection:', e);
    return new Set();
  }
}

export async function cleanupOrphanProjectImages() {
  const dir = getProjectImagesDir();
  try {
    if (!fs.existsSync(dir)) return { deleted: [], kept: [] };
    const referenced = await readReferencedImages();
    const allFiles = fs.readdirSync(dir).filter(f => fs.statSync(path.join(dir, f)).isFile());

    const deleted = [];
    const kept = [];

    for (const f of allFiles) {
      if (!referenced.has(f)) {
        try {
          fs.unlinkSync(path.join(dir, f));
          deleted.push(f);
        } catch (e) {
          logger.warn(`imageCleanupService: failed to delete ${f}:`, e);
          kept.push(f);
        }
      } else {
        kept.push(f);
      }
    }

    if (deleted.length) {
      logger.info(`imageCleanupService: removed ${deleted.length} orphan images`);
    } else {
      logger.info('imageCleanupService: no orphan images found');
    }

    return { deleted, kept };
  } catch (e) {
    logger.error('imageCleanupService: error during cleanup:', e);
    return { deleted: [], kept: [] };
  }
}

export function watchFolderJsonAndAutoCleanup() {
  try {
    const svcRoot = getServiceRoot();
    const folderPath = path.resolve(svcRoot, 'data', 'folder.json');
    if (!fs.existsSync(folderPath)) {
      logger.warn(`imageCleanupService: folder.json not found at ${folderPath}`);
      return;
    }

    let debounceTimer = null;
    const trigger = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        cleanupOrphanProjectImages().catch(() => {});
      }, 500);
    };

    fs.watch(folderPath, { persistent: false }, (eventType) => {
      if (eventType === 'change' || eventType === 'rename') {
        trigger();
      }
    });
    logger.info('imageCleanupService: watching folder.json for image cleanup');
  } catch (e) {
    logger.error('imageCleanupService: failed to set watcher:', e);
  }
}

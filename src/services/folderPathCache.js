// src/services/folderPathCache.js
// Build and maintain a cache of folderId -> hierarchical path (without root like 'Config')

import { promises as fs } from 'fs';
import path from 'path';
import cache from './cacheService.js';
import { getDataDir } from '../utils/paths.js';

const DATA_DIR = getDataDir();
const FOLDERS_FILE = path.join(DATA_DIR, 'folder.json');

export async function rebuildFolderPathsCache() {
  try {
    const raw = await fs.readFile(FOLDERS_FILE, 'utf8').catch(() => '[]');
    const folders = JSON.parse(raw || '[]');
    const byId = new Map(Array.isArray(folders) ? folders.map(f => [f.id, f]) : []);

    const cacheMap = {};

    const buildPathParts = (folderId) => {
      const parts = [];
      const visited = new Set();
      let cur = byId.get(folderId) || null;
      while (cur && !visited.has(cur.id)) {
        visited.add(cur.id);
        const title = (cur.title || '').trim();
        const isRootish = cur.parentId == null || cur.type === 'root' || title.toLowerCase() === 'config';
        if (!isRootish && title) parts.push(title);
        cur = cur.parentId ? byId.get(cur.parentId) || null : null;
      }
      return parts.reverse();
    };

    for (const f of byId.values()) {
      const parts = buildPathParts(f.id);
      const joined = parts.join('/');
      cacheMap[f.id] = joined; // may be '' for root
    }

    cache.set('folderPaths', cacheMap);
    return cacheMap;
  } catch (e) {
    // On error, set empty to avoid stale values
    cache.set('folderPaths', {});
    return {};
  }
}

export default { rebuildFolderPathsCache };

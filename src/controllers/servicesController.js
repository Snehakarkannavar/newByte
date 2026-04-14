// src/controllers/servicesController.js
import { promises as fs } from 'fs';
import path from 'path';
import cache from '../services/cacheService.js';
import { rebuildFolderPathsCache } from '../services/folderPathCache.js';
import { getDataDir, getProjectImagesDir } from '../utils/paths.js';

// Centralized, packaging-safe directories
const DATA_DIR = getDataDir();
const PROJECT_IMAGES_DIR = getProjectImagesDir();

const FILE_MAP = {
  sensors: 'sensors.json',
  folders: 'folder.json',
  preferences: 'preferences.json',
  placedSensors: 'placedSensors.json'
};

export async function ensureDataDir() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
  } catch (err) {
    // ignore if exists
  }
}

// --- Helper utilities for image/base64 handling ---
function isDataImageUri(str) {
  return typeof str === 'string' && /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(str);
}

function getExtFromMime(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('png')) return '.png';
  if (m.includes('jpeg') || m.includes('jpg')) return '.jpg';
  if (m.includes('gif')) return '.gif';
  if (m.includes('webp')) return '.webp';
  return '';
}

function mimeFromExt(ext) {
  const e = String(ext || '').toLowerCase();
  if (e === '.png') return 'image/png';
  if (e === '.jpg' || e === '.jpeg') return 'image/jpeg';
  if (e === '.gif') return 'image/gif';
  if (e === '.webp') return 'image/webp';
  return 'application/octet-stream';
}

function slugifyName(s = '') {
  return String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 60) || 'image';
}

async function ensureProjectImagesDir() {
  try {
    await fs.mkdir(PROJECT_IMAGES_DIR, { recursive: true });
  } catch (_) {
    // ignore
  }
}

async function writeDataUriToProjectImages(dataUri, baseNameHint) {
  const [meta, b64] = String(dataUri).split(',');
  const mimeMatch = /data:([^;]+);base64/i.exec(meta || '');
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const ext = getExtFromMime(mime) || '.png';
  const safeBase = slugifyName(baseNameHint);
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const fileName = `${safeBase}_${unique}${ext}`;
  const absPath = path.join(PROJECT_IMAGES_DIR, fileName);
  const buf = Buffer.from(b64 || '', 'base64');
  await ensureProjectImagesDir();
  await fs.writeFile(absPath, buf);
  return { fileName, imageUrl: `/projectImages/${fileName}` };
}

async function fileNameToDataUri(fileName) {
  try {
    const abs = path.join(PROJECT_IMAGES_DIR, fileName);
    const data = await fs.readFile(abs);
    const ext = path.extname(fileName);
    const mime = mimeFromExt(ext);
    const b64 = data.toString('base64');
    return `data:${mime};base64,${b64}`;
  } catch (_) {
    return fileName; // fallback to original
  }
}
/**
 * GET /api/services/point-config/by-id/:id
 */
export async function getPointConfigById(req, res) {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ success: false, message: 'id is required' });
    const placedSensorsPath = path.join(DATA_DIR, FILE_MAP.placedSensors);
    const list = await safeReadJson(placedSensorsPath, []);
    const cfg = Array.isArray(list) ? list.find((p) => String(p.id) === String(id)) : null;
    if (!cfg) return res.status(404).json({ success: false, message: `PointConfig not found for id ${id}` });
    return res.status(200).json({ success: true, data: cfg });
  } catch (error) {
    return res.status(500).json({ success: false, error: String(error) });
  }
}

/**
 * GET /api/services/point-config/by-point-name/:pointName
 */
export async function getPointConfigByPointName(req, res) {
  try {
    const { pointName } = req.params;
    if (!pointName) return res.status(400).json({ success: false, message: 'pointName is required' });
    const placedSensorsPath = path.join(DATA_DIR, FILE_MAP.placedSensors);
    const list = await safeReadJson(placedSensorsPath, []);
    const cfg = Array.isArray(list) ? list.find((p) => String(p.pointName || p.name) === String(pointName)) : null;
    if (!cfg) return res.status(404).json({ success: false, message: `PointConfig not found for pointName ${pointName}` });
    return res.status(200).json({ success: true, data: cfg });
  } catch (error) {
    return res.status(500).json({ success: false, error: String(error) });
  }
}

/**
 * GET /api/services/point-config/list?limit=20
 */
export async function listPointConfigs(req, res) {
  try {
    const limit = Math.max(1, Math.min(500, parseInt(req.query.limit || '20', 10)));
    const placedSensorsPath = path.join(DATA_DIR, FILE_MAP.placedSensors);
    const list = await safeReadJson(placedSensorsPath, []);
    const items = Array.isArray(list) ? list.slice(0, limit) : [];
    return res.status(200).json({ success: true, data: items, total: Array.isArray(list) ? list.length : 0 });
  } catch (error) {
    return res.status(500).json({ success: false, error: String(error) });
  }
}


// GET /api/services/cache-stats
export async function cacheStats(req, res) {
  try {
    // Compute from file, not cache
    const placedSensorsPath = path.join(DATA_DIR, FILE_MAP.placedSensors);
    const list = await safeReadJson(placedSensorsPath, []);
    const count = Array.isArray(list) ? list.length : 0;
    const unique = new Set();
    if (Array.isArray(list)) {
      for (const val of list) {
        if (val?.pointName) unique.add(val.pointName);
      }
    }
    return res.status(200).json({ success: true, data: { count, uniquePointNames: unique.size } });
  } catch (error) {
    return res.status(500).json({ success: false, error: String(error), message: 'Failed to read cache stats' });
  }
}

export async function exportFoldersData(req, res) {
  try {
    const foldersPath = path.join(DATA_DIR, FILE_MAP.folders);
    const folders = await safeReadJson(foldersPath, []);
    // Convert image filenames in folders.data to base64 data URIs for export
    const foldersForExport = await Promise.all(
      folders.map(async (f) => {
        const out = { ...(f || {}) };
        if (out && typeof out.data === 'string' && out.data && !isDataImageUri(out.data)) {
          // If looks like a filename, try convert to data URI
          const maybePath = out.data || '';
          if (!maybePath.startsWith('data:')) {
            out.data = await fileNameToDataUri(maybePath);
          }
        }
        return out;
      })
    );
    const timestamp = new Date().toISOString();

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=folders-backup-${timestamp}.json`);
    return res.status(200).json(foldersForExport);
  } catch (error) {
    return res.status(500).json({ success: false, error: String(error), message: 'Failed to export folders' });
  }
}
export async function safeReadJson(filePath, fallback = []) {
  try {
    const content = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(content);
    // Ensure array
    return Array.isArray(parsed) ? parsed : fallback;
  } catch (err) {
    // Missing file or invalid JSON -> fallback
    return fallback;
  }
}

export async function exportAllData(req, res) {
  try {
    // Read all four files in parallel; treat missing/invalid as []
    const sensorsPath = path.join(DATA_DIR, FILE_MAP.sensors);
    const foldersPath = path.join(DATA_DIR, FILE_MAP.folders);
    const preferencesPath = path.join(DATA_DIR, FILE_MAP.preferences);
    const placedSensorsPath = path.join(DATA_DIR, FILE_MAP.placedSensors);

    const [sensors, foldersRaw, preferences, placedSensors] = await Promise.all([
      safeReadJson(sensorsPath, []),
      safeReadJson(foldersPath, []),
      safeReadJson(preferencesPath, []),
      safeReadJson(placedSensorsPath, [])
    ]);

    // Convert folder image filenames to base64 data URIs in data field
    const folders = await Promise.all(
      foldersRaw.map(async (f) => {
        const out = { ...(f || {}) };
        if (out && typeof out.data === 'string' && out.data && !isDataImageUri(out.data)) {
          const maybePath = out.data || '';
          if (!maybePath.startsWith('data:')) {
            out.data = await fileNameToDataUri(maybePath);
          }
        }
        return out;
      })
    );

    // Build folder maps to compute hierarchical paths for placed sensors
    const folderById = new Map();
    for (const f of folders) {
      if (f && f.id) folderById.set(f.id, f);
    }
    function buildFolderPathParts(folderId) {
      const parts = [];
      const visited = new Set();
      let cur = folderById.get(folderId) || null;
      while (cur && !visited.has(cur.id)) {
        visited.add(cur.id);
        const title = (cur.title || '').trim();
        const isRootish = cur.parentId == null || cur.type === 'root' || title.toLowerCase() === 'config';
        if (!isRootish && title) parts.push(title);
        cur = cur.parentId ? folderById.get(cur.parentId) || null : null;
      }
      return parts.reverse();
    }
    const placedSensorsEnriched = Array.isArray(placedSensors)
      ? placedSensors.map((p) => {
          const parts = buildFolderPathParts(p.folderId);
          const folderPath = parts.join('/');
          const folderTitle = parts.length ? parts[parts.length - 1] : '';
          const ord = folderPath && p.pointName ? `${folderPath}/${p.pointName}` : (p.pointName || folderPath || '');
          return { ...p, folderPath, folderTitle, ord };
        })
      : [];

    const timestamp = new Date().toISOString();
    const payload = {
      timestamp,
      version: 1,
      sensors,
      folders,
      preferences,
      placedSensors: placedSensorsEnriched
    };

    // Set headers for download
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=iot-backup-${timestamp}.json`);

    return res.status(200).json(payload);
  } catch (error) {
    return res.status(500).json({ success: false, error: String(error), message: 'Failed to export data' });
  }
}

export async function importAllData(req, res) {
  try {
    await ensureDataDir();
    await ensureProjectImagesDir();

    // Accept either direct keys or { data: { ... }, options }
    const body = req.body || {};
    const payload = body.data && typeof body.data === 'object' ? body.data : body;
    const options = body.options || {};

    const results = {
      sensors: { written: 0 },
      folders: { written: 0 },
      preferences: { written: 0 },
      placedSensors: { written: 0 }
    };

    const writes = [];

    // Special handling for folders: overwrite file, preserve provided IDs/parentId, normalize images
    if (payload.folders || payload.folder) {
      const incoming = payload.folders ?? payload.folder;
      const toArray = Array.isArray(incoming) ? incoming : [incoming];
      // Flatten if nested children provided
      const flattenNodes = (nodes, parentId = null, acc = []) => {
        if (!Array.isArray(nodes)) return acc;
        for (const node of nodes) {
          if (!node || typeof node !== 'object') continue;
          const { children, ...rest } = node;
          const flatNode = { ...rest };
          if (parentId && flatNode.parentId == null) flatNode.parentId = parentId;
          acc.push(flatNode);
          if (children && typeof children === 'object') {
            const childArray = Array.isArray(children) ? children : Object.values(children);
            flattenNodes(childArray, node.id || flatNode.id || null, acc);
          }
        }
        return acc;
      };
      const incomingArray = flattenNodes(toArray).length ? flattenNodes(toArray) : toArray;

      const foldersPath = path.join(DATA_DIR, FILE_MAP.folders);

      // Optional: backup existing before overwriting if requested
      if (options && options.backup === true) {
        try {
          const raw = await fs.readFile(foldersPath, 'utf-8').catch(() => '');
          if (raw && raw.trim().length) {
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const backupPath = path.join(DATA_DIR, `folder.backup-${timestamp}.json`);
            await fs.writeFile(backupPath, raw, 'utf-8');
          }
        } catch (_) {
          // ignore backup failures
        }
      }

      const nowIso = new Date().toISOString();
      const normalized = [];
      for (const f of incomingArray) {
        const n = { ...(f || {}) };
        let dataField = typeof n.data === 'string' ? n.data : '';
        let hasImage = Boolean(n.hasImage);
        let imageUrl = n.imageUrl || null;
        try {
          if (isDataImageUri(dataField)) {
            const baseNameHint = n.title || n.name || 'folder';
            const saved = await writeDataUriToProjectImages(dataField, baseNameHint);
            dataField = saved.fileName;
            imageUrl = saved.imageUrl;
            hasImage = true;
          } else if (dataField && !dataField.startsWith('data:')) {
            hasImage = true;
            imageUrl = `/projectImages/${dataField}`;
          }
        } catch (_) {
          // keep as-is on failure
        }

        normalized.push({
          id: n.id, // preserve provided id
          title: n.title || n.name || 'Imported Folder',
          icon: n.icon || 'folder',
          viewType: n.viewType || 'grid',
          data: dataField,
          parentId: n.parentId ?? null, // preserve provided parent link
          type: n.type || 'folder',
          expanded: Boolean(n.expanded),
          hasImage: Boolean(hasImage),
          imageUrl: imageUrl,
          children: {},
          createdAt: n.createdAt || nowIso,
          updatedAt: nowIso,
          createdBy: n.createdBy || 'import',
          isUserCreated: n.isUserCreated !== undefined ? n.isUserCreated : true,
        });
      }

      await fs.writeFile(foldersPath, JSON.stringify(normalized, null, 2), 'utf-8');
      results.folders = { written: normalized.length };
      // Rebuild folderPaths cache so computed ORDs reflect new hierarchy immediately
      try {
        await rebuildFolderPathsCache();
      } catch (_) {
        // ignore cache rebuild failures; service can continue
      }
    }

    // Default handling for other sections (sensors, preferences, placedSensors)
    for (const key of Object.keys(FILE_MAP)) {
      if (key === 'folders') continue; // already handled
      if (Object.prototype.hasOwnProperty.call(payload, key)) {
        let section = payload[key];
        if (!Array.isArray(section)) section = [];
        const destPath = path.join(DATA_DIR, FILE_MAP[key]);
        const json = JSON.stringify(section, null, 2);
        writes.push(
          fs.writeFile(destPath, json, 'utf-8').then(() => {
            results[key] = { written: section.length };
          })
        );
      }
    }

    if (writes.length) await Promise.all(writes);

    return res.status(200).json({
      success: true,
      message: 'Import completed successfully',
      data: results,
      options
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: String(error), message: 'Failed to import data' });
  }
}

// Note: rebuildClassifications endpoint removed as classificationService is not in use

// Controller for CRUD operations on folder.json
import { JsonDbDriver } from '../drivers/JsonDbDriver.js';
import { promises as fs } from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { rebuildFolderPathsCache } from '../services/folderPathCache.js';
import { getDataDir, getProjectImagesDir } from '../utils/paths.js';
import cache from '../services/cacheService.js';

// Resolve data directory from centralized, packaging-safe paths
const DATA_DIR = getDataDir();
const db = new JsonDbDriver({ dataFolder: DATA_DIR });
const COLLECTION = 'folder';
const PROJECT_IMAGES_DIR = getProjectImagesDir();

function isHttpUrl(str) {
  return typeof str === 'string' && /^https?:\/\//i.test(str);
}

// --- Helpers for base64 image handling and filenames ---
function isDataImageUri(str) {
  return typeof str === 'string' && /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(str);
}

function getExtFromMime(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('png')) return '.png';
  if (m.includes('jpeg') || m.includes('jpg')) return '.jpg';
  if (m.includes('gif')) return '.gif';
  if (m.includes('webp')) return '.webp';
  return '.png';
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

async function writeDataUriToExactFile(dataUri, absTargetPath) {
  const [meta, b64] = String(dataUri).split(',');
  const buf = Buffer.from(b64 || '', 'base64');
  await ensureProjectImagesDir();
  await fs.writeFile(absTargetPath, buf);
}

function extractImageFileName(folder) {
  if (!folder || typeof folder !== 'object') return null;
  // Preferred: folder.data stores just the filename per our standard
  const dataVal = folder.data;
  if (typeof dataVal === 'string' && dataVal && !dataVal.startsWith('data:') && !isHttpUrl(dataVal) && !dataVal.includes('..')) {
    // If it looks like a path '/projectImages/xyz.png', take basename
    const base = dataVal.startsWith('/projectImages/') ? path.basename(dataVal) : dataVal;
    return base;
  }
  // Fallback to imageUrl if present
  const url = folder.imageUrl;
  if (typeof url === 'string' && url.startsWith('/projectImages/')) {
    return path.basename(url);
  }
  return null;
}

// Helper function to recalculate ORDs for all placed sensors
async function triggerOrdRecalculation() {
  try {
    const placedSensorsDb = new JsonDbDriver({ dataFolder: DATA_DIR });
    const sensorsResult = await placedSensorsDb.read('placedSensors', {});
    const sensors = sensorsResult.data || [];
    
    // Build ORD for each sensor using the updated folder cache
    const folderPaths = cache.get('folderPaths') || {};
    const updatedSensors = [];
    
    for (const sensor of sensors) {
      const point = (sensor.pointName || sensor.name || '').toString().trim();
      let ord = '';
      
      try {
        let pathFromCache = folderPaths[sensor.folderId] || '';
        if (typeof pathFromCache === 'string') {
          pathFromCache = pathFromCache.replace(/\\+/g, '/');
        }
        
        if (!pathFromCache || pathFromCache === '/' || pathFromCache.trim() === '') {
          ord = point ? `/${point}` : '';
        } else {
          const base = pathFromCache.endsWith('/') ? pathFromCache.slice(0, -1) : pathFromCache;
          ord = `${base.startsWith('/') ? base : '/' + base}/${point}`;
          ord = ord.replace(/\/+/g, '/');
        }
      } catch {
        ord = point ? `/${point}` : '';
      }
      
      if (sensor.ord !== ord) {
        updatedSensors.push({ ...sensor, ord });
      }
    }
    
    // Update sensors with new ORDs
    for (const updatedSensor of updatedSensors) {
      await placedSensorsDb.update('placedSensors', { id: updatedSensor.id }, { ord: updatedSensor.ord });
    }
    
    console.log(`Updated ORD for ${updatedSensors.length} placed sensors after folder change`);
  } catch (error) {
    console.error('Error recalculating ORDs:', error);
  }
}

export async function getFolders(req, res) {
  try {
    const result = await db.read(COLLECTION, {});
    console.log("Fetching folders:", result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
}

export async function getFolderById(req, res) {
  try {
    const { id } = req.params;
    const result = await db.read(COLLECTION, { filter: { id } });
    if (result.data.length === 0) return res.status(404).json({ success: false, error: 'Folder not found' });
    res.json({ success: true, data: result.data[0], message: 'Folder retrieved successfully' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
}

export async function createFolder(req, res) {
  try {
    const folderData = req.body;
    
    // Generate UUID v4 for user-created folders
    const newId = uuidv4();
    
    // Prepare folder object with proper structure
    const folder = {
      id: newId,
      title: folderData.title || 'New Folder',
      icon: folderData.icon || 'folder',
      viewType: folderData.viewType || 'grid',
      data: folderData.data || '', // Store image file path here
      parentId: folderData.parentId || 'config-root-folder',
      type: folderData.type || 'folder',
      expanded: folderData.expanded || false,
      hasImage: folderData.hasImage || false,
      imageUrl: folderData.imageUrl || null,
      children: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    
    // Image handling rules:
    // 1) If explicit imageUrl is provided, respect it and mark hasImage
    // 2) Else if data is provided and not base64:
    //    - if data starts with 'http', 'https', or '/projectImages/', use as-is in imageUrl
    //    - otherwise treat as filename relative to projectImages
    if (folderData.imageUrl && typeof folderData.imageUrl === 'string') {
      folder.hasImage = true;
      folder.imageUrl = folderData.imageUrl;
    } else if (folderData.data && !String(folderData.data).startsWith('data:image')) {
      folder.hasImage = true;
      const val = String(folderData.data);
      const isAbsolute = /^https?:\/\//i.test(val);
      const isPrefixed = val.startsWith('/projectImages/');
      folder.imageUrl = isAbsolute || isPrefixed ? val : `/projectImages/${val}`;
    }
    
    console.log('Creating folder with data:', {
      id: folder.id,
      title: folder.title,
      parentId: folder.parentId,
      hasImage: folder.hasImage,
      dataLength: folder.data ? folder.data.length : 0
    });
    
    const created = await db.create(COLLECTION, folder);
    // Rebuild folder path cache to reflect new names/paths
    try { await rebuildFolderPathsCache(); } catch (_) {}
    res.status(201).json({ success: true, data: created, message: 'Folder created successfully' });
  } catch (err) {
    console.error('Error creating folder:', err);
    res.status(400).json({ success: false, error: err.message });
  }
}

export async function updateFolder(req, res) {
  try {
    const { id } = req.params;
    const update = req.body;
    
    // Add updated timestamp
    update.updatedAt = new Date().toISOString();

    // Load existing folder to support image overwrite with same filename
    const existingRes = await db.read(COLLECTION, { filter: { id } });
    const existing = existingRes && Array.isArray(existingRes.data) && existingRes.data.length ? existingRes.data[0] : null;

    // Image handling rules for update:
    // - If update.data is a base64 data URI, overwrite the existing image file (same name) or create a stable name
    // - Else, respect explicit imageUrl or filename in data
    if (isDataImageUri(update.data)) {
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Folder not found' });
      }
      // Determine target filename: prefer existing filename; otherwise derive stable name from title+id
      let targetFileName = extractImageFileName(existing);
      if (!targetFileName) {
        const base = slugifyName(existing.title || 'folder');
        // Infer extension from data URI
        const mimeMatch = /data:([^;]+);base64/i.exec(String(update.data).split(',')[0] || '');
        const ext = getExtFromMime(mimeMatch ? mimeMatch[1] : 'image/png');
        targetFileName = `${base}_${existing.id}${ext}`;
      }
      const absTarget = path.join(PROJECT_IMAGES_DIR, targetFileName);
      await writeDataUriToExactFile(update.data, absTarget);
      // Preserve filename/id; normalize fields
      update.data = targetFileName;
      update.hasImage = true;
      update.imageUrl = `/projectImages/${targetFileName}`;
    } else if (typeof update.imageUrl === 'string' && update.imageUrl) {
      update.hasImage = true;
    } else if (update.data && !String(update.data).startsWith('data:image')) {
      update.hasImage = true;
      const val = String(update.data);
      const isAbsolute = /^https?:\/\//i.test(val);
      const isPrefixed = val.startsWith('/projectImages/');
      update.imageUrl = isAbsolute || isPrefixed ? val : `/projectImages/${val}`;
    }
    
    console.log('Updating folder:', {
      id,
      updateKeys: Object.keys(update),
      hasImageFile: update.data && !update.data.startsWith('data:image')
    });
    
    const result = await db.update(COLLECTION, { id }, update);
    if (result.updatedCount === 0) return res.status(404).json({ success: false, error: 'Folder not found' });
    
    // Rebuild folder path cache so any name/path changes propagate
    try { 
      await rebuildFolderPathsCache(); 
      // Also trigger ORD recalculation for all placed sensors
      await triggerOrdRecalculation();
    } catch (e) {
      console.warn('Failed to rebuild cache or recalculate ORDs after folder update:', e.message);
    }
    
    res.json({ success: true, data: { updatedCount: result.updatedCount }, message: 'Folder updated successfully' });
  } catch (err) {
    console.error('Error updating folder:', err);
    res.status(400).json({ success: false, error: err.message });
  }
}

export async function deleteFolder(req, res) {
  try {
    const { id } = req.params;
    
    console.log('Deleting folder:', id);
    
    // First, get all folders to find children
    const allFolders = await db.read(COLLECTION, {});
    const foldersToDelete = [];
    const deleteIdSet = new Set();
    
    // Find all children recursively
    const findChildren = (parentId) => {
      const children = allFolders.data.filter(folder => folder.parentId === parentId);
      children.forEach(child => {
        foldersToDelete.push(child.id);
        deleteIdSet.add(child.id);
        findChildren(child.id); // Recursive call for nested children
      });
    };
    
    // Add the main folder and all its children
    foldersToDelete.push(id);
    deleteIdSet.add(id);
    findChildren(id);
    
    console.log('Folders to delete (including children):', foldersToDelete);
    // Determine image files that can be safely removed (not referenced by remaining folders)
    const allData = Array.isArray(allFolders.data) ? allFolders.data : [];
    const candidateFiles = new Set();
    for (const fid of foldersToDelete) {
      const f = allData.find(x => x.id === fid);
      const file = extractImageFileName(f);
      if (file) candidateFiles.add(file);
    }
    // Build a reference count for remaining folders (not being deleted)
    const remaining = allData.filter(f => !deleteIdSet.has(f.id));
    const stillUsed = new Set();
    for (const f of remaining) {
      const file = extractImageFileName(f);
      if (file) stillUsed.add(file);
    }

    // Delete all folders (parent and children) in a single operation
    const result = await db.delete(
      COLLECTION,
      (record) => foldersToDelete.includes(record.id),
      { multi: true }
    );
    const totalDeleted = result.deletedCount;

    if (totalDeleted === 0) {
      return res.status(404).json({ success: false, error: 'Folder not found' });
    }
    
    // Wait a short time for file operations to complete
    await new Promise(resolve => setTimeout(resolve, 100));

    // Remove image files that are no longer referenced by any remaining folder
    for (const file of candidateFiles) {
      if (stillUsed.has(file)) continue; // still referenced somewhere else
      const abs = path.join(PROJECT_IMAGES_DIR, file);
      try {
        await fs.unlink(abs);
        console.log('Deleted image file:', abs);
      } catch (e) {
        // Ignore if missing or cannot delete
        if (e && e.code !== 'ENOENT') {
          console.warn('Failed to delete image file:', abs, e.message);
        }
      }
    }
    
    // Cascade delete: remove placed sensors under these folders
    let deletedPlacedCount = 0;
    try {
      for (const folderId of deleteIdSet) {
        const r = await db.delete('placedSensors', { folderId });
        if (r && typeof r.deletedCount === 'number') deletedPlacedCount += r.deletedCount;
      }
      if (deletedPlacedCount > 0) {
        console.log(`Deleted ${deletedPlacedCount} placed sensors linked to deleted folders`);
      }
    } catch (e) {
      console.warn('Failed cascading delete of placed sensors for folders:', e.message);
    }
    
    // Rebuild folder path cache after deletion to clear any stale paths
    try { await rebuildFolderPathsCache(); } catch (_) {}
    res.json({ 
      success: true, 
      data: { deletedCount: totalDeleted, deletedFolders: foldersToDelete, deletedPlacedSensors: deletedPlacedCount }, 
      message: `Folder and ${totalDeleted - 1} children deleted successfully${deletedPlacedCount ? `, and ${deletedPlacedCount} placed sensors removed` : ''}` 
    });
  } catch (err) {
    console.error('Error deleting folder:', err);
    res.status(400).json({ success: false, error: err.message });
  }
}

/**
 * Get all user-created folders
 */
export async function getUserCreatedFolders(req, res) {
  try {
    const { sortBy, sortOrder, page, limit } = req.query;
    const result = await db.read('user_created_folders', {
      sortBy: sortBy || 'createdAt',
      sortOrder: sortOrder || 'desc',
      page: page ? parseInt(page) : 1,
      limit: limit ? parseInt(limit) : 100,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * Get folder hierarchy (tree structure)
 */
export async function getFolderHierarchy(req, res) {
  try {
    const { rootId } = req.query;
    const result = await db.read(COLLECTION, {});
    
    console.log('Getting folder hierarchy:', {
      totalFolders: result?.data?.length || result?.length || 0,
      rootId
    });
    
    // If we have data, return it directly
    // The frontend expects the raw folder structure
    if (result && result.data) {
      res.json({ success: true, data: result.data, message: 'Folder hierarchy retrieved successfully' });
    } else {
      // Return the result as-is if it's already in the expected format
      res.json({ success: true, data: result, message: 'Folder hierarchy retrieved successfully' });
    }
  } catch (err) {
    console.error('Error fetching folder hierarchy:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * Get folder with image data (specifically for viewing)
 */
export async function getFolderWithImage(req, res) {
  try {
    const { id } = req.params;
    const result = await db.read(COLLECTION, { filter: { id } });
    
    if (result.data.length === 0) {
      return res.status(404).json({ success: false, error: 'Folder not found' });
    }
    
    const folder = result.data[0];
    
    // If folder has image file path, include it in response
    const responseData = {
      ...folder,
      imageData: folder.data && !folder.data.startsWith('data:image') ? folder.data : null
    };
    
    res.json({ 
      success: true, 
      data: responseData, 
      message: 'Folder with image data retrieved successfully' 
    });
  } catch (err) {
    console.error('Error fetching folder with image:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * Upload and update folder image (file path)
 */
export async function updateFolderImage(req, res) {
  try {
    const { id } = req.params;
    const { imagePath } = req.body;
    
    if (!imagePath) {
      return res.status(400).json({ success: false, error: 'Image path is required' });
    }
    
    const update = {
      data: imagePath,
      hasImage: true,
      imageUrl: `/projectImages/${imagePath}`,
      updatedAt: new Date().toISOString()
    };
    
    const result = await db.update(COLLECTION, { id }, update);
    
    if (result.updatedCount === 0) {
      return res.status(404).json({ success: false, error: 'Folder not found' });
    }
    
    // Rebuild path cache just in case any derived path references include image metadata
    try { await rebuildFolderPathsCache(); } catch (_) {}
    res.json({ 
      success: true, 
      data: { 
        updatedCount: result.updatedCount
      }, 
      message: 'Folder image updated successfully' 
    });
  } catch (err) {
    console.error('Error updating folder image:', err);
    res.status(400).json({ success: false, error: err.message });
  }
}
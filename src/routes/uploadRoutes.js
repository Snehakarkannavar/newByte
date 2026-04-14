import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { getSvcRoot } from '../utils/paths.js';
import { v4 as uuidv4 } from 'uuid';
import http from 'http';
import https from 'https';

const router = express.Router();

// Multer storage to temp memory; we'll move and rename manually
const storage = multer.memoryStorage();
const upload = multer({ storage });

// Helper: ensure directory exists
function ensureDirSync(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

// Resolve service root via centralized helper (packaging-safe)
function getServiceRoot() {
  return getSvcRoot();
}

function getExtensionFromOriginalName(name = '') {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

// POST /upload - accepts multipart/form-data
// fields: image(file), folderName(string), title(string), parentId(string)
router.post('/upload', upload.single('image'), async (req, res) => {
  try {
    const { folderName = '', title = '', parentId = 'config-root-folder' } = req.body || {};
    if (!req.file) {
      return res.status(400).json({ error: 'Image file is required under field "image"' });
    }
    if (!folderName) {
      return res.status(400).json({ error: 'folderName is required' });
    }
    if (!title) {
      return res.status(400).json({ error: 'title is required' });
    }

    // Prepare paths - save to iot-simulator-svc/data/projectImages/
    const svcRoot = getServiceRoot();
    const imagesDir = path.join(svcRoot, 'data', 'projectImages');
    ensureDirSync(imagesDir);

    // Filenames and IDs
    const imageId = uuidv4();
    const entryId = uuidv4();

    // Determine extension from original filename or mimetype
    let ext = getExtensionFromOriginalName(req.file.originalname);
    if (!ext) {
      const mime = req.file.mimetype || '';
      const map = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/svg+xml': 'svg', 'image/tiff': 'tiff', 'image/heic': 'heic', 'image/heif': 'heif' };
      ext = map[mime] || 'jpg';
    }

    // Final filename and absolute path
    const safeFolderName = String(folderName).replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `${safeFolderName}_${imageId}.${ext}`;
    const absPath = path.join(imagesDir, fileName);

    // Write the file from buffer (never store base64)
    fs.writeFileSync(absPath, req.file.buffer);

    // Build JSON entry matching existing folder.json structure
    const nowIso = new Date().toISOString();
    const entry = {
      id: entryId,
      title: String(title),
      icon: "folder",
      viewType: "grid",
      data: fileName, // Store filename instead of base64
      parentId: parentId ? String(parentId) : null,
      type: "folder",
      expanded: false,
      hasImage: true,
      imageUrl: `/projectImages/${fileName}`,
      children: {},
      createdAt: nowIso,
      updatedAt: nowIso
    };

    // Update folder.json in iot-simulator-svc/data/
    const folderJsonPath = path.join(svcRoot, 'data', 'folder.json');
    let list = [];
    if (fs.existsSync(folderJsonPath)) {
      try {
        const raw = fs.readFileSync(folderJsonPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) list = parsed;
      } catch (_) { /* ignore and overwrite with array */ }
    }
    list.push(entry);
    fs.writeFileSync(folderJsonPath, JSON.stringify(list, null, 2), 'utf8');

    return res.status(201).json(entry);
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
});

// POST /upload/:id - update existing folder's image via multipart/form-data
// fields: image(file), folderName(string), title(string)
router.post('/upload/:id', upload.single('image'), async (req, res) => {
  try {
    const { id } = req.params;
    const { folderName = '', title = '' } = req.body || {};
    if (!req.file) {
      return res.status(400).json({ error: 'Image file is required under field "image"' });
    }
    if (!id) {
      return res.status(400).json({ error: 'Folder id is required in URL' });
    }

    // Prepare paths - save to iot-simulator-svc/data/projectImages/
    const svcRoot = getServiceRoot();
    const imagesDir = path.join(svcRoot, 'data', 'projectImages');
    ensureDirSync(imagesDir);

    // Determine extension from original filename or mimetype
    let ext = getExtensionFromOriginalName(req.file.originalname);
    if (!ext) {
      const mime = req.file.mimetype || '';
      const map = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/svg+xml': 'svg', 'image/tiff': 'tiff', 'image/heic': 'heic', 'image/heif': 'heif' };
      ext = map[mime] || 'jpg';
    }

    const imageId = uuidv4();
    const safeFolderName = String(folderName || title || 'folder').replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `${safeFolderName}_${imageId}.${ext}`;
    const absPath = path.join(imagesDir, fileName);

    fs.writeFileSync(absPath, req.file.buffer);

    // Update existing folder entry in folder.json
    const folderJsonPath = path.join(svcRoot, 'data', 'folder.json');
    if (!fs.existsSync(folderJsonPath)) {
      return res.status(404).json({ error: 'folder.json not found' });
    }

    let list = [];
    try {
      const raw = fs.readFileSync(folderJsonPath, 'utf8');
      list = JSON.parse(raw);
    } catch (e) {
      return res.status(500).json({ error: 'Failed to read folder.json' });
    }

    const idx = Array.isArray(list) ? list.findIndex(f => f.id === id) : -1;
    if (idx === -1) {
      return res.status(404).json({ error: 'Folder not found' });
    }

    const nowIso = new Date().toISOString();
    const updated = {
      ...list[idx],
      // keep title if provided
      title: title ? String(title) : list[idx].title,
      data: fileName,
      hasImage: true,
      imageUrl: `/projectImages/${fileName}`,
      updatedAt: nowIso
    };

    list[idx] = updated;
    fs.writeFileSync(folderJsonPath, JSON.stringify(list, null, 2), 'utf8');

    return res.status(200).json({ success: true, data: updated, message: 'Folder image updated successfully' });
  } catch (err) {
    console.error('Upload update error:', err);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Helper: download buffer from http(s) URL
function fetchBufferFromUrl(url) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    client.get(url, (resp) => {
      if (resp.statusCode && resp.statusCode >= 400) {
        reject(new Error(`HTTP ${resp.statusCode}`));
        resp.resume();
        return;
      }
      const data = [];
      resp.on('data', (chunk) => data.push(chunk));
      resp.on('end', () => resolve(Buffer.concat(data)));
    }).on('error', reject);
  });
}

// Normalize local path inputs, supports file:/// and Windows backslashes
function normalizeLocalPath(input) {
  if (!input) return '';
  let p = input.trim();
  if (p.toLowerCase().startsWith('file://')) {
    p = p.replace(/^file:\/\//i, '');
    if (p.startsWith('/') && /^[A-Za-z]:\//.test(p.slice(1))) {
      p = p.slice(1);
    }
  }
  // Convert backslashes to forward slashes for normalization
  if (p.includes('\\')) {
    p = p.replace(/\\/g, '/');
  }
  return p;
}

// POST /import-image - body: { source, folderName?, title? }
// Copies image from local absolute path or remote URL to projectImages and returns { fileName, imageUrl }
router.post('/import-image', async (req, res) => {
  try {
    const { source, folderName = 'folder', title = '' } = req.body || {};
    if (!source || typeof source !== 'string') {
      return res.status(400).json({ success: false, error: 'source is required' });
    }
    const svcRoot = getServiceRoot();
    const imagesDir = path.join(svcRoot, 'data', 'projectImages');
    ensureDirSync(imagesDir);

    let buffer;
    let ext = '';
    const trimmed = source.trim();
    const isHttp = /^https?:\/\//i.test(trimmed);
    if (isHttp) {
      buffer = await fetchBufferFromUrl(trimmed);
      const urlPath = new URL(trimmed).pathname || '';
      ext = getExtensionFromOriginalName(urlPath) || 'jpg';
    } else {
      const local = normalizeLocalPath(trimmed);
      if (!path.isAbsolute(local)) {
        return res.status(400).json({ success: false, error: 'Local source path must be absolute' });
      }
      if (!fs.existsSync(local)) {
        return res.status(404).json({ success: false, error: 'Local source file not found' });
      }
      buffer = fs.readFileSync(local);
      ext = getExtensionFromOriginalName(local) || 'jpg';
    }

    const imageId = uuidv4();
    const safeFolderName = String(folderName || title || 'folder').replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `${safeFolderName}_${imageId}.${ext}`;
    const absPath = path.join(imagesDir, fileName);
    fs.writeFileSync(absPath, buffer);

    return res.status(201).json({ success: true, data: { fileName, imageUrl: `/projectImages/${fileName}` } });
  } catch (err) {
    console.error('Import-image error:', err);
    return res.status(500).json({ success: false, error: 'Internal Server Error' });
  }
});

// POST /import-image/:id - body: { source, title? }
// Copies image and updates target folder's image fields
router.post('/import-image/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { source, title = '' } = req.body || {};
    if (!id) return res.status(400).json({ success: false, error: 'Folder id is required' });
    if (!source || typeof source !== 'string') return res.status(400).json({ success: false, error: 'source is required' });

    const svcRoot = getServiceRoot();
    const imagesDir = path.join(svcRoot, 'data', 'projectImages');
    ensureDirSync(imagesDir);

    let buffer;
    let ext = '';
    const trimmed = source.trim();
    const isHttp = /^https?:\/\//i.test(trimmed);
    if (isHttp) {
      buffer = await fetchBufferFromUrl(trimmed);
      const urlPath = new URL(trimmed).pathname || '';
      ext = getExtensionFromOriginalName(urlPath) || 'jpg';
    } else {
      const local = normalizeLocalPath(trimmed);
      if (!path.isAbsolute(local)) {
        return res.status(400).json({ success: false, error: 'Local source path must be absolute' });
      }
      if (!fs.existsSync(local)) {
        return res.status(404).json({ success: false, error: 'Local source file not found' });
      }
      buffer = fs.readFileSync(local);
      ext = getExtensionFromOriginalName(local) || 'jpg';
    }

    const imageId = uuidv4();
    const safeFolderName = String(title || 'folder').replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `${safeFolderName}_${imageId}.${ext}`;
    const absPath = path.join(imagesDir, fileName);
    fs.writeFileSync(absPath, buffer);

    // Update folder.json
    const folderJsonPath = path.join(svcRoot, 'data', 'folder.json');
    if (!fs.existsSync(folderJsonPath)) {
      return res.status(404).json({ success: false, error: 'folder.json not found' });
    }
    let list = [];
    try {
      list = JSON.parse(fs.readFileSync(folderJsonPath, 'utf8'));
    } catch (e) {
      return res.status(500).json({ success: false, error: 'Failed to read folder.json' });
    }
    const idx = Array.isArray(list) ? list.findIndex(f => f.id === id) : -1;
    if (idx === -1) return res.status(404).json({ success: false, error: 'Folder not found' });

    const nowIso = new Date().toISOString();
    const updated = {
      ...list[idx],
      data: fileName,
      hasImage: true,
      imageUrl: `/projectImages/${fileName}`,
      updatedAt: nowIso
    };
    list[idx] = updated;
    fs.writeFileSync(folderJsonPath, JSON.stringify(list, null, 2), 'utf8');

    return res.status(200).json({ success: true, data: updated, message: 'Folder image imported successfully' });
  } catch (err) {
    console.error('Import-image update error:', err);
    return res.status(500).json({ success: false, error: 'Internal Server Error' });
  }
});

export default router;

import express from 'express';
import fs from 'fs';
import path from 'path';
import { promises as fsp } from 'fs';

const router = express.Router();

async function ensureDir(dir) { await fsp.mkdir(dir, { recursive: true }); }
function slugify(s = '') {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').substring(0, 60) || 'model';
}
function isGltfPath(p) { return typeof p === 'string' && p.toLowerCase().endsWith('.gltf'); }

async function copyDirRecursive(srcDir, destDir) {
  await ensureDir(destDir);
  const entries = await fsp.readdir(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      await copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      await ensureDir(path.dirname(destPath));
      await fsp.copyFile(srcPath, destPath);
    }
  }
}

async function findGltfInDir(dir) {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  let fallback = null;
  for (const entry of entries) {
    const p = path.join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === 'scene.gltf') return p;
    if (entry.isFile() && entry.name.toLowerCase().endsWith('.gltf')) fallback = fallback || p;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const nested = await findGltfInDir(path.join(dir, entry.name));
      if (nested) return nested;
    }
  }
  return fallback;
}

// POST /api/import-local-model
router.post('/import-local-model', async (req, res) => {
  try {
    const { modelLocalPath, destName } = req.body || {};
    if (!modelLocalPath || typeof modelLocalPath !== 'string') {
      return res.status(400).json({ success: false, error: 'modelLocalPath is required' });
    }

    // data dir for this backend
    const repoRoot = process.cwd();
    const dataDir = path.resolve(repoRoot, 'data');
    const modelsDir = path.join(dataDir, 'models');
    await ensureDir(modelsDir);

    const absProvided = path.resolve(modelLocalPath);
    if (!fs.existsSync(absProvided)) {
      return res.status(400).json({ success: false, error: 'Provided local path does not exist' });
    }

    const stat = fs.statSync(absProvided);
    let modelAbsPath;

    if (stat.isDirectory()) {
      const folderName = slugify(destName || path.basename(absProvided));
      const destDir = path.join(modelsDir, folderName);
      await copyDirRecursive(absProvided, destDir);
      modelAbsPath = await findGltfInDir(destDir);
      if (!modelAbsPath) {
        return res.status(400).json({ success: false, error: 'No .gltf found in the provided folder' });
      }
    } else if (isGltfPath(absProvided)) {
      const folderName = slugify(destName || path.basename(absProvided, path.extname(absProvided)));
      const destDir = path.join(modelsDir, folderName);
      await ensureDir(destDir);
      const destPath = path.join(destDir, path.basename(absProvided));
      await fsp.copyFile(absProvided, destPath);
      modelAbsPath = destPath;
    } else {
      return res.status(400).json({ success: false, error: 'Path must be a .gltf file or a folder containing a GLTF package' });
    }

    const relFromData = path.relative(dataDir, modelAbsPath).split(path.sep).join('/');
    return res.status(200).json({ success: true, modelPath: relFromData });
  } catch (err) {
    console.error('import-local-model error:', err);
    return res.status(500).json({ success: false, error: err.message || 'Failed to import local model' });
  }
});

export default router;

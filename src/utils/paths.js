// src/utils/paths.js (ESM)
// Centralized, packaging-safe path helpers for service root and common directories

import path from 'path';
import fs from 'fs';

// Resolve the service root robustly across dev, embedded Node, and pkg executables
export function getSvcRoot() {
  // When packaged by pkg, execPath points to the .exe; its directory is the app root
  if (process.pkg) return path.dirname(process.execPath);
  // In normal Node runs, prefer the current working directory as the app root
  // This matches typical service startup from the project root
  const cwd = process.cwd();
  // If someone starts the server from the release folder, normalize root to its parent
  const base = path.basename(cwd).toLowerCase();
  if (base === 'release') return path.resolve(cwd, '..');
  return cwd;
}

export function getDataDir() {
  const svcRoot = getSvcRoot();
  const cwd = process.cwd();
  
  // Check if we're running from the release directory
  const isRunningFromRelease = cwd.includes('release') || 
                               (process.execPath && process.execPath.includes('release')) ||
                               svcRoot.includes('release');
  
  console.log(' [getDataDir] Service Root:', svcRoot);
  console.log(' [getDataDir] Process CWD:', cwd);
  console.log(' [getDataDir] Process execPath:', process.execPath);
  console.log(' [getDataDir] Is running from release:', isRunningFromRelease);
  
  let candidates = [];
  
  if (isRunningFromRelease) {
    // If running from release directory, use release/data
    candidates = [
      path.resolve(cwd, 'data'),  // release/data
      path.resolve(svcRoot, 'release', 'data'),  // fallback
      path.resolve(svcRoot, 'data'),  // main project data as last resort
    ];
  } else {
    // For development, use main project data directory
    candidates = [
      path.resolve(svcRoot, 'data'),  // main project data
      path.resolve(svcRoot, '..', 'data'),  // parent directory data
      process.execPath ? path.resolve(path.dirname(process.execPath), '..', 'data') : null,
    ];
  }
  
  candidates = candidates.filter(Boolean);
  console.log(' [getDataDir] Candidates:', candidates);

  // A directory "looks valid" if it exists and contains at least one of our known files
  const looksValid = (dir) => {
    try {
      if (!fs.existsSync(dir)) {
        console.log(` [getDataDir] Directory does not exist: ${dir}`);
        return false;
      }
      const required = ['sensors.json', 'folder.json', 'placedSensors.json'];
      const existingFiles = required.filter(f => fs.existsSync(path.join(dir, f)));
      const hasFiles = existingFiles.length > 0;
      console.log(` [getDataDir] Checking ${dir}: exists=true, files=[${existingFiles.join(', ')}], hasFiles=${hasFiles}`);
      return hasFiles;
    } catch (error) {
      console.log(` [getDataDir] Error checking ${dir}:`, error.message);
      return false;
    }
  };

  for (const dir of candidates) {
    if (looksValid(dir)) {
      console.log(' [getDataDir] Selected data directory:', dir);
      return dir;
    }
  }
  
  // Fallback to first candidate even if not valid; callers should handle empty-data gracefully
  const fallback = candidates[0] || path.resolve(svcRoot, 'data');
  console.log(' [getDataDir] Using fallback data directory:', fallback);
  return fallback;
}

export function getPublicDir() {
  const svcRoot = getSvcRoot();
  const candidates = [
    path.resolve(svcRoot, 'public'),
    // When running from release (exe or accidental dev), also consider release/public
    path.resolve(svcRoot, 'release', 'public'),
  ];
  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir) && fs.existsSync(path.join(dir, 'index.html'))) return dir;
    } catch {}
  }
  // Fallback to first
  return candidates[0];
}

export function getProjectImagesDir() {
  return path.resolve(getDataDir(), 'projectImages');
}

// Note: Removed getModuleFilename/getModuleDirname helpers that used import.meta.url
// for pkg compatibility. Use getSvcRoot() or process.cwd() instead.

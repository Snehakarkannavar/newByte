// scripts/fix-sharp.cjs
// Copies sharp's native libs next to the packaged executable as required by pkg

const fs = require('fs');
const path = require('path');

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src)) {
    const s = path.join(src, entry);
    const d = path.join(dest, entry);
    const stat = fs.statSync(s);
    if (stat.isDirectory()) {
      copyDir(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

(function main() {
  try {
    const projectRoot = path.resolve(__dirname, '..');
    const nodeModules = path.join(projectRoot, 'node_modules');
    const sharpRoot = path.join(nodeModules, 'sharp');
    const releaseRoot = path.join(projectRoot, 'release');
    const targetSharp = path.join(releaseRoot, 'sharp');

    const srcBuildRelease = path.join(sharpRoot, 'build', 'Release');
    const srcVendorLib = path.join(sharpRoot, 'vendor', 'lib');

    // Also consider platform-specific packages introduced by sharp (@img/*)
    const imgSharpWin = path.join(nodeModules, '@img', 'sharp-win32-x64');
    const imgLibvipsWin = path.join(nodeModules, '@img', 'sharp-libvips-win32-x64');

    console.log('Looking for sharp native folders:');
    console.log(' -', srcBuildRelease);
    console.log(' -', srcVendorLib);
    console.log(' -', imgSharpWin);
    console.log(' -', imgLibvipsWin);

    const destBuildRelease = path.join(targetSharp, 'build', 'Release');
    const destVendorLib = path.join(targetSharp, 'vendor', 'lib');

    // Primary copy from classic sharp layout
    copyDir(srcBuildRelease, destBuildRelease);
    copyDir(srcVendorLib, destVendorLib);

    // Fallback: copy from @img packages if classic layout missing
    const ensureSharpNode = () => {
      const dest = destBuildRelease;
      fs.mkdirSync(dest, { recursive: true });
      // Try to find sharp.node under @img/sharp-win32-x64
      const candidates = [];
      const pushIfExists = (p) => { if (fs.existsSync(p)) candidates.push(p); };
      // Common locations
      pushIfExists(path.join(imgSharpWin, 'build', 'Release', 'sharp.node'));
      pushIfExists(path.join(imgSharpWin, 'vendor', 'sharp.node'));
      // Grep-like search limited to depth 4
      const walk = (dir, depth = 0) => {
        if (!fs.existsSync(dir) || depth > 4) return;
        for (const e of fs.readdirSync(dir)) {
          const p = path.join(dir, e);
          const st = fs.statSync(p);
          if (st.isDirectory()) walk(p, depth + 1);
          else if (e.toLowerCase() === 'sharp.node') candidates.push(p);
        }
      };
      if (fs.existsSync(imgSharpWin)) walk(imgSharpWin);
      for (const src of candidates) {
        try { fs.copyFileSync(src, path.join(dest, 'sharp.node')); return true; } catch {}
      }
      return false;
    };

    const ensureLibvips = () => {
      const srcLib = path.join(imgLibvipsWin, 'lib');
      if (fs.existsSync(srcLib)) {
        copyDir(srcLib, destVendorLib);
        return true;
      }
      return false;
    };

    let copiedBuild = fs.existsSync(destBuildRelease) && fs.readdirSync(destBuildRelease).length > 0;
    let copiedVendor = fs.existsSync(destVendorLib) && fs.readdirSync(destVendorLib).length > 0;

    if (!copiedBuild) copiedBuild = ensureSharpNode();
    if (!copiedVendor) copiedVendor = ensureLibvips();

    if (!copiedBuild || !copiedVendor) {
      console.warn('⚠️ sharp native folders were not copied (source folders may be missing).');
      console.warn('   Ensure node_modules/sharp has build/Release and vendor/lib.');
      console.warn('   Alternatively install platform packages:');
      console.warn('     npm install @img/sharp-win32-x64@0.34.3 @img/sharp-libvips-win32-x64@1.0.4');
    } else {
      console.log('✅ Copied sharp native libraries to release/sharp');
    }
  } catch (e) {
    console.warn('⚠️ Failed to copy sharp native libraries:', e && e.message ? e.message : e);
    process.exitCode = 0; // do not fail the build
  }
})();

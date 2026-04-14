// scripts/fix-sharp.js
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

    const destBuildRelease = path.join(targetSharp, 'build', 'Release');
    const destVendorLib = path.join(targetSharp, 'vendor', 'lib');

    copyDir(srcBuildRelease, destBuildRelease);
    copyDir(srcVendorLib, destVendorLib);

    console.log('✅ Copied sharp native libraries to release/sharp');
  } catch (e) {
    console.warn('⚠️ Failed to copy sharp native libraries:', e && e.message ? e.message : e);
    process.exitCode = 0; // do not fail the build
  }
})();

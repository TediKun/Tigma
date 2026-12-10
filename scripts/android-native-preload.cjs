const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

if (process.platform === 'android') {
  const originalDotNode = Module._extensions['.node'];
  const cacheDir = path.join(os.homedir(), '.cache', 'tigma-bin', 'native');

  Module._extensions['.node'] = function androidNodeLoader(mod, filename) {
    if (filename.startsWith('/storage/')) {
      fs.mkdirSync(cacheDir, { recursive: true });
      const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
      const cachedPath = path.join(cacheDir, safeName);
      if (
        !fs.existsSync(cachedPath) ||
        fs.statSync(cachedPath).size !== fs.statSync(filename).size
      ) {
        fs.copyFileSync(filename, cachedPath);
        fs.chmodSync(cachedPath, 0o755);
      }
      return originalDotNode.call(this, mod, cachedPath);
    }
    return originalDotNode.call(this, mod, filename);
  };
}

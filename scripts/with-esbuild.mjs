import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function findEsbuildBinary() {
  const candidates = [
    path.resolve('node_modules/@esbuild/android-arm64/bin/esbuild'),
    path.resolve('node_modules/vite/node_modules/@esbuild/android-arm64/bin/esbuild'),
    path.resolve('node_modules/@esbuild/linux-arm64/bin/esbuild'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

const env = { ...process.env };

if (process.platform === 'android' && !env.ESBUILD_BINARY_PATH) {
  const srcBin = findEsbuildBinary();
  if (srcBin) {
    const cacheDir = path.join(os.homedir(), '.cache', 'tigma-bin');
    const destBin = path.join(cacheDir, 'esbuild');
    fs.mkdirSync(cacheDir, { recursive: true });
    if (!fs.existsSync(destBin) || fs.statSync(destBin).size !== fs.statSync(srcBin).size) {
      fs.copyFileSync(srcBin, destBin);
      fs.chmodSync(destBin, 0o755);
    }
    env.ESBUILD_BINARY_PATH = destBin;
  }
}

const [script, ...args] = process.argv.slice(2);
const preloadPath = path.resolve('scripts/android-native-preload.cjs');
const nodeArgs =
  process.platform === 'android' && fs.existsSync(preloadPath)
    ? ['-r', preloadPath, script, ...args]
    : [script, ...args];

const child = spawn(process.execPath, nodeArgs, {
  stdio: 'inherit',
  env,
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});

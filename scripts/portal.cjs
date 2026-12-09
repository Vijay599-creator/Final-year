'use strict';

const { spawnSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const ui = path.join(root, 'task-2-bis', 'frontend');
const shared = path.join(root, 'frontend');
const api = path.join(root, 'backend');
const vite = path.join(ui, 'node_modules', 'vite', 'bin', 'vite.js');
const tsc = path.join(ui, 'node_modules', 'typescript', 'bin', 'tsc');
const env = { ...process.env, VITE_UNIFIED_PORTAL: 'true', VITE_API_URL: '/api' };

function install(cwd) {
  // cmd.exe is only used for the fixed npm command; repository paths are passed as cwd.
  if (process.platform === 'win32') {
    run('cmd.exe', ['/d', '/c', 'npm ci --no-audit --no-fund'], cwd);
  } else {
    run('npm', ['ci', '--no-audit', '--no-fund'], cwd);
  }
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const [mode, ...args] = process.argv.slice(2);
if (mode === 'setup') {
  for (const folder of [shared, ui, api]) install(folder);
} else if (mode === 'start') {
  if (!existsSync(path.join(api, 'node_modules', 'express', 'package.json'))) {
    throw new Error('SecureTrust dependencies are missing. Complete the local setup first (see docs/LOCAL_STARTUP.md).');
  }
  env.BIS_UNIFIED = 'true';
  run(process.execPath, ['server.js'], api);
} else if (mode === 'dev' || mode === 'build') {
  if (!existsSync(path.join(shared, 'node_modules', 'axios', 'package.json'))) install(shared);
  if (!existsSync(vite) || !existsSync(tsc)) install(ui);
  if (mode === 'build') run(process.execPath, [tsc, '--noEmit'], ui);
  run(process.execPath, [vite, mode, ...args], ui);
} else {
  throw new Error('Expected dev, build, setup, or start.');
}

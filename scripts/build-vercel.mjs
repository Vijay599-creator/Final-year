import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const frontend = join(repo, 'task-2-bis', 'frontend');
const output = join(repo, '.vercel', 'output');

function backendOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Set PMJAY_BACKEND_ORIGIN to the HTTPS origin of the running SecureTrust gateway.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('PMJAY_BACKEND_ORIGIN must be an HTTPS origin without a path, query, or credentials.');
  }
  return url.origin;
}

const upstream = backendOrigin(process.env.PMJAY_BACKEND_ORIGIN);
const apiRoutes = ['/api', '/bis/api'].map(path => ({
  src: `^${path}((?:/.*)?)$`,
  dest: `${upstream}${path}$1`,
  headers: { 'Cache-Control': 'private, no-store' },
}));
const statusRoutes = ['/health', '/ready'].map(path => ({
  src: `^${path}$`,
  dest: upstream + path,
  headers: { 'Cache-Control': 'no-store' },
}));
const routes = [
  ...apiRoutes,
  ...statusRoutes,
  {
    src: '^/.*$',
    continue: true,
    headers: {
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'Permissions-Policy': 'camera=(self), microphone=()',
      'Referrer-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
    },
  },
  { handle: 'filesystem' },
  { src: '^/assets(?:/.*)?$', status: 404 },
  { src: '^/.*$', dest: '/index.html', methods: ['GET', 'HEAD'] },
];

const buildOptions = {
  cwd: frontend,
  env: { ...process.env, VITE_UNIFIED_PORTAL: 'true', VITE_API_URL: '/api' },
  stdio: 'inherit',
};
execFileSync(process.execPath, [resolve(frontend, 'node_modules/typescript/bin/tsc'), '--noEmit'], buildOptions);
execFileSync(process.execPath, [
  resolve(frontend, 'node_modules/vite/bin/vite.js'),
  'build', '--base=/', '--outDir', join(output, 'static'), '--emptyOutDir',
], buildOptions);

await mkdir(output, { recursive: true });
await writeFile(join(output, 'config.json'), JSON.stringify({ version: 3, routes }, null, 2) + '\n');
console.log('Vercel prebuilt deployment prepared in .vercel/output.');

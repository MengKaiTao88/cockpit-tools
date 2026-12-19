// A single Node runtime owns both compatibility addresses. The installed source
// trees remain local, unchanged and never become part of a build artifact.
import * as modules from 'node:module';
import { createServer } from 'node:http';
import { lstat, readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { integrate, loadBank } from './entry.mjs';

const waiting = (_req, res) => {
  res.writeHead(503);
  res.end();
};
const listeners = new Map();
export function accept(key, handler) {
  const server = listeners.get(key);
  if (!server || typeof handler !== 'function') throw Error('invalid listener');
  listeners.delete(key);
  server.off('request', waiting);
  server.on('request', handler);
  return server;
}

const genericFailure = () => {
  throw Error('incompatible host');
};
function replaceOnce(source, anchor, replacement) {
  const pos = source.indexOf(anchor);
  if (pos < 0 || pos !== source.lastIndexOf(anchor)) genericFailure();
  return source.slice(0, pos) + replacement + source.slice(pos + anchor.length);
}

// The console owns /api. Serve only its local production build on the same socket.
// Never expose the source tree, data folders, Vite dev server or HMR port.
export function consoleAssets(moduleUrl) {
  const app = fileURLToPath(new URL('../', moduleUrl));
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml',
    png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' };
  return {
    async middlewares(req, res) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD' });
        return res.end();
      }
      try {
        const path = req.url.split('?')[0];
        const asset = path === '/' ? '/index.html' : path;
        if (!/^\/(?:index\.html|cockpit\.svg|assets\/[A-Za-z0-9_-]+\.(?:js|css|woff2|png|svg|webp))$/.test(asset))
          throw Error('not found');
        // Windows can use a short name or junction above the installed app.
        // Reject links at every level below it without comparing path spellings.
        let file = app;
        const parts = ['web', 'dist', ...asset.slice(1).split('/')];
        for (const [i, part] of parts.entries()) {
          file = join(file, part);
          const stat = await lstat(file);
          if (i === parts.length - 1 ? !stat.isFile() : !stat.isDirectory())
            throw Error('unexpected asset path');
        }
        const bytes = await readFile(file);
        res.writeHead(200, {
          'Content-Type': types[asset.split('.').pop()],
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-cache',
          'Content-Length': bytes.length,
        });
        res.end(req.method === 'HEAD' ? undefined : bytes);
      } catch {
        res.writeHead(404);
        res.end();
      }
    },
    async close() {},
  };
}

export function prepareSources([web, helper], keys, integrator = integrate) {
  web = web.replace(/^#![^\r\n]*/, '');
  const vite = web.indexOf('const vite = await createViteServer(');
  const start = web.indexOf('const server = http.createServer(');
  if (vite < 0 || start <= vite || !web.includes('async function shutdown(')) genericFailure();
  web =
    web.slice(0, vite) +
    'import {consoleAssets as localConsoleAssets} from ' + JSON.stringify(import.meta.url) +
    ';\nconst vite=localConsoleAssets(import.meta.url);\n' +
    web.slice(start);
  web = replaceOnce(web, 'server.listen(requestedPort, requestedHost, () => {', 'queueMicrotask(() => {');
  web += '\nexport {shutdown as close};\n';
  helper = integrator(helper);
  helper = helper.replaceAll('from "./inspection/', 'from "' + new URL('./', import.meta.url).href);
  helper = replaceOnce(helper, 'server.listen(port, "127.0.0.1", resolve);', 'queueMicrotask(resolve);');
  return [web, helper].map(
    (text, i) =>
      'import {accept as bindInspection} from ' +
      JSON.stringify(import.meta.url) +
      ';\n' +
      replaceOnce(
        text,
        'const server = http.createServer(',
        'const server = bindInspection(' + JSON.stringify(keys[i]) + ',',
      ),
  );
}

export async function runUnified({ root, digests, ports = [4399, 4401], integrator = integrate }) {
  if (process.env.COCKPIT_ASSISTANT_AUTOSTART === '1') throw Error('duplicate startup');
  const paths = [join(root, 'app', 'src', 'console-server.mjs'), join(root, 'cockpit-addon', 'server.mjs')];
  const source = await Promise.all(paths.map((p) => readFile(p, 'utf8')));
  if (!source.every((text, i) => createHash('sha256').update(text).digest('hex') === digests[i]))
    genericFailure();
  const keys = paths.map(() => randomUUID());
  const adapted = prepareSources(source, keys, integrator);
  const urls = paths.map((p, i) => pathToFileURL(p).href + '?inspection=' + keys[i]);
  const servers = ports.map(() => createServer(waiting));
  let web, assistant, closing;
  async function stop() {
    try {
      await assistant?.close();
    } finally {
      try {
        await web?.close();
      } finally {
        for (const key of keys) listeners.delete(key);
        for (const server of servers) {
          server.closeAllConnections();
          if (server.listening) await new Promise((resolve) => server.close(resolve));
        }
      }
    }
  }
  const close = () => (closing ??= stop());
  try {
    // Acquire both exclusive sockets before either legacy module initializes its queues.
    for (const [i, server] of servers.entries()) {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen({ host: '127.0.0.1', port: ports[i], exclusive: true }, () => {
          server.off('error', reject);
          resolve();
        });
      });
      listeners.set(keys[i], server);
    }
    const hook = modules.registerHooks({
      load(url, ctx, next) {
        const i = urls.indexOf(url);
        return i < 0 ? next(url, ctx) : { format: 'module', shortCircuit: true, source: adapted[i] };
      },
    });
    try {
      const addon = await import(urls[1]);
      web = await import(urls[0]);
      assistant = await addon.startAssistant({ port: ports[1] });
      if (keys.some((k) => listeners.has(k))) genericFailure();
    } finally {
      hook.deregister();
    }
    return { ports: servers.map((s) => s.address().port), close };
  } catch (error) {
    await close();
    throw error;
  }
}

// PM2 imports the entry from its fork wrapper, so argv[1] names the wrapper.
// Do not start a second host when windows.mjs imports this module for preflight.
const main = process.argv[1];
const entry = main && basename(main) === 'ProcessContainerFork.js' ? process.env.pm_exec_path : main;
if (entry && pathToFileURL(resolve(entry)).href === import.meta.url) {
  // The adapted modules import accept() from this module. Finish evaluating it
  // before awaiting those imports, otherwise the loader waits on itself.
  void startManaged();
}

async function startManaged() {
  try {
    if (process.argv.length !== 2 || !(await loadBank())) genericFailure();
    const config = JSON.parse(await readFile(new URL('./local-host.json', import.meta.url), 'utf8'));
    if (!/^[1-9]\d{0,14}$/.test(config.run)) genericFailure();
    process.env.COCKPIT_INSPECTION_RUN = String(config.run);
    const root = join(process.env.LOCALAPPDATA, 'toSub2');
    process.env.ONBOARDING_HOST = '127.0.0.1';
    process.env.ONBOARDING_OUTPUT_ROOT = join(root, 'data');
    process.env.COCKPIT_ASSISTANT_STATE_ROOT = join(root, 'cockpit-addon', 'data');
    process.env.TOSUB2_PYTHON = join(root, 'venv', 'Scripts', 'python.exe');
    const host = await runUnified({ root, digests: config.digests });
    const close = () =>
      void host
        .close()
        .then(() => {
          if (process.connected) process.disconnect();
        })
        .catch(() => {
          process.exitCode = 1;
        });
    process.once('SIGINT', close);
    process.once('SIGTERM', close);
    process.on('message', (m) => {
      if (m === 'shutdown') close();
    });
    process.send?.({ ready: true, ports: host.ports });
  } catch {
    console.error('Unified backend unavailable. Check version, dependencies and existing services.');
    process.exit(1);
  }
}

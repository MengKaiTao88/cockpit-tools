import { join } from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { visionProvider } from './visual.mjs';

export function catalogLoader(root) {
  return async () => {
    const path = join(root, 'codex_model_providers.json');
    if ((await stat(path)).size > 16 * 1024 * 1024) throw Error('catalog_unavailable');
    return JSON.parse(await readFile(path, 'utf8'));
  };
}

function unique(rows, id) {
  const matches = Array.isArray(rows) ? rows.filter((row) => row?.id === id) : [];
  return matches.length === 1 ? matches[0] : null;
}

// Use only an explicitly selected provider/key reference. Do not enumerate
// credentials into the UI or persist them as part of inspection settings.
export async function configuredVision(env, load, send) {
  const model = env.INSPECTION_VISION_MODEL;
  const providerId = env.INSPECTION_VISION_PROVIDER_ID;
  const keyId = env.INSPECTION_VISION_KEY_ID;
  if (!providerId && !keyId) {
    return visionProvider({ url: env.INSPECTION_VISION_URL, model, key: env.INSPECTION_VISION_KEY }, send);
  }
  if (!providerId || !keyId || !model || env.INSPECTION_VISION_URL) return null;
  async function resolve() {
    try {
      const row = unique(await load(), providerId);
      const key = unique(row?.apiKeys, keyId);
      if (!key?.apiKey?.trim() || row.enabled === false || key.enabled === false) return null;
      const capabilities = key.modelCapabilities ?? row.modelCapabilities;
      const supported = capabilities?.[model]?.supportsVision ?? key.supportsVision ?? row.supportsVision;
      if (supported !== true) return null;
      const base = new URL(row.baseUrl);
      const protocol = base.hostname === 'api.deepseek.com' ? 'responses' : row.wireApi;
      if (!['chat_completions', 'chat', 'responses'].includes(protocol)) return null;
      const suffix = protocol === 'responses' ? '/responses' : '/chat/completions';
      const path = base.pathname.replace(/\/+$/, '');
      if (/(\/responses|\/chat\/completions)$/.test(path) && !path.endsWith(suffix)) return null;
      base.pathname = path.endsWith(suffix) ? path : path + suffix;
      return visionProvider({ url: base.href, model, key: key.apiKey.trim() }, send);
    } catch {
      return null;
    }
  }
  const initial = await resolve();
  if (!initial) return null;
  const { identity, label } = initial;
  return {
    label,
    identity: JSON.stringify([identity, providerId, keyId]),
    async score(input) {
      const current = await resolve();
      if (current?.identity !== identity) throw Error('provider_changed');
      return current.score(input);
    },
  };
}

import { randomUUID } from 'node:crypto';
import { readFile, writeFile, rename, mkdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { catalogLoader, configuredVision } from './provider.mjs';
import { assess, visionProvider } from './visual.mjs';

// A known static input, unrelated to any account, generated answer or saved history.
const sample =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 220"><rect width="320" height="220" fill="white"/><g stroke="#213953" stroke-width="5" fill="none"><circle cx="72" cy="157" r="45"/><circle cx="246" cy="157" r="45"/><path d="M72 157L118 95 156 157H72M156 157L219 100 118 95M246 157L208 68H232M118 95L109 79H94M88 79H132" stroke="#2375dc"/><path fill="#edf4fa" d="M57 77Q104 110 145 86Q179 73 177 35C176 1 218 4 221 34L202 46Q182 142 57 77Z"/><path fill="#ffbc41" d="M200 35L295 44Q229 84 200 35M135 99L165 122L156 157H173"/><circle cx="205" cy="25" r="3" fill="#213953"/></g></svg>';

export async function createJudge(root, data, env, send) {
  const path = join(root, 'inspection-judge.json');
  const preset = await configuredVision(env, catalogLoader(data), send);
  async function local(model) {
    const file = join(data, 'codex_local_access.json');
    if ((await stat(file)).size > 16 * 1024 * 1024) throw Error('unavailable');
    const { enabled, port, apiKey } = JSON.parse(await readFile(file, 'utf8'));
    if (
      enabled !== true ||
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535 ||
      typeof apiKey !== 'string' ||
      !apiKey.trim()
    )
      throw Error('unavailable');
    return visionProvider({ url: 'http://127.0.0.1:' + port + '/v1/responses', model, key: apiKey }, send);
  }
  async function resolve({ source, model }) {
    if (typeof model !== 'string' || !/^[a-zA-Z0-9][\w.-]{0,95}$/.test(model)) throw Error('invalid');
    if (source === 'preset' && preset?.label.endsWith(' / ' + model)) return preset;
    if (source !== 'local') throw Error('invalid');
    const { label, identity } = await local(model);
    return {
      label,
      identity,
      async score(input) {
        const current = await local(model);
        if (current?.identity !== identity) throw Error('changed');
        return current.score(input);
      },
    };
  }
  let provider = preset;
  let source = preset ? 'preset' : 'local';
  try {
    const saved = JSON.parse(await readFile(path, 'utf8'));
    source = saved.source;
    provider = await resolve(saved);
  } catch (e) {
    if (e.code !== 'ENOENT') provider = null;
  }
  return {
    get provider() {
      return provider;
    },
    get info() {
      return { source, preset: preset?.label ?? null };
    },
    async save({ source: choice, model }) {
      const next = await resolve({ source: choice, model });
      await mkdir(root, { recursive: true });
      const temp = path + '.' + randomUUID() + '.tmp';
      await writeFile(temp, JSON.stringify({ source: choice, model }), { flag: 'wx', mode: 0o600 });
      await rename(temp, path);
      source = choice;
      provider = next;
    },
    async run(draft) {
      const candidate = await resolve(draft);
      const { reason, score, parts, findings, tokens, durationMs } = await assess(sample, {
        runId: randomUUID(),
        score: candidate.score,
      });
      return { reason, score, parts, findings, tokens, durationMs, source: candidate.label };
    },
  };
}

// Place this package in <assistant>/inspection. No discovery of personal
// installations, no automatic startup changes and no overwrite of server.mjs.
import { readFile, writeFile, copyFile, constants } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';

const header = `import { attach } from "./inspection/monitor.mjs";
import { backup, loadBank } from "./inspection/entry.mjs";
import { createJudge } from "./inspection/judge.mjs";
import { BENCHMARK_VERSION, makeChallenge, gradeChallenge } from "./quality-benchmarks.mjs";
import { nextScheduledAt, gradeCustom } from "./quality-settings.mjs";
`;

const setup = `
  await backup(stateRoot);
  const judge = await createJudge(stateRoot,cockpitData,process.env);
  const inspection = attach({
    backendRun:process.env.COCKPIT_INSPECTION_RUN,
    groups:()=>accountGroups.status(), bank:await loadBank(), stateRoot, monitor:qualityMonitor, auth:authMonitor, bridge,
    jobs:()=>jobs, currentJobs:()=>source.jobs(), ready:()=>sourceReady && !stopping,
    benchmarkVersion:BENCHMARK_VERSION, makeChallenge, gradeChallenge, nextScheduledAt, gradeCustom,
    judge, get provider(){return judge.provider}
  });
  const poolStatus = () => inspection.project(originalPoolStatus());`;

const route = `if (url.pathname === "/api/inspection" && request.method === "POST") {
          try {
            const body=await readBody(request);
            if (body.type==="image") {
              return sendJson(response,200,{png:await inspection.image(body.accountId,body.runId)});
            }
            const result=await inspection.command(body);
            if(body.type==="testJudge"||body.type==="previewPlan")return sendJson(response,200,result);
            return sendJson(response,200,poolStatus());
          } catch {
            return sendJson(response,409,{error:"changed"});
          }
        }
        `;

export async function loadBank() {
  const url = new URL('./bank.generated.mjs', import.meta.url);
  try {
    return await import(url.href);
  } catch {
    return null;
  }
}

export function integrate(source) {
  const init = 'await authMonitor.initialize();';
  const view = 'const poolStatus = () =>';
  const ready = 'let stopping = false;';
  const auth = 'if (request.headers["x-assistant-token"] !== token) return sendJson(response, 403,';
  const target = 'if (url.pathname === "/api/status" && request.method === "GET")';
  let last = -1;
  for (const anchor of [init, view, ready, auth, target]) {
    const at = source.indexOf(anchor);
    if (at <= last || at !== source.lastIndexOf(anchor))
      throw Error('Unsupported host. Keep original entry.');
    last = at;
  }
  if (source.includes('/api/inspection')) throw Error('Already integrated');
  return (
    header +
    source
      .replace(view, 'const originalPoolStatus = () =>')
      .replace(ready, ready + setup)
      .replace(target, route + target)
  );
}

export async function backup(root) {
  for (const file of ['quality-monitor.json', 'auth-monitor.json']) {
    const path = join(root, file);
    try {
      await copyFile(path, path + '.before-inspection', constants.COPYFILE_EXCL);
    } catch (error) {
      if (!['ENOENT', 'EEXIST'].includes(error.code)) throw error;
    }
  }
}

async function main() {
  const host = fileURLToPath(new URL('../', import.meta.url));
  const source = await readFile(join(host, 'server.mjs'), 'utf8');
  const entry = integrate(source);
  const signature = createHash('sha256').update(source).digest('hex');
  if (process.argv[2] === '--prepare') {
    await writeFile(join(host, 'server-inspection.mjs'), entry, { flag: 'wx', mode: 0o600 });
    console.log('Prepared separate server-inspection.mjs. Original entry unchanged.');
  } else console.log('Compatible entry structure. Dry run only.', signature.slice(0, 12));
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await main();

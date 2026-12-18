// Package the exact upstream definitions and graders from this checkout for
// the separate local helper. Never execute code or read answers from the UI.
const { buildSync } = require('esbuild');
const { createHash } = require('node:crypto');
const { join, resolve } = require('node:path');
const fs = require('node:fs');
function buildBank() {
  const base = resolve(__dirname, '../../src/components/codex/pelican');
  const result = buildSync({
    absWorkingDir: base,
    stdin: {
      contents: `
   import {SELECTABLE_SCORED_BENCHMARKS as cases} from './benchmarks/benchmarkCases.ts';
   import {gradePelicanReply} from './pelicanScoring.ts';
   const byId=new Map(cases.map(q=>[q.id,q]));
   const mixed=['simple1','simple4','cockpitMathExactV1'];
   export const ids=cases.map(q=>q.id);
   if(mixed.every(id=>byId.has(id)))ids.unshift('cockpitMixed');
   export function plan(id){
     if(!ids.includes(id))throw Error('unavailable');
     return (id==='cockpitMixed'?mixed:[id]).map(key=>({id:key,prompt:byId.get(key).prompt,builtin:true,family:'cockpit'}));
   }
   export function grade(question,response){
     const skip=reason=>({result:'ungraded',reason});
     if(response.kind!=='complete')return skip(response.reason||'incomplete');
     if(typeof response.answer!=='string'||!response.answer.trim())return skip('incomplete');
     const verdict=gradePelicanReply(question.prompt,response.answer);
     if(!verdict||verdict.status==='tooLong'||verdict.status==='invalid')return skip('format_error');
     return verdict.status==='passed'?{result:'passed',reason:'correct'}:{result:'failed',reason:'wrong_answer'};
   }
 `,
      resolveDir: base,
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    charset: 'utf8',
  });
  const code = result.outputFiles[0].text;
  const hash = createHash('sha256').update(code).digest('hex');
  return code + '\nexport const version = "' + hash + '";\n';
}
function packageBank(destination) {
  const dir = resolve(destination);
  const notices = resolve(__dirname, '../../src/components/codex/pelican/benchmarks/benchmarkNotices.json');
  const code = buildBank();
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(notices, join(dir, 'benchmarkNotices.json'), fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(join(dir, 'bank.generated.mjs'), code, { flag: 'wx' });
}
function stageExtension(destination) {
  const dir = resolve(destination);
  // The caller supplies a new staging path. Never replace an installed extension.
  fs.mkdirSync(dir);
  packageBank(dir);
  for (const name of [
    'entry.mjs',
    'host.mjs',
    'transition.mjs',
    'windows.mjs',
    'startup.ps1',
    'images.mjs',
    'judge.mjs',
    'monitor.mjs',
    'provider.mjs',
    'recovery.mjs',
    'render.mjs',
    'visual.mjs',
    'package.json',
    'package-lock.json',
  ]) {
    fs.copyFileSync(join(__dirname, name), join(dir, name), fs.constants.COPYFILE_EXCL);
  }
}
module.exports = { buildBank, stageExtension };
if (require.main === module) {
  if (!process.argv[2]) throw Error('Specify a fresh staging folder');
  if (process.argv[3] === '--embed') {
    const tmp = fs.mkdtempSync(join(require('node:os').tmpdir(), 'inspection-native-'));
    try {
      const dir = join(tmp, 'bundle');
      stageExtension(dir);
      const files = Object.fromEntries(
        fs.readdirSync(dir).map((file) => [file, fs.readFileSync(join(dir, file), 'utf8')]),
      );
      fs.writeFileSync(process.argv[2], JSON.stringify(files));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  } else stageExtension(process.argv[2]);
}

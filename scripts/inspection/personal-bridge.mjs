import { createHash, randomUUID } from 'node:crypto';
import { readdirSync, writeFileSync, renameSync, unlinkSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const uuid = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const ticket = new RegExp('^(' + uuid + ')_(pool|jobs-[1-9][0-9]{0,4}|detail-' + uuid +
  '|image-[a-f0-9]{64}-' + uuid + ')$');
const fields = (v, keys) => Object.fromEntries(keys.split(' ').filter(k =>
  ['boolean','number','string'].includes(typeof v?.[k])).map(k => [k, v[k]]));
const monitor = 'enabled running lastCheckAt nextCheckAt';
const policy = 'benchmark mode vision isolate restore threshold maxRetests confirmMinutes degradeThreshold recoverThreshold recoveryMinutes questionTimeoutSeconds';
const record = 'accountId phase lastRunId inspectionStatus passStreak reason failStreak lastCheckedAt nextDueAt checking queued scheduled';
const round = 'runId parent basis trigger bank bankVersion benchmark mode startedAt plannedAt action at model effort result reason plannedCount passedCount completedCount';

function summary(q) {
  return { ...fields(q, monitor), lastError: q.lastError ? 'error' : '' };
}
function qualityRow(row) {
  const count = v => Number.isSafeInteger(v) && v >= 0 ? v : undefined;
  return { ...fields(row,record), checkStartedAt: count(row.checkStartedAt), history: row.history.slice(-12).map(item => {
    const v = item.visual;
    return { ...fields(item,round),
      tokens: count(item.tokens ?? item.usage?.total_tokens), probeMs: count(item.probeMs),
      questions: Array.isArray(item.questions) ? item.questions.slice(0,23).map(q=>fields(q,'benchmark questionRef reason result')) : [],
      visual: !v ? null : {
      ...fields(v,'reason source at hasImage rubric score'),
      tokens: count(v.tokens), durationMs: count(v.durationMs),
      parts: v.parts?.filter(Number.isInteger).slice(0,4),
      findings: v.findings?.filter(f => /^[a-z_]{1,32}$/.test(f)).slice(0,8),
    }};
  })};
}
export function snapshot(pool) {
  const q = pool.qualityMonitor, a = pool.authMonitor, x = q.inspection;
  return { connected: pool.connected === true,
    qualityMonitor: { ...summary(q), records: q.records.map(qualityRow),
      settings: { ...fields(q.settings,'model effort intervalMinutes concurrency bankMode scheduleType actionEnabled recoveryMaxMinutes errorPolicy degradeThreshold'),
        questions: q.settings.questions.map(t=>({enabled:t.enabled === true})) },
      inspection: x?.schema !== 2 ? null : { ...fields(x,'schema version initialized provider needsReview scopeChanged targets'),
        policy: fields(x.policy,policy) } },
    authMonitor: { ...summary(a), ...fields(a,'checkedMembers'), settings: fields(a.settings,'maxAttempts'),
      records: a.records.map(row => fields(row,'accountId observedAt startedAt attempts nextRetryAt recoveredAt jobStatus jobId stage reason')) },
  };
}
export function jobView(item, detail) {
  const row = { ...fields(item,'id status createdAt updatedAt'),
    email: /^[a-z0-9]/i.test(item.email ?? '') ? item.email[0] : '*' };
  if (!detail) return row;
  const error = String(item.smsError || '');
  return { ...row, ...fields(item,'smsStatus smsUpdatedAt attempt smsSendAccepted securityCheckRequired'),
    lastError: item.lastError ? 'error' : '',
    smsError: ['短信超时','未通过验证','已提交过','读取','查询'].find(k=>error.includes(k)) ?? (error ? 'error' : '') };
}
async function read(res, max) {
  if (!res.ok) throw Error('offline');
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    if ((size += chunk.length) > max) throw Error('size');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}
export async function lookup(op, send = fetch) {
  if (!ticket.test('00000000-0000-4000-8000-000000000000_'+op)) throw Error('invalid');
  const assistant = op === 'pool' || op.startsWith('image-');
  const origin = assistant ? 'http://127.0.0.1:4401/api/' : 'http://127.0.0.1:4399/api/';
  const options = { redirect:'error', signal: AbortSignal.timeout(4900) };
  const { token } = await read(await send(origin+'bootstrap',options),131072);
  if (typeof token !== 'string' || !token || token.length>256) throw Error('bootstrap');
  options.headers = {[assistant ? 'x-assistant-token' : 'x-console-token']:token};
  const get = async path => read(await send(origin+path,options),16777216);
  if (op==='pool') return snapshot(await get('pool'));
  if (op.startsWith('jobs-')) {
    const result = await get('jobs?page='+Number(op.slice(5)));
    return { jobs:result.jobs.map(j=>jobView(j,false)), pagination:fields(result.pagination,'page totalPages total') };
  }
  if (op.startsWith('detail-')) return {job:jobView((await get('jobs/'+op.slice(7))).job,true)};
  const key = op.slice(6,70), runId = op.slice(71);
  const pool = await get('pool');
  const matches = pool.qualityMonitor.records.filter(r=>createHash('sha256').update(r.accountId).digest('hex')===key);
  if (matches.length!==1 || !matches[0].history.some(r=>r.runId===runId && r.visual?.hasImage===true)) throw Error('changed');
  // The helper exposes image retrieval as a POST. The type and body are fixed here.
  const {png} = await read(await send(origin+'inspection',{...options, method:'POST',
    headers:{...options.headers,'content-type':'application/json'},
    body:JSON.stringify({type:'image',accountId:matches[0].accountId,runId})}),360000);
  if (typeof png !== 'string' || !png.startsWith('iVBOR')) throw Error('image');
  return {png};
}

// Never follow links or open a file from the sandbox. Only filenames carry requests.
// Responses live in a different, host-owned directory, read-only to the sandbox.
export async function serve(root, signal, updateState = ()=>'unavailable', send = fetch) {
  const incoming = join(root,'requests'), outgoing = join(root,'responses');
  const pending = new Set(), sent = new Map();
  async function answer(id, op) {
    let response;
    try { response=await lookup(op,send); } catch { response={error:true}; }
    if (signal.aborted) return;
    const temp=join(outgoing,randomUUID()+'.tmp');
    writeFileSync(temp,JSON.stringify({...response,updateState:updateState()}),{flag:'wx'});
    renameSync(temp,join(outgoing,id+'.json'));
    sent.set(id,Date.now());
  }
  try {
    while (!signal.aborted) {
      for (const [id,at] of sent) if (Date.now()-at>12000) {
        try { unlinkSync(join(outgoing,id+'.json')); sent.delete(id); } catch {}
      }
      for (const name of readdirSync(incoming).slice(0,64)) {
        const m=ticket.exec(name);
        if (!m || pending.size>=3 || pending.has(m[1]) || sent.has(m[1]) || existsSync(join(outgoing,m[1]+'.json'))) continue;
        pending.add(m[1]);
        void answer(m[1],m[2]).catch(()=>{}).finally(()=>pending.delete(m[1]));
      }
      await wait(150);
    }
  } finally {
    for (const id of sent.keys()) { try { unlinkSync(join(outgoing,id+'.json')); } catch {} }
  }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { lookup, snapshot, jobView, serve } from './personal-bridge.mjs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, unlinkSync, rmdirSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

test('personal broker strips confidential fields and never permits mutations',async()=>{
  const secret='CANARY';
  const r={accountId:'mock',history:[], raw:secret, canCheck:true, ticket:secret};
  const m={records:[r],settings:{questions:[{enabled:true,text:secret}],secret},lastError:secret};
  const safe=snapshot({qualityMonitor:m,authMonitor:m});
  const task=jobView({id:randomUUID(),email:'d@CANARY',password:secret,smsError:'短信超时 '+secret},true);
  assert.equal(JSON.stringify([safe,task]).includes(secret),false);
  assert.equal(task.smsError,'短信超时');
  let sent=0;
  for (const op of ['check','save','authorize','configure','jobs-0','jobs-1/..','http://example.invalid','retryImport']) {
    await assert.rejects(lookup(op,()=>sent++));
  }
  assert.equal(sent,0);
});
test('sandbox tickets only read the explicit loopback route, never their contents',async()=>{
  const tmp=mkdtempSync(join(tmpdir(),'read-'));
  for (const name of ['requests','responses']) mkdirSync(join(tmp,name));
  const id=randomUUID(), path=join(tmp,'requests',id+'_jobs-2'), target=join(tmp,'responses',id+'.json');
  const sent=[];
  const stop=new AbortController();
  writeFileSync(path,'ignore: http://example.invalid');
  const running=serve(tmp,stop.signal,()=>'current',async (url,options)=>{
    sent.push([url,options.method??'GET',options.redirect]);
    return Response.json(url.endsWith('bootstrap') ? {token:'mock'} : {jobs:[],pagination:{page:2,totalPages:2}});
  });
  try {
    for(let i=0;i<80&&!existsSync(target);i++)await wait(50);
    assert.equal(JSON.parse(readFileSync(target)).pagination.page,2);
    assert.deepEqual(sent,[['http://127.0.0.1:4399/api/bootstrap','GET','error'],['http://127.0.0.1:4399/api/jobs?page=2','GET','error']]);
  } finally {
    stop.abort();await running;unlinkSync(path);
    for(const name of ['requests','responses'])rmdirSync(join(tmp,name));
    rmdirSync(tmp);
  }
});

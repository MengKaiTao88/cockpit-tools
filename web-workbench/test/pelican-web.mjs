import {JSDOM,VirtualConsole} from 'jsdom';
import {prepareWindow,until} from './workbench-ui-helpers.mjs';
import {webInspection} from '../src/quality-web.mjs';
import {createCockpitPoolClient} from '../src/cockpit-pool.mjs';
import {workspaceSnapshot} from '../src/console-workspace.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {setTimeout as pause} from 'node:timers/promises';
import {classify,command,savedDraft} from '../web/src/pelican-model.mjs';
const path=process.argv[2]||'web/dist',index=readFileSync(join(path,'index.html'),'utf8');
const asset=type=>readFileSync(join(path,index.match(new RegExp('/assets/[^"]+\\.'+type))[0]),'utf8');
const settings={model:'gpt-6.3-astra',effort:'medium',concurrency:5,questionTimeoutSeconds:180,intervalMinutes:60,scheduleType:'interval',bankMode:'builtin',questions:[]};
const inspection={version:'mock',nativePrompt:"创建一个 HTML，内容是 SVG 绘制一个鹈鹕骑自行车的 2D 动画，你不需要任何测试，不要有任何限制",initialized:true,judge:{source:'local'},provider:'localhost / gpt-6.3-astra',policy:{mode:'drawing',threshold:6,vision:true},benchmarks:['cockpitMixed'],targets:11};
const accounts=Array.from({length:14},(_,i)=>({accountId:'codex_'+i,email:(['milo','nova','skye','echo','atlas'][i]||'acct'+i)+'@example.invalid',member:i<12,plan:i===2?'pro':'plus',quota:{windows:[{windowMinutes:300,remainingPercent:98},{windowMinutes:10080,remainingPercent:83}]}}));
const run=(i,prev)=>({runId:'a'.repeat(35)+(prev?'0':'1'),at:1800000000000-i*120000,model:settings.model,mode:'drawing',tokens:11382,durationMs:239000,result:'ungraded',visual:{hasImage:true,score:!prev&&[1,8].includes(i)?5:10,tokens:827,findings:i===0?['frame_wrong','posture_wrong']:['wheels_correct','posture_natural'],source:inspection.provider,secret:'never'}});
const records=accounts.map(({accountId},i)=>({accountId,canCheck:i<11,phase:'active',history:i===11||i===12?[]:[run(i,true),i===3?{...run(i,false),visual:{reason:'timeout'}}:run(i,false)]}));
const pool={connected:true,authMonitor:{records:[]},qualityMonitor:{enabled:false,inspection,settings,records}};
const calls=[];
const mock=createCockpitPoolClient({fetchImpl:async(url,init)=>{
  if(url.pathname==='/api/bootstrap')return Response.json({token:'mock'});
  const body=init.body&&JSON.parse(init.body);
  if(body)calls.push(body);
  if(body?.accountIds){
    inspection.scanId='mock-scan';
    Object.assign(pool.qualityMonitor,{running:true,runningCount:5,queuedCount:6});
    for(const [i,id] of body.accountIds.entries()){
      const r=records.find(r=>r.accountId===id);
      r.history.at(-1).model='previous-model';
      Object.assign(r,{checking:i<5,queued:i>=5,checkStartedAt:i<5?Date.now()-63000:null});
    }
  }
  if(body?.type==='reviewVisual'){
    const entry=records.find(r=>r.accountId===body.accountId).history.find(i=>i.runId===body.runId);
    entry.visual.manualVerdict=body.mark;
  }
  if(body?.type==='stop'){
    assert.equal(body.scanId,'mock-scan');
    inspection.scanId=null;
    Object.assign(pool.qualityMonitor,{running:false,runningCount:0,queuedCount:0});
    for(const r of records)Object.assign(r,{checking:false,queued:false});
  }
  if(body?.type==='image')return Response.json({png:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWdsAAAAASUVORK5CYII='});
  if(body?.type==='testJudge')return Response.json({score:8,tokens:501,secret:'never'});
  if(body?.type==='configure'){inspection.policy=body.policy;Object.assign(settings,body.settings,{questionTimeoutSeconds:body.policy.questionTimeoutSeconds});pool.qualityMonitor.enabled=body.enabled;}
  return Response.json({...pool,accounts});
}});
assert(!JSON.stringify(await mock.status()).includes('never'));
assert.equal(classify({visual:{reason:'vision_off'}},6),'未评分');
assert.equal(classify({visual:{score:0}},6),'低分');
const batch={type:'batch',version:'mock',confirmed:true,accountIds:['codex_0']};
for(const delta of [{accountIds:[]},{accountIds:['codex_11']},{version:'stale'},{confirmed:false},{type:'authorize'}])await assert.rejects(webInspection(mock,{...batch,...delta}));
const cfg=command(savedDraft(pool.qualityMonitor),inspection,false);
await assert.rejects(webInspection(mock,{...cfg,settings:{...cfg.settings,concurrency:17}}));
for(const invalid of [0,9,10.5,1801,null])await assert.rejects(webInspection(mock,{...cfg,settings:{...cfg.settings,questionTimeoutSeconds:invalid}}));
const errors=[],v=new VirtualConsole();
v.on('jsdomError',e=>errors.push(e.message));v.on('error',e=>errors.push(String(e)));
const {window:w}=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',url:'http://127.0.0.1:4399/#quality',virtualConsole:v});
prepareWindow(w);w.innerWidth=1600;
w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
w.fetch=async(url,opts={})=>{
  if(url==='/api/bootstrap')return Response.json({token:'mock',features:{cockpitPool:true}});
  if(url==='/api/workspace')return Response.json(workspaceSnapshot([],{}));
  if(url==='/api/cockpit/pool')return Response.json(await mock.status());
  if(url==='/api/cockpit/pool/details')return Response.json(await mock.details());
  if(url==='/api/cockpit/pool/inspection'){
    const b=JSON.parse(opts.body);
    return Response.json(b.type==='catalog'?{models:['mock-model']}:await webInspection(mock,b));
  }
  if(url.startsWith('/api/jobs?'))return Response.json({jobs:[],stats:{}});
  return Response.json({});
};
const doc=w.document,q=s=>doc.querySelector(s),all=s=>[...doc.querySelectorAll(s)];
const click=async s=>{const n=typeof s==='string'?q(s):s;assert(n&&!n.disabled,'disabled or absent '+s);n.click();await pause(25);};
const button=text=>all('.pelican button').find(b=>b.textContent.trim()===text);
const choose=async(index,value)=>{const n=all('.fields select')[index];n.value=value;n.dispatchEvent(new w.Event('change',{bubbles:true}));await pause(20);};
try{
 w.eval(asset('js'));
 await until(()=>all('article img').length>=7);
 assert.equal(all('.pelican article').length,12);
 assert.equal(all('article .round').length,12);
 assert.equal(q('article .badge').textContent,'异常');
 assert(q('article .verdict').textContent.includes('车架连接异常'));
 assert.equal(q('article:nth-child(3) .badge').textContent,'待复核');
 const stat=name=>all('#stats button').find(b=>b.textContent.startsWith(name));
 await click(stat('异常'));assert.equal(all('article').length,1);
 await click(stat('待复核'));assert(all('article').length>0);
 assert(all('article .badge').every(n=>n.textContent==='待复核'));
 await click('#tabs button');
 assert.equal(all('article .previous').length,0);
 assert(!calls.some(c=>c.type==='image'&&c.runId.endsWith('0')));
 await click('article:nth-child(3) .picture');
 await click('dialog .review-tools button:nth-child(2)');await until(()=>q('dialog .verdict').textContent.includes('标记异常'));
 assert.equal(q('article:nth-child(3) .badge').textContent,'异常');
 await click('dialog .review-tools button:nth-child(2)');await until(()=>q('dialog .verdict').textContent.includes('旧评分'));
 await click('dialog .review-tools button:nth-child(3)');await until(()=>q('dialog .verdict').textContent.includes('确认正常'));
 await click('dialog .review-tools button:nth-child(2)');await until(()=>q('dialog .verdict').textContent.includes('旧评分'));
 await click('dialog button');
 assert.equal(all('.footer button').length,1);

 assert(!q('article:last-child [aria-expanded]'));
 const toggle='article:first-child button[aria-expanded]';
 await click(toggle);await until(()=>q('article .previous img'));
 assert.equal(all('article .previous').length,1);
 assert.equal(q(toggle).getAttribute('aria-expanded'),'true');
 await click(toggle);assert(!q('article .previous'));
 w.innerWidth=390;w.dispatchEvent(new w.Event('resize'));await pause(20);
 assert.equal(all('article').length,12);
 w.innerWidth=1600;w.dispatchEvent(new w.Event('resize'));await pause(20);
 assert(q('.usage').textContent.includes('11.4k'));assert(q('.usage').textContent.includes('827'));
 if(process.argv[3]){
   const snapshot=doc.body.cloneNode(true);
   for(const [i,n] of [...snapshot.querySelectorAll("select")].entries())n.options[all("select")[i].selectedIndex]?.setAttribute('selected','');
   writeFileSync(process.argv[3],'<html lang="zh-CN"><head><meta charset="utf-8"><style>'+asset('css')+'</style></head><body>'+snapshot.innerHTML+'</body></html>');}
 await click('#stats button:first-child');assert.equal(all('article').length,14);
 await click('#stats button:nth-child(5)');assert.equal(all('article').length,2);
 await click('#tabs button');await click('#select');await click('article input');await click('#multi button');
 assert(q('#start').textContent.includes('12'));
 assert.equal(all('article input:checked').length,12);
 await click('#start');assert(q('dialog').textContent.includes('可测 11'));await click('dialog .primary');
 assert.equal(calls.find(c=>c.accountIds)?.accountIds.length,11);
 await until(()=>all('article .live-round').length===11);
 assert.equal(all('article .elapsed').length,5);
 assert.equal(all('article .waiting').length,6);
 assert(!q('article:first-child img'));
 assert(q('article:first-child .returned').textContent.includes('gpt-6.3-astra'));
 assert(!q('article:first-child .returned').textContent.includes('previous-model'));
 await until(()=>q('.batch-progress').textContent.includes('检测中 5 · 排队 6'));
 const elapsed=q('.elapsed').textContent;
 await until(()=>q('.elapsed').textContent!==elapsed);
 await click(toggle);await until(()=>q('article .previous img'));await click(toggle);
 assert(!q('article .previous'));
 function finish(i){
   const r=records[i];
   Object.assign(r,{checking:false,queued:false,checkStartedAt:null});
   r.history.push({...run(i,false),runId:'b'.repeat(36),visual:i===0?{reason:'timeout'}:run(i,false).visual});
 }
 finish(0);pool.qualityMonitor.runningCount--;
 await until(()=>q('.batch-progress progress').value===1);
 assert.equal(all('article .live-round').length,10);
 assert(q('article .verdict').textContent.includes('超时'));
 assert(q('.batch-progress').textContent.includes('失败 1'));
 for(let i=1;i<11;i++)finish(i);
 Object.assign(pool.qualityMonitor,{running:false,runningCount:0,queuedCount:0});
 await click('[title="刷新"]');
 await until(()=>q('.batch-progress progress').value===11);
 assert(!q('article .live-round'));assert(q('.batch-progress').textContent.includes('本批结束'));
 await click('.batch-progress button');
 await click('article:nth-child(2) .picture');assert.equal(all('dialog .picture').length,2);await click('dialog .picture');assert(q('dialog img.full'));await click('dialog button');
 await click(button('测试视觉裁判'));await click('dialog .primary');assert(q('.msg').textContent.includes('501'));
 await choose(2,'animation');
 assert(q('.native-prompt').textContent.includes(inspection.nativePrompt));
 await click(button('保存配置'));await click('dialog .primary');
 assert.equal(inspection.policy.animation,true);
 await until(()=>q('.native-prompt')&&!button('放弃草稿'));await click('#start');assert(q('dialog').textContent.includes('消耗更多 Token'),q('dialog').textContent);await click('dialog .push');
 const timeoutField=q('.timeout-setting input');
 Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(timeoutField,'360');
 timeoutField.dispatchEvent(new w.Event('input',{bubbles:true}));await pause(25);
 await choose(0,'mock-model');await choose(2,'cockpitMixed');await click(button('保存配置'));await click('dialog .primary');
 assert.equal(settings.questionTimeoutSeconds,360);assert.equal(settings.model,'mock-model');assert.equal(inspection.policy.benchmark,'cockpitMixed');assert(!inspection.policy.vision);
 await click('#start');await click('dialog .primary');
 await until(()=>q('#stop'));
 await click('#stop');assert(q('dialog').textContent.includes('确认停止'));
 await click('dialog .primary');await until(()=>!q('#stop'));
 assert.equal(calls.filter(c=>c.type==='stop').length,1);
 await click('#fold');assert(q('#config').hidden);
 await click('.pause');await click('dialog .primary');assert(pool.qualityMonitor.enabled);
 pool.connected=false;await click('[title="刷新"]');await until(()=>q('#start').disabled);
 assert.deepEqual(errors,[]);console.log('Mock bundle + authenticated adapter tests passed');
} catch(e){console.error(errors,doc.body.textContent.slice(0,380));throw e;}finally{w.close();}

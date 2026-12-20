import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

const invalid = message => {throw Object.assign(new Error(message), {status:400});};
const modelId = value => typeof value==='string' && /^[a-zA-Z0-9][\w.-]{0,95}$/.test(value);

async function catalog(){
  const ids = new Set();
  for(const path of [join(process.env.COCKPIT_DATA_ROOT||join(homedir(),'.cockpit_tools'),'codex-client-models.cache.json'),
    join(homedir(),'.codex','cockpit-model-catalog.json')]){
    try {
      if((await stat(path)).size>16*1024*1024) continue;
      const {models}=JSON.parse(await readFile(path,'utf8'));
      for(const item of models) if(modelId(item.slug) && item.visibility!=='hide') ids.add(item.slug);
    } catch { /* Offline or not installed. The saved model remains selectable. */ }
  }
  return {models:[...ids].slice(0,150)};
}

// Only authenticated workbench requests reach this adapter. Never accept an
// arbitrary helper action, URL, provider key or automatic membership policy.
export async function webInspection(pool,body) {
  if(body?.type==='catalog') return catalog();
  if(body?.type==='image'){
    if(!/^[\w-]{1,180}$/.test(body.accountId)||!/^[-0-9a-f]{36}$/.test(body.runId)) invalid('图片编号无效');
    return pool.inspection({type:'image',accountId:body.accountId,runId:body.runId});
  }
  if(!body?.confirmed || body.confirmed!==true || !['configure','testJudge','batch','stop','reviewVisual','rescoreVisual'].includes(body.type))
    invalid('请确认本次操作');
  const current=await pool.status();
  const monitor=current.qualityMonitor, ext=monitor?.inspection;
  if(!ext || !current.helperConnected || body.version!==ext.version) invalid('配置或账号范围有变化，请刷新后重新确认');
  const base={version:ext.version,confirmed:true};
  if(body.type==='rescoreVisual'){
    const items=body.items;
    if(!Array.isArray(items)||!items.length||items.length>50||items.some(x=>!x||!/^[\w-]{1,180}$/.test(x.accountId)||!/^[-0-9a-f]{36}$/.test(x.runId)))
      invalid('请选择已有检测图片');
    return pool.inspection({...base,type:'rescoreVisual',items});
  }
  if(body.type==='reviewVisual'){
    const {accountId,runId,mark,previous}=body;
    if(!/^[\w-]{1,180}$/.test(accountId)||!/^[-0-9a-f]{36}$/.test(runId)||
        ![null,'abnormal','normal'].includes(mark)||![null,'abnormal','normal'].includes(previous))
      invalid('请重新选择待复核的记录');
    return pool.inspection({...base,type:'reviewVisual',accountId,runId,mark,previous});
  }
  if(body.type==='stop'){
    if(!ext.scanId||body.scanId!==ext.scanId)invalid('本轮检测已结束或已变化，请刷新');
    return pool.inspection({...base,type:'stop',scanId:ext.scanId});
  }
  if(body.type==='batch'){
    if(ext.policy.animation&&body.animation!==true)invalid('请刷新页面并确认原生动画用量');
    const ids=body.accountIds;
    if(!Array.isArray(ids)||!ids.length||ids.length>500||new Set(ids).size!==ids.length)
      invalid('请选择 1 到 500 个账号');
    const eligible=new Set(monitor.records.filter(r=>r.canCheck&&!r.checking&&!r.queued).map(r=>r.accountId));
    if(!current.connected||!ext.initialized||ext.needsReview||ids.some(id=>!eligible.has(id)))
      invalid('账号状态已变化，请刷新后重新选择');
    await pool.checkAllQuality({accountIds:ids});
    return {accepted:ids.length};
  }
  const {source,model}=body.judge||{};
  const validJudge=modelId(model)&&(['local','preset'].includes(source))&&
    (source!=='preset'||ext.judge?.preset?.endsWith(' / '+model));
  if(body.type==='testJudge'){
    if(!validJudge)invalid('请选择有效的视觉裁判');
    return pool.inspection({...base,type:'testJudge',source,model});
  }
  const {mode,benchmark,enabled,vision,settings}=body;
  if(typeof enabled!=='boolean'||typeof vision!=='boolean'||!['objective','drawing','both'].includes(mode)||
    !settings||!modelId(settings.model)||!['low','medium','high','xhigh','max'].includes(settings.effort)||
    !Number.isInteger(settings.intervalMinutes)||settings.intervalMinutes<1||settings.intervalMinutes>10080||
    !Number.isInteger(settings.concurrency)||settings.concurrency<1||settings.concurrency>16||
    !['custom','combined','builtin'].includes(settings.bankMode)||
    (settings.bankMode!=='builtin'&&!monitor.settings.questions?.some(q=>q.enabled))||
    (benchmark && (!ext.benchmarks.includes(benchmark)||settings.bankMode!=='builtin'||mode==='drawing'))||
    (vision&&(!validJudge||mode==='objective')))invalid('请检查模型、题库、裁判、间隔和并发设置');
  const questionTimeoutSeconds=settings.questionTimeoutSeconds===undefined
    ? ext.policy.questionTimeoutSeconds : settings.questionTimeoutSeconds;
  if(!Number.isInteger(questionTimeoutSeconds)||questionTimeoutSeconds<10||questionTimeoutSeconds>1800)
    invalid('单题限时需为 10 至 1800 秒的整数');
  if(body.animation!==undefined && (typeof body.animation!=='boolean'||body.animation&&mode!=='drawing'))invalid('请选择有效的鹈鹕题型');
  const policy={...ext.policy,mode,vision,questionTimeoutSeconds};
  if(body.animation===true)policy.animation=true;
  else if(body.animation===false||mode!=='drawing')delete policy.animation;
  if(benchmark) policy.benchmark=benchmark;
  else delete policy.benchmark;
  if(mode==='drawing'||(benchmark&&benchmark!=='cockpitMixed')||mode==='both'&&!vision){
    policy.isolate=false;
    policy.restore=false;
  }
  if(monitor.running||monitor.queuedCount)invalid('检测仍在进行，结束后再保存');
  const needsJudge=vision&&(ext.needsReview||ext.judge?.source!==source||!ext.provider?.endsWith(' / '+model));
  if(body.preserveScope&&needsJudge)invalid('仅修改时限时不能更换裁判');
  if(needsJudge){
    const updated=await pool.inspection({...base,type:'saveJudge',source,model});
    base.version=updated.qualityMonitor.inspection.version;
  }
  try{
    const {bankMode,effort,intervalMinutes,concurrency}=settings;
    return await pool.inspection({...base,type:'configure',enabled,policy,...(body.preserveScope===true?{preserveScope:true}:{}),
      settings:{model:settings.model,effort,bankMode,intervalMinutes,concurrency}});
  }catch(error){
    if(needsJudge)invalid('裁判已保存，检测配置尚未确认，请刷新后重新保存');
    throw error;
  }
}

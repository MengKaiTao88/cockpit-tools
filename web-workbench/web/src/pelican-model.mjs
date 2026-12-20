import {visualCheck} from './pelican-verdict.mjs';
export const endpoint='/api/cockpit/pool/inspection';
export const labels={
  animation:'鹈鹕动画（官方原题）',drawing:'鹈鹕骑车（静态）',builtin:'内置三道题',combined:'内置 + 自定义',custom:'自定义题',
  cockpitMixed:'Cockpit 综合题库',ifeval1075:'指令遵循',simple1:'简单题 1',simple4:'简单题 4',livezebra5:'逻辑推理',
  cockpitMathExactV1:'精确计算',cockpitCodeTraceV1:'代码推演',cockpitContextLedgerV1:'上下文追踪',cockpitMultiStepV1:'多步推理',
};
const reasons={
  model_capacity:'模型繁忙',model_mismatch:'返回模型不匹配',quota:'额度不足',rate_limit:'请求受限',
  cancelled:'已停止',preview_error:'动画预览生成失败',network_error:'网络异常',timeout:'请求超时',auth_required:'授权失效',unsafe_image:'图片格式不支持',
  missing_image:'未返回图片',vision_error:'视觉裁判请求失败',invalid_score:'评分格式无效',vision_off:'未启用视觉评分',
  stale_result:'账号或设置已变化',incomplete:'响应不完整',format_error:'回答格式异常',wrong_answer:'答案不符',
  correct:'答案正确',no_objective:'仅检测鹈鹕',transport_unavailable:'检测工具不可用',probe_error:'检测异常'
};
export const reason=code=>reasons[code]||code||'没有检测记录';
export function classify(item,threshold){
  if(!item)return '未测';
  const v=item.visual;
  if(item.reason==='cancelled')return '已停止';
  if(item.reason==='stale_result')return '失败';
  if(v?.reason==='vision_off')return item.result==='failed'?'低分':'未评分';
  if(v){
    if(!Number.isInteger(v.score))return '失败';
    if(v.score<threshold||item.result==='failed')return '低分';
    if(v.manualVerdict==='abnormal')return '异常';
    const automatic=visualCheck(item).state;
    return v.manualVerdict==='normal'&&automatic==='待复核'?'正常':automatic;
  }
  return item.result==='passed'?'正常':item.result==='failed'?'低分':'失败';
}
export function verdict(item){
  if(!item)return '暂无检测记录';
  const v=item.visual;
  if(v?.manualVerdict==='abnormal')return '人工复核 · 标记异常';
  if(v?.manualVerdict==='normal'&&visualCheck(item)?.state==='待复核')return '人工复核 · 确认正常';
  if(Number.isInteger(v?.score))return (item.result==='failed'?'客观题未通过，':'')+visualCheck(item).text;
  if(v?.reason==='timeout'){
    const stage={headers:'等待响应头超时',idle:'等待流数据超时',upstream:'模型服务超时',startup:'检测进程启动超时',waiting:'等待模型结果超时',network:'连接异常后超时',responding:'输出未完成，已超时',finishing:'检测进程收尾超时',retry:'重试等待超时'};
    return stage[v.timeoutStage]||'请求超时';
  }
  return reason(v?.reason||item.reason);
}
export function accounts(data){
  const q=data.status?.qualityMonitor, groups=data.status?.accountGroups||data.details?.accountGroups;
  const names=new Map(groups?.groups?.map(g=>[g.id,g.name]));
  const records=new Map(q?.records?.map(r=>[r.accountId,r]));
  const catalog=data.details?.accounts??data.details?.members?.map(r=>({...r,accountId:r.sourceAccountId||r.accountId,member:true}))??[];
  return [...new Map(catalog.map(r=>[r.accountId,r])).values()].map(r=>{
    const id=r.accountId,record=records.get(id),history=record?.history||[],last=history.at(-1);
    const blocked={authorization:'授权异常',protected:'受保护',group:'不在检测分组',unconfirmed:'请重新保存配置确认范围',
      pending:'等待核对',isolated:'已隔离',unavailable:'账号暂不可测'};
    const skip=record?.checking?'检测中':record?.queued?'排队中':r.paused?'手动暂停':!r.member?'非 API 成员':
      !record?.canCheck?(blocked[record?.skipReason]||'请保存配置确认范围'):'';
    return {id,name:r.email||record?.label||id,plan:r.plan?.toUpperCase()||'—',api:!!r.member,quota:r.quota,
      group:names.get(groups?.assignments?.[id])||'未分组',history,last,skip,record,
      inFlight:!!(record?.checking||record?.queued),
      status:record?.checking?'检测中':record?.queued?'排队中':classify(last,q?.inspection?.policy.threshold??6)};
  });
}
export const modelOf=label=>label?.split(' / ').at(-1)||'';
export function savedDraft(q){
  const {settings:s,inspection:e}=q,policy=e.policy;
  const bank=policy.benchmark||s.bankMode;
  return {model:s.model,effort:s.effort,intervalMinutes:s.intervalMinutes,concurrency:s.concurrency,questionTimeoutSeconds:s.questionTimeoutSeconds??900,
    bank:policy.mode==='drawing'?(policy.animation?'animation':'drawing'):(policy.mode==='both'?'both:':'')+bank,
    source:policy.vision?e.judge.source:'off',judge:modelOf(e.provider)||s.model};
}
export function command(draft,ext,enabled){
  const {model,effort,concurrency,intervalMinutes,bank,source,judge}=draft;
  const mode=['animation','drawing'].includes(bank)?'drawing':bank.startsWith('both:')?'both':'objective';
  const key=bank.replace(/^both:/,'');
  return {type:'configure',confirmed:true,version:ext.version,enabled,mode,animation:bank==='animation',vision:source!=='off'&&mode!=='objective',
    ...(ext.benchmarks.includes(key)?{benchmark:key}:{}),judge:{source,model:judge},
    settings:{model,effort,questionTimeoutSeconds:Number(draft.questionTimeoutSeconds??ext.policy.questionTimeoutSeconds??900),concurrency:Number(concurrency),intervalMinutes:Number(intervalMinutes),
      bankMode:['custom','combined'].includes(key)?key:'builtin'}};
}
export const duration=ms=>{
  if(!Number.isFinite(ms))return '—';
  const s=Math.round(ms/1000);
  return s>=60?Math.floor(s/60)+' 分 '+String(s%60).padStart(2,'0')+' 秒':s+' 秒';
};
export const clock=at=>at?new Date(at).toLocaleTimeString('zh-CN',{hour12:false}):'—';
export const fullTime=at=>at?new Date(at).toLocaleString('zh-CN',{hour12:false}):'—';
export const tokens=n=>!Number.isSafeInteger(n)?'—':n>=10000?(n/1000).toFixed(1)+'k':String(n);

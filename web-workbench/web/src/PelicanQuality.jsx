import React,{useEffect,useState,useRef} from 'react';
import {BrainCircuit,Timer,ChevronUp,ChevronDown,RefreshCw,ListChecks,Play,Eye,Check,Users,CircleCheck,Search,
  Folder,Box,Maximize2,Clock3,CloudOff,RotateCw,X,TimerOff} from 'lucide-react';
import CockpitQuality from './CockpitQuality';
import {accounts,classify,clock,command,duration,endpoint,fullTime,labels,modelOf,reason,savedDraft,tokens,verdict} from './pelican-model.mjs';

function Picture({request,id,item,open}){
  const runId=item?.visual?.hasImage?item.runId:null;
  const [image,setImage]=useState(null);
  useEffect(()=>{
    if(!runId)return;
    const controller=new AbortController();
    request(endpoint,{type:'image',accountId:id,runId},controller.signal)
      .then(({png})=>{if(!controller.signal.aborted)setImage({runId,png});})
      .catch(()=>{if(!controller.signal.aborted)setImage({runId,error:true});});
    return ()=>controller.abort();
  },[id,runId,request]);
  const current=image?.runId===runId?image:null;
  const empty=!item?'暂无检测记录':runId?(!current?'载入中…':current.error?'图片加载失败':'图片已过期'):
    item.mode==='objective'||(!item.visual&&item.result!=='ungraded')?'客观题检测':'未返回图片';
  return <button className="picture" title="查看两次检测结果" onClick={()=>open(current?.png)}>
    {current?.png?<><img className="art" src={'data:image/png;base64,'+current.png} alt="鹈鹕骑车检测结果"/>
      <span className="zoom"><Maximize2 className="icon"/></span></>:<span className="empty">
      {item&&item.result==='ungraded'?<CloudOff className="icon"/>:<Clock3 className="icon"/>}{empty}</span>}
  </button>;
}
function Elapsed({start}){
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    const timer=window.setInterval(()=>setNow(Date.now()),1000);
    return ()=>window.clearInterval(timer);
  },[]);
  return <strong className="elapsed" role="timer">已用 {Math.max(0,Math.floor((now-start)/1000))} 秒</strong>;
}

function LiveRound({row,monitor,offline}){
  const {checking,checkStartedAt}=row.record;
  const settings=monitor.settings, policy=monitor.inspection.policy;
  const waiting=!checking, title=offline?'状态待同步':waiting?'排队中':policy.animation?'鹈鹕动画检测中':policy.mode==='drawing'?'鹈鹕检测中':'检测中';
  const start=checking&&checkStartedAt>0?checkStartedAt:null;
  return <section className={'round live-round'+(waiting||offline?' waiting':'')}>
    <div className="row between cap"><b>本次检测</b><span className="badge blue">{offline?'连接中断':row.status}</span></div>
    <div className="picture live-box">
      {waiting||offline?<Clock3 className="icon"/>:<RefreshCw className="icon rotating"/>}
      <b>{title}</b>
      {!offline&&start?<Elapsed start={start}/>:<small>{offline?'恢复连接后更新':waiting?'等待空闲名额':'等待开始时间'}</small>}
    </div>
    <div className="time"><span><Clock3 className="icon"/>{start?'开始 '+clock(start):'尚未开始'}</span>
      <span>{settings.questionTimeoutSeconds?'单题限时 '+settings.questionTimeoutSeconds+' 秒':''}</span></div>
    <div className="usage"><span>检测 —</span><span>裁判 —</span><span>Token</span></div>
    <div className="verdict">{offline?'暂时无法获取最新状态':waiting?'轮到此账号时自动开始':'结果返回后自动更新'}</div>
  </section>;
}

function Round({request,row,threshold,previous=false,open,detail=false,monitor,offline,review,reviewBusy,rescore,rescoreBusy}){
  if(row.inFlight&&!previous)return <LiveRound row={row} monitor={monitor} offline={offline}/>;
  const item=row.history.at(previous&&!row.inFlight?-2:-1),v=item?.visual;
  const state=classify(item,threshold),kind=({'正常':'good','低分':'bad','异常':'bad','待复核':'fail','失败':'fail'})[state]||'';
  const count=item?.tokens??item?.usage?.total_tokens, text=verdict(item);
  return <section className={'round'+(previous?' previous':'')}>
    <div className="row between cap"><b>{previous?'上一次':'最近一次'}{item?.mode==='drawing'?(item.animation?' · 官方题':' · 静态'):''}</b>
      <span className={'badge '+kind}>{state}{!v?.manualVerdict&&!['异常','待复核'].includes(state)&&Number.isInteger(v?.score)?' '+v.score+'/10':''}</span></div>
    <Picture request={request} id={row.id} item={item} open={open}/>
    <div className="time" title={fullTime(item?.startedAt)+' → '+fullTime(item?.at)}><span><Clock3 className="icon"/>{item?clock(item.at):'未开始'}</span><span>{duration(item?.durationMs)}</span></div>
    <div className="usage"><span title={'检测 Token '+(count??'未返回')}>检测 <b>{tokens(count)}</b></span>
      <span title={'视觉裁判 Token '+(v?.tokens??'未返回')}>裁判 <b>{tokens(v?.tokens)}</b></span><span>Token</span></div>
    <div className={'verdict '+kind} title={text}>{text}</div>
    {detail&&v?.hasImage&&Number.isInteger(v.score)&&!row.inFlight&&rescore&&
      (v.manualVerdict||['正常','待复核'].includes(state))&&
      <div className="row wrap review-tools"><button disabled={rescoreBusy} onClick={()=>rescore(row,item)}>仅重新裁判</button>
        {v.manualVerdict?<button disabled={reviewBusy} onClick={()=>review(row,item,null)}>撤销标记</button>:<>
          <button disabled={reviewBusy} onClick={()=>review(row,item,'abnormal')}>标为异常</button>
          {state==='待复核'&&<button disabled={reviewBusy} onClick={()=>review(row,item,'normal')}>确认正常</button>}
        </>}
        <small>只发送已保存图片，不重新生成</small>
      </div>}
    {detail&&item&&<p className="note">{fullTime(item.at)}<br/>请求模型 {item.model} / {item.effort}<br/>
      {item.benchmark?labels[item.benchmark]||item.benchmark:item.mode==='drawing'?(item.animation?labels.animation:labels.drawing):labels[item.bank]||'客观题'}
      {item.mode==='both'?' + 静态鹈鹕':''} · {duration(item.probeMs??item.durationMs)}
      {item.animation&&<><br/>{v?.animated?'动画片段':v?.hasImage?'静态输出 · 未观察到画面变化':'没有可播放的预览'}</>}
      {Number.isInteger(v?.score)&&<><br/>裁判原分 {v.score}/10{item.animation?' · '+(v.samples??1)+' 帧':''}</>}
      {v&&<><br/>裁判 {modelOf(v.source)||'—'} · {duration(v.durationMs)}</>}
      {v?.parts&&<><br/>主体、车架、姿态、完整度　{v.parts.join(' / ')}</>}</p>}
  </section>;
}
function Account({row,selected,selecting,toggle,detail,ask,disabled,...round}){
  const [expanded,setExpanded]=useState(false);
  const hasPrevious=row.history.length>(row.inFlight?0:1);
  const quota=minutes=>{
    const n=row.quota?.windows?.find(w=>w.windowMinutes===minutes)?.remainingPercent;
    return n==null?'—':Math.round(n)+'%';
  };
  return <article className={selected?'selected':''}>
    <div className="row who">{selecting&&<input type="checkbox" aria-label={'选择 '+row.name} checked={selected} onChange={toggle}/>}
      <div className="email" title={row.name}>{row.name}</div>
      <span className={'push plan'+(row.plan.includes('PRO')?' pro':'')}>{row.plan}</span></div>
    <div className="row meta"><Folder className="icon"/><span className="clip" title={row.group}>{row.group}</span>
      <span className="meter" title={row.quota?.status==='stale'?'额度缓存已过期':'Cockpit 缓存的剩余额度'}>5h {quota(300)} · 周 {quota(10080)}</span></div>
    <div className="returned"><Box className="icon"/><span className="clip" title="CLI 未单独返回实际模型标识">请求模型 · {(row.inFlight?round.monitor.settings.model:row.last?.model)||'—'}</span></div>
    <Round row={row} {...round} open={detail}/>
    {hasPrevious&&expanded&&<Round row={row} {...round} open={detail} previous/>}
    <div className="row between actions">
      <button className="plain blue" onClick={detail}>详情与历史</button>
      {hasPrevious&&<button className="plain" aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>
        {expanded?'收起':'上一次'}{expanded?<ChevronUp className="icon"/>:<ChevronDown className="icon"/>}
      </button>}
      <button disabled={disabled||!!row.skip} title={row.skip||'复测该账号'} onClick={ask}><RotateCw className="icon"/>
        {row.record?.checking?'检测中':row.record?.queued?'排队中':'复测'}</button></div>
  </article>;
}
function Modal({title,close,children}){
  const ref=useRef(null);
  useEffect(()=>{const d=ref.current;d.showModal();return ()=>d.close();},[]);
  return <dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();close();}}
    onClick={e=>{if(e.target!==ref.current)return;const r=ref.current.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}}>
    <div className="row between"><h2>{title}</h2><button className="plain" aria-label="关闭" onClick={close}><X className="icon"/></button></div>
    {children}</dialog>;
}
function Field({label,value,options,set,max,disabled}){
  return <label>{label}{options?<select value={value} disabled={disabled} onChange={e=>set(e.target.value)}>
    {options.map(x=>{const [id,name,off]=Array.isArray(x)?x:[x,x];return <option value={id} key={id} disabled={off}>{name}</option>;})}
  </select>:<input type="number" required min={1} max={max} disabled={disabled} value={value} onChange={e=>set(e.target.value)}/>}</label>;
}
const unique=items=>[...new Set(items.filter(Boolean))];
const draftKey='pelican.web.draft.v1';
const readDraft=()=>{try{return JSON.parse(sessionStorage.getItem(draftKey));}catch{return null;}};
export default function PelicanQuality({data,onOpenJob}){
  const [draft,update]=useState(readDraft),[models,setModels]=useState([]),[folded,fold]=useState(false);
  const [view,setView]=useState(0),[filter,setFilter]=useState('全部'),[search,setSearch]=useState('');
  const [selected,select]=useState(null),[more,setMore]=useState(false);
  const [modal,show]=useState(null),[msg,tell]=useState(null),[pending,setPending]=useState(false);
  const lock=useRef(false);
  const q=data.status?.qualityMonitor,e=q?.inspection;
  const [batch,setBatch]=useState(null);
  // Compare run IDs with the snapshot before submission. An idle queue alone
  // doesn't mean that all accounts produced a new result.
  useEffect(()=>{
    if(!batch||batch.finished||!q||!data.status.helperConnected||batch.before===q)return;
    const records=new Map(q.records.map(r=>[r.accountId,r]));
    let done=0,failed=0,running=0,queued=0;
    for(const [id,previous] of batch.ids){
      const record=records.get(id),last=record?.history.at(-1);
      if(record?.checking)running++;
      else if(record?.queued)queued++;
      else if(last?.runId&&last.runId!==previous){
        done++;
        if(classify(last,q.inspection.policy.threshold)==='失败')failed++;
      }
    }
    const finished=done===batch.ids.size||(!running&&!queued&&!q.running&&!q.queuedCount);
    setBatch({...batch,before:q,done,failed,running,queued,finished});
  },[q,batch,data.status?.helperConnected]);
  useEffect(()=>{
  if(!e)return;
    const c=new AbortController();
    data.request(endpoint,{type:'catalog'},c.signal).then(r=>setModels(r.models)).catch(()=>{});
    return ()=>c.abort();
  },[data.request,!!e]);
  useEffect(()=>{try{if(draft)sessionStorage.setItem(draftKey,JSON.stringify(draft));else sessionStorage.removeItem(draftKey);}catch{}},[draft]);
  if(!e)return <div className="pelican"><section className="panel"><div className="row"><BrainCircuit className="icon"/><h1>鹈鹕智力巡检</h1>
    <button className="push" onClick={data.reload}>刷新</button></div>
    <p>{!data.status?'正在连接本机工作台…':'巡检服务暂不可用，请检查本机连接。'}</p></section></div>;
  const base=savedDraft(q),d=draft?.values||base,dirty=!!draft;
  const busy=data.busy||pending||!data.status.helperConnected;
  const unavailable=busy||!data.status.connected||!data.details||data.details.stale;
  const threshold=e.policy.threshold;
  const rows=accounts(data),active=rows.filter(r=>r.api).length;
  const counts=Object.fromEntries(['正常','低分','失败','未测','未评分','已停止','异常','待复核'].map(s=>[s,rows.filter(r=>r.status===s).length]));
  const group=view===2?rows:rows.filter(r=>r.api===(view===0));
  const filtered=group.filter(r=>(filter==='全部'||r.status===filter)&&
    [r.name,r.group,r.plan].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const chosen=selected?rows.filter(r=>selected.has(r.id)):filtered;
  const stats=[['库内账号',rows.length],['API 内',active],['非 API',rows.length-active],['正常',counts.正常,'ok'],['低分',counts.低分,'bad'],['失败',counts.失败,'fail'],['未测',counts.未测]];
  const filters=['全部','低分','正常','失败','未测'];
  for(const name of ['异常','待复核']){
    if(counts[name]||filter===name){stats.push([name,counts[name],name==='异常'?'bad':'fail']);filters.push(name);}
  }
  for(const name of ['检测中','排队中']){
    const count=rows.filter(r=>r.status===name).length;
    if(count||filter===name){stats.push([name,count,'blue']);filters.push(name);}
  }
  if(counts.未评分||filter==='未评分'){stats.push(['未评分',counts.未评分]);filters.push('未评分');}
  if(counts.已停止||filter==='已停止'){stats.push(['已停止',counts.已停止]);filters.push('已停止');}
  const bankOptions=['builtin',...e.benchmarks,'custom','combined'];
  const banks=[['animation',labels.animation],['drawing',labels.drawing],...bankOptions.map(k=>[k,labels[k]||k]),...bankOptions.map(k=>['both:'+k,'静态鹈鹕 + '+(labels[k]||k)])];
  const visual=d.bank==='animation'||d.bank==='drawing'||d.bank.startsWith('both:');
  const preset=modelOf(e.judge?.preset);
  const choices=unique([base.model,base.judge,...models,'gpt-6.3-astra','gpt-6.3','gpt-5.5',d.model,d.judge]);
  function set(key,value){
    const next={...d,[key]:value};
    if(key==='source'&&value==='preset')next.judge=preset;
    if(key==='source'&&value==='local'&&d.source==='preset')next.judge=base.model;
    update(JSON.stringify(next)===JSON.stringify(base)?null:{version:draft?.version||e.version,values:next});
    tell(null);
  }
  const field=key=>({value:d[key],set:value=>set(key,value),disabled:pending});
  function scope(v,f='全部'){setView(v);setFilter(f);setSearch('');}
  function ask(list){
    if(dirty||!e.initialized||e.needsReview){fold(false);tell({error:true,text:'请先保存配置，再按已保存的题目检测。'});return;}
    const ids=list.filter(r=>!r.skip).map(r=>r.id);
    const skipped=list.filter(r=>r.skip).reduce((a,r)=>({...a,[r.skip]:(a[r.skip]||0)+1}),{});
    show({title:'确认检测范围',body:{type:'batch',confirmed:true,version:e.version,accountIds:ids,animation:!!e.policy.animation},disabled:!ids.length,
      text:'已选 '+list.length+' 个账号，可测 '+ids.length+' 个。'+Object.entries(skipped).map(([k,n])=>k+' '+n+' 个').join('，'),
      note:base.model+' / '+base.effort+' · '+banks.find(([key])=>key===base.bank)?.[1]+(e.policy.vision?' · 裁判 '+base.judge:' · 视觉评分关闭')+' · 并发 '+base.concurrency+' · 每题限时 '+base.questionTimeoutSeconds+' 秒。'+(e.policy.animation?'动画生成可能耗时更长、消耗更多 Token。'+(e.policy.vision?'裁判一次请求最多检查 3 帧，可能增加图片用量。':''):'检测将消耗额度。')});
  }
  function save(enabled){
    if(draft&&draft.version!==e.version){tell({error:true,text:'后台设置已变化，请放弃草稿后重新选择。'});return;}
    const body=command(d,e,enabled);
    if(body.settings.bankMode!=='builtin'&&!q.settings.questions?.some(x=>x.enabled)){tell({error:true,text:'请先到下方更多管理的「题目与答案」添加并启用自定义题。'});return;}
    const timer=q.settings.scheduleType==='daily'?'每天 '+q.settings.dailyTime:q.settings.scheduleType==='cron'?q.settings.cron:'每 '+d.intervalMinutes+' 分钟';
    show({title:enabled?(q.enabled?'保存定时检测配置':'开启定时检测'):(q.enabled?'暂停定时检测':'保存配置'),body,
      text:d.model+' / '+d.effort+' · '+banks.find(([key])=>key===d.bank)?.[1]+(body.vision?' · 裁判 '+d.judge:' · 视觉评分关闭'),
      note:(body.animation?'官方动画题可能增加耗时和用量。':'')+'范围 '+e.targets+' 个账号，最大并发 '+d.concurrency+'，单题限时 '+body.settings.questionTimeoutSeconds+' 秒。'+(enabled?timer+'，保存后可能立即执行并消耗额度。':'定时关闭，保存不会发起检测。')+
        ((e.policy.isolate||e.policy.restore)?'当前有自动处置策略，单项测试将停用自动处置。':'')});
  }
  async function rescore(row,item){
    if(lock.current)return;
    lock.current=true;setPending(true);
    try{
      await data.request(endpoint,{type:'rescoreVisual',version:e.version,confirmed:true,items:[{accountId:row.id,runId:item.runId}]});
      tell({text:'裁判已重新评分，未重新生成图片。'});
    }catch(err){tell({error:true,text:err.message});}
    finally{lock.current=false;setPending(false);data.reload();}
  }
  async function review(row,item,mark){
    if(lock.current)return;
    lock.current=true;setPending(true);
    try{
      await data.request(endpoint,{type:'reviewVisual',version:e.version,confirmed:true,accountId:row.id,
        runId:item.runId,mark,previous:item.visual.manualVerdict??null});
      tell(null);
    }catch(err){show(null);tell({error:true,text:err.message});}
    finally{lock.current=false;setPending(false);data.reload();}
  }
  function stop(){
    show({title:'停止本轮检测',body:{type:'stop',version:e.version,scanId:e.scanId,confirmed:true},
      text:'停止本轮全部检测，包括正在检测的 '+q.runningCount+' 个和排队的 '+q.queuedCount+' 个账号。',
      note:'保留已完成的结果，停止不计低分。定时设置不变，已发出的请求可能已经消耗额度。'});
  }
  function test(){
    show({title:'测试视觉裁判',body:{type:'testJudge',version:e.version,confirmed:true,judge:{source:d.source,model:d.judge}},
      text:'向 '+d.judge+' 发送一张内置测试图，将消耗一次裁判请求的额度。',note:'不会提交账号历史图片或更改配置。'});
  }
  async function confirm(){
    if(lock.current)return;
    lock.current=true;setPending(true);
    const {body}=modal;
    show(null);tell({text:'正在处理…'});
    try{
      const result=await data.request(endpoint,body);
      if(body.type==='stop'){setBatch(null);tell({text:'已请求停止本轮检测，已完成的结果保留。'});}
      if(body.type==='configure'){update(null);tell({text:'配置已保存。'});}
      if(body.type==='batch'){
        const ids=new Map(rows.filter(r=>body.accountIds.includes(r.id)).map(r=>[r.id,r.last?.runId]));
        setBatch({ids,before:q,done:0,failed:0,running:0,queued:0,finished:false});
        setFilter('全部');
        tell(null);
      }
      if(body.type==='testJudge')tell({error:result.score==null,text:(result.score==null?reason(result.reason):'视觉裁判测试 '+result.score+'/10')+' · '+duration(result.durationMs)+' · '+tokens(result.tokens)+' Token'});
    }catch(err){tell({error:true,text:err.message});}
    finally{lock.current=false;setPending(false);data.reload();}
  }
  const close=()=>show(null);
  const detail=rows.find(r=>r.id===modal?.id);
  const round={request:data.request,threshold,monitor:q,review,reviewBusy:busy,rescore,rescoreBusy:busy,offline:!data.status.helperConnected};
  const scheduled=q.enabled&&!e.needsReview;
  const warning=!data.status.helperConnected?'后台断连，当前显示缓存。':data.details?.stale?'账号列表更新失败，请刷新。':q.lastError||(
    e.needsReview?'配置需要重新确认，请检查后保存。':!e.initialized?'请先保存巡检配置。':e.scopeChanged?'账号范围有变化，请保存配置确认新成员。':'');

  return <><div className="pelican">
    <section className="panel">
      <div className="row title"><span className="brain"><BrainCircuit className="icon"/></span><h1>鹈鹕智力巡检</h1>
        <button className={'pause'+(scheduled?' on':'')} disabled={busy||dirty} title={dirty?'请先保存配置':'切换定时检测'} onClick={()=>save(!q.enabled)}>
          {scheduled?<Timer className="icon"/>:<TimerOff className="icon"/>}{scheduled?'定时已开启':q.enabled?'定时待确认':'定时已暂停'}</button>
        <div className="row toolbar push"><button className="plain" id="fold" onClick={()=>fold(!folded)}>
          {folded?<ChevronDown className="icon"/>:<ChevronUp className="icon"/>}{folded?'展开配置':'收起配置'}</button>
          <button title="刷新" disabled={pending} onClick={()=>{tell(null);data.reload();}}><RefreshCw className="icon"/><span className="hideSmall">刷新</span></button>
          <button id="select" onClick={()=>select(selected?null:new Set())}>{selected?<X className="icon"/>:<ListChecks className="icon"/>}{selected?'取消选择':'批量选择'}</button>
          {e.scanId&&(q.runningCount>0||q.queuedCount>0)&&<button id="stop" disabled={busy} onClick={stop}>停止本轮</button>}
          <button className="primary" id="start" disabled={unavailable||!chosen.length} onClick={()=>ask(chosen)}><Play className="icon"/>{selected?'检测所选 ('+chosen.length+')':'立即检测'}</button></div>
      </div>
      <div className="summary" id="stats">{stats.map(([label,n,kind],i)=><button key={label} title="全部账号统计" onClick={()=>scope(i===1?0:i===2?1:2,i>2?label:'全部')}>{label} <b className={kind}>{data.details?n:'—'}</b></button>)}</div>
      <form id="config" hidden={folded} onSubmit={event=>{event.preventDefault();save(q.enabled);}}>
        <div className="fields">
          <Field label="检测模型" {...field('model')} options={choices}/>
          <Field label="推理强度" {...field('effort')} options={['medium','low','high','xhigh','max']}/>
          <Field label="测试题目" {...field('bank')} options={banks}/>
          <Field label="间隔（分钟）" {...field('intervalMinutes')} max={10080} disabled={pending||q.settings.scheduleType!=='interval'}/>
          <Field label="最大并发" {...field('concurrency')} max={16}/>
          <Field label="视觉裁判来源" {...field('source')} disabled={pending||!visual} options={[['local','Cockpit 本地 API'],['preset',preset?'自定义接口':'自定义接口（未配置）',!preset],['off','关闭视觉评分']]}/>
          <Field label="视觉裁判模型" {...field('judge')} disabled={pending||!visual||d.source!=='local'} options={d.source==='preset'?[preset]:choices}/>
        </div>
        {d.bank==='animation'&&<div className="native-prompt"><b>官方原题</b> {e.nativePrompt}
          <div className="note">HTML / SVG 动画 · 循环预览片段{d.source!=='off'?' · 视觉裁判对比首、中、尾帧':''}</div></div>}
        <div className="row bottom"><span className="note"><i className={'dot '+(data.status.connected?'ok':'')}/> {data.status.connected?'本地 API 已连接':'本地 API 未连接'}</span>
          <span className="note long">·</span><span className="note long">{!visual?'仅检测客观题':d.source==='off'?'已关闭视觉评分，保留检测图片':'低于 '+threshold+' 分为低分，结构异常单独标记，证据不足待复核'}</span>
          <label className="note timeout-setting" title="每道题从开始执行时计时，排队不计时。默认 900 秒（15 分钟），可设置 10 至 1800 秒。">单题限时<input type="number" required min={10} max={1800} step={1}
            value={d.questionTimeoutSeconds??base.questionTimeoutSeconds} disabled={pending}
            onChange={event=>set('questionTimeoutSeconds',event.target.value)}/>秒</label>
          <button className="push" type="button" disabled={busy||!visual||d.source==='off'} onClick={test}><Eye className="icon"/>测试视觉裁判</button>
          <button type="submit" className="primary" disabled={busy}><Check className="icon"/>保存配置</button>
        </div>
      </form>
      {dirty&&<div className="msg">有未保存的修改　<button className="plain blue" onClick={()=>{update(null);tell(null);}}>放弃草稿</button></div>}
      {batch&&<div className="msg batch-progress" role="status">
        <span>{batch.finished?'本批结束':'本批进度'} <b>{batch.done} / {batch.ids.size}</b> 已返回
          {batch.failed>0&&' · 失败 '+batch.failed}
          {batch.finished&&batch.done<batch.ids.size&&' · 未返回新记录 '+(batch.ids.size-batch.done)}
          {!batch.finished&&(round.offline?' · 等待重新连接':' · 检测中 '+batch.running+' · 排队 '+batch.queued)}
        </span>
        <progress value={batch.done} max={batch.ids.size} aria-label="本批已返回结果"/>
        <button className="plain" aria-label="隐藏批次进度" onClick={()=>setBatch(null)}><X className="icon"/></button>
      </div>}
      {(q.enabled||((!batch||batch.finished)&&(q.running||q.queuedCount>0)))&&<div className="msg">检测中 {q.runningCount} · 排队 {q.queuedCount} · 上次 {fullTime(q.lastCheckAt)} · 下次 {scheduled?fullTime(q.nextCheckAt):'暂停'}</div>}
      {warning&&<div className="msg error" role="alert">{warning}</div>}
      {msg&&<div className={'msg'+(msg.error?' error':'')} role="status">{msg.text}</div>}
    </section>
    <div className="row bar"><div className="tabs" id="tabs">{['API 内账号','非 API 账号'].map((label,i)=>
      <button key={label} className={view===i?'active':''} onClick={()=>scope(i)}>{i?<Users className="icon"/>:<CircleCheck className="icon"/>}{label} <small>{i?rows.length-active:active}</small></button>)}</div>
      <div className="row right"><div className="filters">{filters.map(f=><button key={f} className={filter===f?'active':''} onClick={()=>{setFilter(f);}}>{f}</button>)}</div>
        <label className="search"><Search className="icon"/><input type="search" aria-label="搜索账号或分组" placeholder="搜索账号或分组" value={search} onChange={event=>{setSearch(event.target.value);}}/></label>
      </div>
    </div>
    {selected&&<div id="multi" className="row wrap">
      <button onClick={()=>select(new Set([...selected,...filtered.map(r=>r.id)]))}>全选筛选结果</button>
      <button onClick={()=>select(new Set())}>清空</button><small>已选 {chosen.length} 个账号</small></div>}
    <div className="grid">
      {filtered.map(r=><Account key={r.id} row={r} {...round} disabled={unavailable} selected={selected?.has(r.id)} selecting={!!selected}
        toggle={()=>{const next=new Set(selected);if(!next.delete(r.id))next.add(r.id);select(next);}}
        detail={()=>show({id:r.id})} ask={()=>ask([r])}/>)}
      {!filtered.length&&<div className="panel zero">{data.details?'没有符合条件的账号':'正在读取账号…'}　<button onClick={()=>scope(2)}>重置筛选</button></div>}
    </div>
    <div className="row footer"><span>{view===2?'所有分组 · ':''}共 {filtered.length} 个账号</span>
      <button className="more" onClick={()=>setMore(!more)}>{more?'收起管理':'更多管理'}{more?<ChevronUp className="icon"/>:<ChevronDown className="icon"/>}</button>
    </div>
    {modal&&<Modal title={detail?.name||modal.title||'账号已变化'} close={close}>
      {detail?modal.png?<><img className="full" alt="放大检测图" src={'data:image/png;base64,'+modal.png}/><button onClick={()=>show({id:detail.id})}>返回对比</button></>:<>
        <p>{detail.group} · {detail.plan} · {detail.skip||'可检测'}<br/>上次 {fullTime(detail.record?.lastCheckedAt)} · 下次 {scheduled&&detail.record?.scheduled?fullTime(detail.record?.nextDueAt):'未安排'}</p>
        <div className="columns">{[false,true].map(previous=><Round key={String(previous)} {...round} row={detail} previous={previous} detail open={png=>png&&show({id:detail.id,png})}/>)}</div>
        <div className="row between"><small>仅保留最近两张检测图</small><button className="primary" disabled={unavailable||!!detail.skip} onClick={()=>{close();ask([detail]);}}><RotateCw className="icon"/>单独复测</button></div>
        {detail.history.length>(detail.inFlight?1:2)&&<details><summary>更早记录</summary>{detail.history.slice(0,detail.inFlight?-1:-2).reverse().map(i=><div key={i.runId} className="line">{fullTime(i.at)} · {i.model} · {classify(i,threshold)} {i.visual?.score!=null?'原分 '+i.visual.score+'/10':''} · {duration(i.durationMs)} · 检测 {tokens(i.tokens??i.usage?.total_tokens)} / 裁判 {tokens(i.visual?.tokens)} Token</div>)}</details>}
      </>:modal.body?<><p>{modal.text}</p><p>{modal.note}</p><div className="row">
        <button className="push" onClick={close}>取消</button>
        <button className="primary" disabled={busy||modal.disabled||(modal.body.type==='batch'&&unavailable)||modal.body.version!==e.version||(modal.body.type==='stop'&&modal.body.scanId!==e.scanId)} onClick={confirm}>确认{modal.body.type==='configure'?'保存':modal.body.type==='stop'?'停止':'检测'}</button></div>
        {modal.body.version!==e.version&&<p>配置已变化，请重新确认。</p>}</>:<p>请刷新账号列表。</p>}
    </Modal>}
  </div>
  {more&&<div className="legacy-quality"><p className="wb-info-note">在此管理分组、题库、定时规则与历史。修改旧版检测设置后，请回到顶部重新保存确认巡检范围。</p><CockpitQuality data={data} onOpenJob={onOpenJob}/></div>}
  </>;
}

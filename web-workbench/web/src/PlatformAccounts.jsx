import React, {useEffect,useState} from "react";
import { RefreshCw, Search } from "lucide-react";
import {Button} from "./components/ui/button";
import {Input} from "./components/ui/input";
import {Card,CardHeader,CardTitle,CardDescription} from "./components/ui/card";
import {Table,TableBody,TableCell,TableHead,TableHeader,TableRow} from "./components/ui/table";
import {Tone,date,Empty} from "./Workbench";
import QualityStatus from "./QualityStatus";
import AccountGroupManager from "./AccountGroupManager";
export default function PlatformAccounts({data,onOpenJob,quality=false}) {
  const [search,setSearch]=useState(""),[groupFilter,setGroupFilter]=useState("all"),[selected,setSelected]=useState([]),[targetGroup,setTargetGroup]=useState("ungrouped"),[notice,setNotice]=useState("");
  const status=data.status?.qualityMonitor,groupState=data.status?.accountGroups||data.details?.accountGroups;
  const groups=groupState?.groups||[],assignments=groupState?.assignments||{};
  const catalog=data.details?.accounts || data.details?.members?.map(row=>({...row, accountId:row.sourceAccountId||row.accountId, member:true})) || [];
  const catalogKey=JSON.stringify(catalog.map(row=>row.accountId));
  const groupOf=id=>assignments[id]||"ungrouped";
  useEffect(()=>{setSelected([]);setNotice("");},[search,groupFilter]);
  useEffect(()=>{const ids=new Set(JSON.parse(catalogKey));setSelected(current=>current.every(id=>ids.has(id))?current:current.filter(id=>ids.has(id)));},[catalogKey]);
  useEffect(()=>{if(groupFilter!=="all"&&groupFilter!=="ungrouped"&&!groups.some(group=>group.id===groupFilter))setGroupFilter("all");if(targetGroup!=="ungrouped"&&!groups.some(group=>group.id===targetGroup))setTargetGroup("ungrouped");},[groupState?.revision]);
  const inGroup=row=>groupFilter==="all"||groupOf(row.accountId)===groupFilter;
  const rows=catalog.filter(row=>inGroup(row)&&(row.email||row.accountId).toLowerCase().includes(search.toLowerCase()));
  const probeFor=id=>status?.records?.find(q=>q.accountId===id);
  const eligible=row=>{
    const probe=probeFor(row.accountId);
    return !["review","manual_pause","manual_removed","deleted"].includes(probe?.phase)
      && (row.member&&!row.paused&&(!row.mode||row.mode==="codex")||["isolated","confirming","restore_pending"].includes(probe?.phase));
  };
  const groupEligible=catalog.filter(row=>inGroup(row)&&eligible(row));
  const available=data.status?.helperConnected&&!data.busy;
  async function move(ids,groupId){const result=await data.change("/api/cockpit/pool/groups",{action:"move",groupId,accountIds:ids});if(result){setSelected([]);setNotice("已移动 "+ids.length+" 个账号到"+(groupId==="ungrouped"?"未分组":groups.find(row=>row.id===groupId)?.name||"目标分组"));}}
  async function check(scope){const result=await data.change("/api/cockpit/pool/quality-monitor/check-all",scope);if(result)setNotice("已按所选范围安排检测；正在检测的账号会自动去重。");}
  const quota=(row,minutes)=>{
    const value=row.quota?.windows?.find(w=>w.windowMinutes===minutes);
    const state=row.quota?.status, stale=state==="stale";
    return <>{value?.remainingPercent!=null?<><strong>剩余 {value.remainingPercent}%</strong><small className="wb-cell-sub">{stale?"缓存已过期 · ":"缓存 · "}{value.resetAt?"重置 "+date(value.resetAt):"重置时间未知"}</small></>:<span className="wb-muted">{state==="failed"?"读取失败":state==="stale"?"缓存已过期":"暂无缓存"}</span>}</>;
  };
  return <Card className="wb-panel ws-platform"><CardHeader><div><CardTitle>平台账号</CardTitle><CardDescription>分组筛选、批量整理与账号检测；套餐和额度来自 Cockpit 缓存。</CardDescription></div><div className="wb-inline wb-wrap"><AccountGroupManager data={data}/><Button variant="outline" disabled={data.busy} onClick={data.reload}><RefreshCw />刷新账号</Button>{quality&&<Button disabled={!available||!groupEligible.length} onClick={()=>check(groupFilter==="all"?{}:{groupId:groupFilter})}>{groupFilter==="all"?"全部检测":"检测当前分组"}</Button>}</div></CardHeader>
    <div className="wb-table-tools"><div className="wb-inline wb-wrap"><div className="wb-search"><Search /><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="搜索平台账号…" aria-label="搜索平台账号" /></div><select className="wb-group-select" aria-label="筛选账号分组" value={groupFilter} onChange={e=>setGroupFilter(e.target.value)}><option value="all">全部账号（{catalog.length}）</option><option value="ungrouped">未分组（{catalog.filter(row=>groupOf(row.accountId)==="ungrouped").length}）</option>{groups.map(group=><option value={group.id} key={group.id}>{group.name}（{catalog.filter(row=>groupOf(row.accountId)===group.id).length}）</option>)}</select></div><span className="wb-muted">{rows.length} 个账号 · 到期信息缺失时显示未知</span></div>
    {selected.length>0&&<div className="wb-group-bulk" role="region" aria-label="所选账号批量操作"><strong>已选 {selected.length} 个</strong><select className="wb-group-select" aria-label="批量移动目标分组" value={targetGroup} onChange={e=>setTargetGroup(e.target.value)}><option value="ungrouped">未分组</option>{groups.map(group=><option value={group.id} key={group.id}>{group.name}</option>)}</select><Button variant="outline" size="sm" disabled={!available||!groupState?.available} onClick={()=>move(selected,targetGroup)}>移动到分组</Button>{quality&&<Button variant="outline" size="sm" disabled={!available||!catalog.some(row=>selected.includes(row.accountId)&&eligible(row))} onClick={()=>check({accountIds:selected})}>检测所选</Button>}<Button variant="ghost" size="sm" onClick={()=>setSelected([])}>取消选择</Button></div>}
    {notice&&<p className="wb-group-feedback" role="status">{notice}</p>}{groupState?.error&&<p className="wb-error" role="alert">{groupState.error}</p>}
    {data.details?.stale&&<p className="wb-error" role="status">{data.details.error}，下列资料可能尚未更新。</p>}
    <Table><TableHeader><TableRow><TableHead><input type="checkbox" aria-label="选择全部当前筛选账号" checked={rows.length>0&&rows.every(row=>selected.includes(row.accountId))} onChange={e=>setSelected(e.target.checked?rows.map(row=>row.accountId):[])}/></TableHead>{["账号","分组","号池调度","套餐 / 到期","5 小时额度","7 天额度","授权 / 检测","操作"].map(text=><TableHead key={text}>{text}</TableHead>)}</TableRow></TableHeader><TableBody>{rows.map(row=>{
      const probe=probeFor(row.accountId);
      const auth=data.status?.authMonitor?.records?.find(a=>a.accountId===row.accountId);
      return <TableRow key={row.accountId}><TableCell><input type="checkbox" aria-label={"选择账号 "+(row.email||row.accountId)} checked={selected.includes(row.accountId)} onChange={e=>setSelected(current=>e.target.checked?[...current,row.accountId]:current.filter(id=>id!==row.accountId))}/></TableCell><TableCell><strong>{row.email||row.accountId}</strong><small className="wb-cell-sub">{row.accountId.slice(-10)}</small></TableCell><TableCell><select className="wb-group-select wb-group-row-select" aria-label={"账号 "+(row.email||row.accountId)+" 分组"} value={groupOf(row.accountId)} disabled={!available||!groupState?.available} onChange={e=>move([row.accountId],e.target.value)}><option value="ungrouped">未分组</option>{groups.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</select></TableCell><TableCell><Tone tone={row.member&&!row.paused?"success":"neutral"}>{row.paused?"手动暂停":row.member?"池内":"池外"}</Tone></TableCell><TableCell>{row.plan||"未知套餐"}<small className="wb-cell-sub">到期：{row.expiresAt?date(row.expiresAt):"未知"}</small></TableCell><TableCell>{quota(row,300)}</TableCell><TableCell>{quota(row,10080)}</TableCell><TableCell><Tone tone={auth&&!["recovered","healthy"].includes(auth.stage)?"warning":"neutral"}>{auth?.stageLabel||"暂无授权异常记录"}</Tone><div className="wb-space-top"><QualityStatus rows={probe?[probe]:[]} status={status} showNote showTime stale={data.details?.stale||data.status?.helperConnected===false} /></div></TableCell><TableCell><div className="wb-stack-small">{quality&&<Button size="sm" variant="outline" disabled={!available||!eligible(row)||probe?.checking||probe?.queued} onClick={()=>data.change("/api/cockpit/pool/quality-monitor/check",{accountId:row.accountId})}>{probe?.checking?"检测中":probe?.queued?"排队中":"检测"}</Button>}{row.jobId&&<Button size="sm" variant="ghost" onClick={()=>onOpenJob({id:row.jobId,email:row.email})}>登录详情</Button>}</div></TableCell></TableRow>;
    })}</TableBody></Table>{!rows.length&&<Empty>{data.details?groupFilter!=="all"?"当前分组没有匹配的账号":"没有匹配的平台账号":"正在读取账号…"}</Empty>}
  </Card>;
}

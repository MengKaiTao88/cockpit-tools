import React,{useEffect,useState} from "react";
import {Save,RefreshCw} from "lucide-react";
import {Button} from "./components/ui/button";
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from "./components/ui/card";
import {Table,TableHeader,TableHead,TableRow,TableBody,TableCell} from "./components/ui/table";
import ModuleFrame from "./ModuleFrame";
import PlatformAccounts from "./PlatformAccounts";
import {NumberField,ToggleField} from "./SettingsFields";
import {AuthRecovery,PoolConnection,Tone,date,Empty} from "./Workbench";
const defaults={intervalSeconds:30,cooldownSeconds:300,maxAttempts:3,requestTimeoutSeconds:20,loginTimeoutSeconds:180};
const actions={started:"启动重登",cooldown:"失败后冷却",exhausted:"重登次数耗尽",recovered:"确认恢复入池",manual_restart:"手动重新发起"};
export default function PatrolModule({data,onOpenJob}) {
  const status=data.status?.authMonitor;
  const [tab,setTab]=useState("accounts"),[draft,setDraft]=useState(defaults),[enabled,setEnabled]=useState(false),[dirty,setDirty]=useState(false),[notice,setNotice]=useState("");
  const saved=JSON.stringify(status?.settings);
  useEffect(()=>{if(status&&!dirty){setDraft({...defaults,...status.settings});setEnabled(status.enabled===true);}},[saved,status?.enabled,dirty]);
  function set(key,value) {setDraft(v=>({...v,[key]:value}));setDirty(true);setNotice("");}
  async function save(event) {event.preventDefault();if(await data.change("/api/cockpit/pool/auth-monitor",{enabled,settings:draft})){setDirty(false);setNotice("巡检设置已保存");}}
  return <ModuleFrame items={[["accounts","平台账号"],["settings","巡检设置"],["recovery","恢复进度"],["history","巡检记录"]]} value={tab} onChange={setTab} footer="只自动修复已唯一关联的失效账号。新增账号请从账号登录发起。">
    <div className="wb-module-summary"><Tone tone={status?.enabled?"success":"neutral"}>{status?.enabled?"自动巡检已开启":"自动巡检已关闭"}</Tone><span>每 {status?.intervalSeconds||30} 秒检查</span><span>上次：{date(status?.lastCheckAt)}</span><span>下次：{status?.enabled?date(status.nextCheckAt):"已关闭"}</span><span>{status?.pendingCount||0} 个待恢复</span></div>
    {tab==="accounts"&&<PlatformAccounts data={data} onOpenJob={onOpenJob} />}
    {tab==="settings"&&<form onSubmit={save} className="wb-stack"><Card className="wb-panel"><CardHeader><div><CardTitle>巡检设置</CardTitle><CardDescription>完整重登失败后按冷却时间重试；短信取号仍按 ¥0.50 上限不限次数尝试。</CardDescription></div></CardHeader><CardContent className="wb-stack"><ToggleField label="掉授权自动重登" checked={enabled} onChange={v=>{setEnabled(v);setDirty(true);}} note="仅处理 Cockpit 号池中已关联的授权失效账号" /><div className="wb-form-grid">
      <NumberField label="巡检间隔（秒）" min={5} max={3600} value={draft.intervalSeconds} onChange={v=>set("intervalSeconds",v)} />
      <NumberField label="失败后冷却（秒）" min={0} max={86400} value={draft.cooldownSeconds} onChange={v=>set("cooldownSeconds",v)} />
      <NumberField label="每次掉线最多重登次数" min={0} max={1000} value={draft.maxAttempts} onChange={v=>set("maxAttempts",v)} note="填 0 表示不限次数；耗尽后可手动重新发起" />
      <NumberField label="接口请求超时（秒）" min={1} max={300} value={draft.requestTimeoutSeconds} onChange={v=>set("requestTimeoutSeconds",v)} />
      <NumberField label="普通登录处理时限（秒）" min={0} max={86400} value={draft.loginTimeoutSeconds} onChange={v=>set("loginTimeoutSeconds",v)} note="填 0 关闭时限。整个接码流程、退款及手动验证等待不计时。" />
    </div></CardContent></Card><div className="wb-save-bar"><Button type="submit" disabled={data.busy||!data.status?.helperConnected||!dirty||enabled&&!data.status?.enabled}><Save />保存设置</Button><span role="status">{dirty?"有未保存的修改":notice||"修改后保存生效"}</span></div><PoolConnection data={data} /></form>}
    {tab==="recovery"&&<AuthRecovery data={data} onOpenJob={onOpenJob} showControl={false} />}
    {tab==="history"&&<Card className="wb-panel"><CardHeader><div><CardTitle>巡检记录</CardTitle><CardDescription>保留最近 200 条重登、冷却与恢复动作。</CardDescription></div><Button variant="outline" onClick={data.reload}><RefreshCw />刷新记录</Button></CardHeader><Table><TableHeader><TableRow>{["时间","账号","动作","重登次数 / 下次重试"].map(s=><TableHead key={s}>{s}</TableHead>)}</TableRow></TableHeader><TableBody>{status?.history?.map(row=><TableRow key={row.id}><TableCell>{date(row.at)}</TableCell><TableCell>{status.records?.find(r=>r.accountId===row.accountId)?.email||row.accountId}{row.jobId&&<Button variant="ghost" size="sm" onClick={()=>onOpenJob({id:row.jobId})}>查看任务</Button>}</TableCell><TableCell>{actions[row.action]||row.action}</TableCell><TableCell>{row.attempts} / {status.settings?.maxAttempts||"不限"}{row.nextRetryAt&&<small className="wb-cell-sub">{date(row.nextRetryAt)}</small>}</TableCell></TableRow>)}</TableBody></Table>{!status?.history?.length&&<Empty>暂无巡检记录</Empty>}</Card>}
    {status?.lastError&&<p className="wb-error">{status.lastError}</p>}
  </ModuleFrame>;
}

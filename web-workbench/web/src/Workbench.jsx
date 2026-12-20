import React, { useState } from "react";
import { MessageSquare, Settings2, ChevronRight, RefreshCw, ShieldCheck, Clock3, Link2, Mail, Globe2, Search, Check } from "lucide-react";
import { Button } from "./components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "./components/ui/card";
import { Badge } from "./components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./components/ui/tabs";
import { Switch } from "./components/ui/switch";
import { Input } from "./components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./components/ui/table";
import { taskCategory } from "../../src/console-workspace.mjs";
import QualityStatus from "./QualityStatus";
import SmsPolicySettings from "./SmsPolicySettings";

export function Tone({ children, tone = "neutral" }) { return <Badge variant="secondary" className={"tone tone-" + tone}>{children}</Badge>; }
export const date = value => {
  if (!value) return "暂无记录";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "未知时间" : parsed.toLocaleString("zh-CN", { hour12: false });
};
export function jobLabel(job) {
  return ({ queued: "排队中", completed: "已完成", failed: "失败", canceled: "已停止", reauth_required: "需重新授权",
    resume_available: "可继续", password: "等待密码", email_otp: "邮箱验证", mfa_otp: "2FA 验证",
    totp_setup_otp: "绑定 2FA", phone: "手机号验证", phone_otp: "等待短信" })[job.status] || "进行中";
}
export function jobTone(job) { return taskCategory(job) === "attention" ? "warning" : job.status === "completed" ? "success" : ["failed", "reauth_required"].includes(job.status) ? "danger" : "info"; }
export function Stat({ label, value, note, icon: Icon }) {
  return <Card className="wb-stat"><CardContent><div className="wb-stat-label">{label}{Icon && <Icon size={16} />}</div><strong>{value ?? "—"}</strong><small>{note}</small></CardContent></Card>;
}
export function Empty({ children = "暂无记录" }) { return <div className="wb-empty">{children}</div>; }
function SwitchRow({ title, description, checked, disabled, onChange }) {
  return <div className="wb-setting-row"><div><strong>{title}</strong><p>{description}</p></div><Switch aria-label={title} checked={checked === true} disabled={disabled} onCheckedChange={onChange} /></div>;
}
export function PoolConnection({ data }) {
  const status = data.status, available = status?.helperConnected && !data.busy;
  return <Card className="wb-panel"><CardHeader><div className="wb-inline"><Link2 size={18} /><div><CardTitle>Cockpit Codex 池</CardTitle><CardDescription>{status?.connected ? "已连接 · " + status.memberCount + " 个成员 · " + (status.pausedCount || 0) + " 个已暂停" : "等待 Cockpit 连接"}</CardDescription></div></div>
    <Button variant="outline" size="sm" disabled={!available} onClick={() => data.change("/api/cockpit/pool/sync", {})}><RefreshCw />立即同步</Button></CardHeader><CardContent><SwitchRow title="登录后自动入池" description="新授权保存完成并确认后，自动同步到号池。" checked={status?.enabled} disabled={!available} onChange={enabled => data.change("/api/cockpit/pool", { enabled })} />
    {status?.lastError && <p className="wb-error" role="status">{status.lastError}</p>}</CardContent></Card>;
}
export function PoolMembers({ data, onOpenJob }) {
  const [search, setSearch] = useState("");
  const details = data.details, records = details?.authMonitor?.records || [], quality = data.status?.qualityMonitor?.records || [];
  const members = (details?.members || []).filter(row => (row.email || row.sourceAccountId || "").toLowerCase().includes(search.toLowerCase()));
  return <Card className="wb-panel"><CardHeader><div><CardTitle>Cockpit 成员</CardTitle><CardDescription>每个成员按账号 ID 单独显示，授权与调度分别确认。</CardDescription></div><div className="wb-search"><Search /><Input value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索成员…" aria-label="搜索 Cockpit 成员" /></div></CardHeader>
    {details?.stale && <p className="wb-error" role="status">{details.error}，已保留的成员信息可能尚未更新。</p>}
    <Table><TableHeader><TableRow><TableHead>账号</TableHead><TableHead>调度</TableHead><TableHead>授权恢复</TableHead><TableHead>模型表现</TableHead><TableHead>操作</TableHead></TableRow></TableHeader><TableBody>{members.map(row => {
      const id = row.sourceAccountId || row.accountId, record = records.find(item => item.accountId === id), probe = quality.find(item => item.accountId === id);
      const recoveryTone = record?.stage === "recovered" ? "success" : record ? ["blocked", "unmanaged", "import_error"].includes(record.stage) ? "warning" : "info" : "neutral";
      return <TableRow key={row.accountId || id}><TableCell><strong>{row.email || id}</strong><small className="wb-cell-sub">{row.mode === "official" ? "ChatGPT" : row.mode === "codex" ? "Codex" : "其他渠道"} · {String(id).slice(-8)}</small></TableCell>
        <TableCell><Tone tone={row.paused ? "warning" : "success"}>{row.paused ? "已暂停" : "未暂停"}</Tone></TableCell>
        <TableCell><Tone tone={recoveryTone}>{record?.stageLabel || "暂无异常记录"}</Tone></TableCell>
        <TableCell><QualityStatus rows={probe ? [probe] : []} status={data.status?.qualityMonitor}
          stale={Boolean(details?.stale || data.status?.helperConnected === false)}
          onClick={row.jobId ? () => onOpenJob({ id: row.jobId, email: row.email }, "quality") : undefined} showNote showTime /></TableCell>
        <TableCell>{row.jobId ? <Button size="sm" variant="ghost" onClick={() => onOpenJob({ id: row.jobId, email: row.email })}>详情<ChevronRight /></Button> : <span className="wb-muted">无本机任务</span>}</TableCell></TableRow>;
    })}</TableBody></Table>{!members.length && <Empty>{details?.members ? "没有匹配的号池成员" : "正在读取号池成员…"}</Empty>}</Card>;
}
export function AuthRecovery({ data, onOpenJob, showControl = true }) {
  const details = data.details, status = data.status, monitor = status?.authMonitor || details?.authMonitor;
  return <div className="wb-stack">{showControl && <Card className="wb-panel"><CardContent><SwitchRow title="掉授权自动重登" description="检测到授权异常后重新登录，确认新授权保存后恢复入池。" checked={status?.authMonitor?.enabled} disabled={data.busy || !status?.helperConnected || !status?.enabled}
    onChange={enabled => data.change("/api/cockpit/pool/auth-monitor", { enabled })} /><div className="wb-monitor-meta"><span><Clock3 size={13} />每 {monitor?.intervalSeconds || 30} 秒检查</span><span>上次：{date(monitor?.lastCheckAt)}</span><span>下次：{monitor?.enabled ? date(monitor?.nextCheckAt) : "已暂停"}</span></div></CardContent></Card>}
    {details?.stale && <p className="wb-error" role="status">{details.error}，恢复记录可能尚未更新。</p>}
    {(monitor?.records || []).map(row => <Card key={row.accountId} className="wb-recovery-card"><CardContent><div className="wb-record-head"><div><strong>{row.email || row.accountId}</strong><small>{row.reasonLabel}</small></div><Tone tone={row.stage === "recovered" ? "success" : ["blocked", "unmanaged", "import_error"].includes(row.stage) ? "warning" : "info"}>{row.stageLabel}</Tone></div>
      <p className="wb-record-message">{row.message}</p><div className="wb-recovery-steps">{["检测授权异常", "重新登录", "导入确认", "恢复入池"].map((step, index) => {
        const done = index === 0 || index === 1 && row.jobStatus === "completed" || index === 2 && row.importStatus === "imported" || index === 3 && row.stage === "recovered";
        return <span key={step} className={done ? "done" : ""}><i>{done ? <Check size={11} /> : index + 1}</i>{step}</span>;
      })}</div><p className="wb-muted wb-record-note">本次掉线重登 {row.attempts || 0} / {monitor?.settings?.maxAttempts || "不限"} 次{row.nextRetryAt ? " · 下次重试：" + date(row.nextRetryAt) : ""} · {row.jobStatusLabel}{row.attempt ? " · 第 " + row.attempt + " 次登录" : ""}</p>
      {row.importMessage && <p className={row.importStatus === "error" ? "wb-error" : "wb-muted"}>{row.importMessage}</p>}
      {row.action && <p className="wb-record-note">{row.action}</p>}
      <div className="wb-record-footer"><small>发现异常：{date(row.observedAt)}{row.recoveredAt ? " · 已恢复：" + date(row.recoveredAt) : ""}</small><div className="wb-inline">
        {row.jobId && <Button variant="outline" size="sm" onClick={() => onOpenJob({ id: row.jobId, email: row.email })}>查看登录任务</Button>}
        {row.canRetry && <Button variant="outline" size="sm" disabled={data.busy || !status?.authMonitor?.enabled} onClick={()=>data.change("/api/cockpit/pool/auth-monitor/retry",{accountId:row.accountId})}>重新发起重登</Button>}
        {row.canRetryImport && <Button variant="outline" size="sm" disabled={data.busy || !status?.helperConnected || !status?.enabled} onClick={() => data.change("/api/cockpit/import", { ids: [row.jobId] })}>重试导入 Cockpit</Button>}</div></div>
    </CardContent></Card>)}
    {monitor && !monitor.records?.length && <Card><Empty>暂无掉授权记录</Empty></Card>}
    {monitor?.lastError && <p className="wb-error" role="status">{monitor.lastError}</p>}
  </div>;
}
export function SmsManagement({ data, onOpenJob, onConfigure }) {
  const [tab, setTab] = useState("orders"), snapshot = data.snapshot;
  const jobs = (snapshot?.jobs || []).filter(job => job.smsProviderId || job.smsAutomationAttempts > 0 || ["phone", "phone_otp"].includes(job.status) || job.smsPendingCancellations > 0);
  const active = jobs.filter(job => job.smsAutomationActive || job.smsPendingCancellations > 0 || ["phone", "phone_otp"].includes(job.status));
  const channels = snapshot?.channels || [], policy = snapshot?.policy;
  const region = iso => { try { return new Intl.DisplayNames(["zh-CN"], { type: "region" }).of(iso); } catch { return iso; } };
  return <Tabs value={tab} onValueChange={setTab}><TabsList className="wb-page-tabs"><TabsTrigger value="orders">接码进度</TabsTrigger><TabsTrigger value="memory">成功渠道{channels.length ? " " + channels.length : ""}</TabsTrigger><TabsTrigger value="strategy">取号策略</TabsTrigger></TabsList>
    <TabsContent value="orders"><div className="wb-stats wb-three"><Stat label="接码任务" value={snapshot ? active.length : null} note="含后台取消中的任务" icon={MessageSquare} /><Stat label="后台取消" value={snapshot ? jobs.reduce((n, job) => n + (job.smsPendingCancellations || 0), 0) : null} note="取消进度与到账分别确认" icon={RefreshCw} /><Stat label="单号最高价格" value={policy ? "¥" + policy.maxPriceCny.toFixed(2) : null} note="人民币价格上限" icon={ShieldCheck} /></div>
      <Card className="wb-panel"><CardHeader><div><CardTitle>接码与后台订单处理</CardTitle><CardDescription>取号请求与实际获得号码分别统计。</CardDescription></div><Button variant="outline" size="sm" onClick={onConfigure}>平台配置</Button></CardHeader><Table><TableHeader><TableRow><TableHead>账号 / 线路</TableHead><TableHead>取号请求</TableHead><TableHead>当前状态</TableHead><TableHead>后台取消</TableHead><TableHead /></TableRow></TableHeader><TableBody>{jobs.map(job => <TableRow key={job.id}>
        <TableCell><strong>{job.email}</strong><small className="wb-cell-sub">{job.smsServiceLabel || job.smsProviderName || "等待分配线路"}</small></TableCell>
        <TableCell>第 {job.smsAutomationAttempts || 0} 次<small className="wb-cell-sub">已取到 {job.smsAutomationAcquired || 0} 个号码</small></TableCell>
        <TableCell><Tone tone={job.smsStatus === "error" ? "warning" : job.smsStatus === "completed" ? "success" : "info"}>{({ requesting: "取号中", polling: "等待短信", completed: "已接到码", error: "异常", waiting_balance: "等待退款后继续", waiting_route: "重新查询报价", waiting_provider: "等待平台解除限制", waiting_connection: "平台接口异常重试", waiting_quotes: "报价接口异常重试", waiting_orders: "等待订单名额" })[job.smsStatus] || (job.smsAutomationActive ? "自动接码中" : "已结束")}</Tone></TableCell>
        <TableCell>{job.smsPendingCancellations || 0} 个待处理{job.smsFailedCancellations > 0 && <small className="wb-error">{job.smsFailedCancellations} 个取消未确认</small>}</TableCell>
        <TableCell><Button variant="ghost" size="sm" onClick={() => onOpenJob(job)}>详情<ChevronRight /></Button></TableCell></TableRow>)}</TableBody></Table>{!jobs.length && <Empty>{snapshot ? "暂无接码任务" : "正在读取接码进度…"}</Empty>}</Card>
      <p className="wb-muted wb-record-note">订单取消成功不代表退款已经到账；到账金额以供应商余额和流水为准。</p>
    </TabsContent>
    <TabsContent value="memory"><Card className="wb-panel"><CardHeader><div><CardTitle>历史成功渠道</CardTitle><CardDescription>实际收到验证码后记入，优先尝试；连续失败 {policy?.memoryFailureLimit || 10} 次移出。</CardDescription></div></CardHeader><Table><TableHeader><TableRow><TableHead>平台 / 国家</TableHead><TableHead>原始价格档</TableHead><TableHead>成功次数</TableHead><TableHead>连续失败</TableHead><TableHead>最近成功</TableHead></TableRow></TableHeader><TableBody>{channels.map(row => <TableRow key={[row.provider, row.iso, row.price].join(":")}><TableCell><strong>{row.provider}</strong><small className="wb-cell-sub">{region(row.iso)}</small></TableCell><TableCell>US$ {row.price}<small className="wb-cell-sub">预算按人民币换算</small></TableCell><TableCell>{row.successes}</TableCell><TableCell>{row.consecutiveFailures} / {policy?.memoryFailureLimit || 10}</TableCell><TableCell>{date(row.lastSuccessAt)}</TableCell></TableRow>)}</TableBody></Table>{!channels.length && <Empty>{snapshot ? "暂无成功渠道；收到验证码后会自动记录。" : "正在读取成功渠道…"}</Empty>}</Card></TabsContent>
    <TabsContent value="strategy"><SmsPolicySettings data={data} onConfigure={onConfigure}/></TabsContent>
  </Tabs>;
}
export function SettingsPage({ activeSms, token, definitions, mailSummary, proxy, onProxyChange, onSms, onMail, onSecurity, pool, defaultNetworkLabel }) {
  const [tab, setTab] = useState("sms");
  return <Tabs value={tab} onValueChange={setTab}><TabsList className="wb-page-tabs"><TabsTrigger value="sms">短信平台</TabsTrigger><TabsTrigger value="mail">邮件 API</TabsTrigger><TabsTrigger value="proxy">登录代理</TabsTrigger><TabsTrigger value="cockpit">Cockpit 连接</TabsTrigger><TabsTrigger value="security">账号安全</TabsTrigger></TabsList>
    <TabsContent value="sms"><Card className="wb-panel"><CardHeader><div><CardTitle>短信接码平台</CardTitle><CardDescription>管理接码平台 API 与自动比价配置。</CardDescription></div><Button disabled={!definitions.length} onClick={onSms}><Settings2 />配置</Button></CardHeader><CardContent><div className="wb-setting-row"><div><strong>{activeSms.name || "未选择接码平台"}</strong><p>{activeSms.summary || "请选择平台并填写 API 密钥。"}</p></div><Tone tone={activeSms.ready ? "success" : "warning"}>{activeSms.ready ? "已配置" : "未完成配置"}</Tone></div><p className="wb-muted">配置保存在当前浏览器；自动接码沿用已保存的平台设置。</p></CardContent></Card></TabsContent>
    <TabsContent value="mail"><Card className="wb-panel"><CardHeader><div><CardTitle>邮件验证码 API</CardTitle><CardDescription>公共请求配置与账号专属参数分别管理。</CardDescription></div><Button disabled={!token} onClick={onMail}><Settings2 />配置</Button></CardHeader><CardContent><div className="wb-setting-row"><div><strong>当前邮件请求</strong><p>{mailSummary}</p></div><Mail size={19} /></div></CardContent></Card></TabsContent>
    <TabsContent value="proxy"><Card className="wb-panel"><CardHeader><div><CardTitle>登录代理</CardTitle><CardDescription>后续登录和重新授权任务使用此配置。</CardDescription></div><Globe2 size={19} /></CardHeader><CardContent><label className="wb-field">代理地址<Input value={proxy} type="password" onChange={e => onProxyChange(e.target.value)} placeholder="socks5h://用户名:密码@主机:端口" spellCheck={false} aria-label="代理 IP 地址" autoComplete="off" /></label><p className="wb-muted">支持 HTTP、HTTPS、SOCKS5 与 SOCKS5H，修改后自动保存在当前浏览器。</p><Tone tone={proxy.trim() ? "success" : "neutral"}>{proxy.trim() ? "已配置，按账号检测出口" : defaultNetworkLabel || "未配置，使用本地 IP"}</Tone></CardContent></Card></TabsContent>
    <TabsContent value="cockpit"><Card className="wb-panel"><CardHeader><div><CardTitle>Cockpit 连接</CardTitle><CardDescription>本机自动登录助手与号池同步服务。</CardDescription></div><Link2 size={19} /></CardHeader><CardContent><div className="wb-setting-row"><div><strong>本机助手</strong><p>登录任务完成后，由助手确认新授权并同步到号池。</p></div><Tone tone={pool?.connected ? "success" : "warning"}>{pool?.connected ? "已连接" : "等待连接"}</Tone></div><p className="wb-muted">自动入池在账号登录和掉线巡检中管理；检测策略在智商检测中管理。</p></CardContent></Card></TabsContent>
    <TabsContent value="security"><Card className="wb-panel"><CardHeader><div><CardTitle>账号与登录设备</CardTitle><CardDescription>查看首次登录安全策略、当前 2FA 状态和会话信息。</CardDescription></div><Button variant="outline" onClick={onSecurity} disabled={!token}><ShieldCheck />账号与设备</Button></CardHeader><CardContent><p className="wb-muted">最新密码和 2FA 信息通过账号导出操作获取。</p></CardContent></Card></TabsContent>
  </Tabs>;
}

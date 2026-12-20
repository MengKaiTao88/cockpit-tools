import React, { useEffect, useState } from "react";
import { CheckCircle2, Clock3, FileClock, KeyRound, RefreshCw, X } from "lucide-react";
import { Card } from "./components/ui/card";
import { Button } from "./components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "./components/ui/sheet";
import { date, jobLabel, jobTone, Tone } from "./Workbench";
import { AccountAvatar } from "./Dashboard";
import { displayTime, latestTime, timestamp } from "./workspace-model.mjs";
import QualityStatus from "./QualityStatus";

export function AccountGroupFilter({ data, links, emails, onFilter }) {
  const groups = data.status?.accountGroups || data.details?.accountGroups;
  if (!groups?.groups?.length || !data.snapshot?.jobs || !data.details) return null;
  // Apply the selected group as an explicit email filter to the existing paginated query.
  const byGroup = new Map();
  for (const job of data.snapshot.jobs) {
    const id = links.get(job.id)?.groupId;
    if (!id || !job.email) continue;
    if (!byGroup.has(id)) byGroup.set(id, new Set());
    byGroup.get(id).add(job.email.toLowerCase());
  }
  const selected = emails.length && [...byGroup].find(([, set]) =>
    set.size === emails.length && emails.every(email => set.has(email.toLowerCase())))?.[0];
  return <select className="ws-group-filter" aria-label="按分组筛选本机账号" title="按当前关联的分组筛选本机账号"
    disabled={data.details.stale || data.snapshot.stale || groups.available === false}
    value={selected || (emails.length ? "custom" : "")}
    onChange={e => onFilter([...(byGroup.get(e.target.value) || [])])}>
    <option value="">全部分组</option>
    {emails.length && !selected ? <option value="custom" disabled>指定邮箱</option> : null}
    {[...groups.groups, {id:"ungrouped",name:"未分组"}].map(group => {
      const count = byGroup.get(group.id)?.size || 0;
      return <option value={group.id} key={group.id} disabled={!count || count > 500}>{group.name}（{count}）</option>;
    })}
  </select>;
}

function Quota({ quota, stale, reload }) {
  const expired = stale || quota?.status === "stale";
  const failed = quota?.status === "failed";
  return <section className="ws-preview-section">
    <h3>额度余量<button className="ws-refresh" onClick={reload} title="重新读取 Cockpit 额度缓存">
      <RefreshCw size={14}/>{failed ? "读取失败" : expired ? "缓存已过期" : quota?.updatedAt ?
        displayTime(quota.updatedAt, false, true) + " 缓存" : "读取缓存"}</button></h3>
    {[[300, "5 小时"], [10080, "7 天"]].map(([minutes, label]) => {
      const window = quota?.windows?.find(row => row.windowMinutes === minutes);
      const value = window?.remainingPercent;
      const known = !failed && Number.isFinite(value) && value >= 0 && value <= 100;
      return <div key={minutes} className="ws-quota" title={window?.resetAt ? "重置时间 " + date(window.resetAt) : undefined}>
        <div>{label}<strong>{known ? value + "%" : "暂无数据"}</strong></div>
        <div className="ws-track">{known && <span className={expired ? "is-stale" : value <= 20 ? "is-low" : ""} style={{width:value + "%"}}/>}</div>
      </div>;
    })}
  </section>;
}

function AccountSummary({ job, link, data, onOpenJob, onClose }) {
  const { account, members = [], probes = [], groupName, recoveries = [] } = link || {};
  const ambiguous = link?.ids.size > 1;
  const stale = Boolean(data.details?.stale || data.status?.helperConnected === false);
  const memberLabel = stale ? "待确认" : members.length ? members.some(row => row.paused) ? "存在已暂停成员" : "池内未暂停"
    : data.details?.members ? "暂无成员确认记录" : "等待号池确认";
  const events = [
    [job.status === "completed" ? CheckCircle2 : KeyRound, jobLabel(job), latestTime(job)],
    [Clock3, "创建登录任务", job.createdAt],
    ...recoveries.map(item => [RefreshCw, item.stageLabel || "更新授权状态", item.recoveredAt || item.observedAt]),
  ].filter(([, , at]) => timestamp(at)).sort((a, b) => timestamp(b[2]) - timestamp(a[2])).slice(0,3);
  return <Card className="ws-card ws-preview" aria-label="账号详情">
    <div className="ws-panel-title"><h2>账号详情</h2>
      <button className="ws-icon" onClick={onClose} aria-label="关闭账号预览"><X size={18}/></button>
    </div>
    <div className="ws-person-summary">
      <AccountAvatar email={job.email}/><strong>{job.email}</strong>
      <div><Tone tone={jobTone(job)}>{jobLabel(job)}</Tone>{groupName && <span>{groupName}</span>}{account?.plan && <span>{account.plan}</span>}</div>
      <small>{ambiguous ? "关联多个账号，请查看完整详情" : memberLabel}</small>
    </div>
    {!ambiguous && <Quota quota={account?.quota} stale={stale} reload={data.reload}/>}
    <section className="ws-preview-section">
      <h3>最近动态</h3>
      <QualityStatus rows={probes} status={data.status?.qualityMonitor} stale={stale}
        showNote showTime onClick={() => onOpenJob(job, "quality")}/>
      {events.map(([Icon, label, at], i) => <div className="ws-event" key={i}>
        <i className="ws-icon-tile ws-blue"><Icon size={15}/></i>{label}<time title={date(at)}>{displayTime(at, false, true)}</time>
      </div>)}
    </section>
    <div className="ws-preview-actions">
      <Button variant="outline" onClick={() => onOpenJob(job, "logs")}><FileClock/>查看全部记录</Button>
      <Button variant="ghost" onClick={() => onOpenJob(job)}>完整详情</Button>
    </div>
  </Card>;
}

export function AccountPreview({ job, explicit, data, links, onClose, onOpenJob }) {
  const [small, setSmall] = useState(() => window.matchMedia("(max-width: 1099px)").matches);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 1099px)");
    const update = () => setSmall(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  if (!job) return null;
  const content = <AccountSummary job={job} link={links.get(job.id)} data={data} onClose={onClose}
    onOpenJob={(...args) => { if (small) onClose(); onOpenJob(...args); }}/>;
  if (!small) return <aside className="ws-preview-rail">{content}</aside>;
  if (!explicit) return null;
  return <Sheet open onOpenChange={open => { if (!open) onClose(); }}>
    <SheetContent className="ws-mobile-preview" showCloseButton={false}>
      <SheetTitle className="sr-only">账号预览</SheetTitle>
      <SheetDescription className="sr-only">查看状态、额度和最近动态</SheetDescription>{content}
    </SheetContent>
  </Sheet>;
}

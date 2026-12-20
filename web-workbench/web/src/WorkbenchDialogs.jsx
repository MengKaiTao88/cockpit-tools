import React, { useState } from "react";
import { Download } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./components/ui/dialog";
import { Button } from "./components/ui/button";
import { Tone, date, Empty } from "./Workbench";
import QualityStatus from "./QualityStatus";
import {QualityCounts,ReasoningUsage} from "./QualityUsage";

export function AccountExportDialog({ open, onOpenChange, selected, filtered, features, busy, onExport, error }) {
  const [scope, setScope] = useState(null), [format, setFormat] = useState("current");
  const resolvedScope = scope || (selected.length ? "selected" : "filtered");
  const ids = resolvedScope === "selected" ? selected : filtered;
  const options = [
    ...(features.currentAccountExport ? [["current", "最新账号信息 · TXT", "邮箱 ---- 密码 ---- 最新生效的 2FA 密钥"]] : []),
    ...(features.sourceExport ? [["source", "原始账号信息 · TXT", "导入时保存的账号原始信息"]] : []),
    ["auth", "Cockpit 授权文件 · JSON", "供 Cockpit 导入的账号授权文件"],
  ];
  const resolvedFormat = options.some(row => row[0] === format) ? format : options[0][0];
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="wb-export-dialog"><DialogHeader><DialogTitle>导出账号</DialogTitle><DialogDescription>选择账号范围与文件格式。</DialogDescription></DialogHeader><form onSubmit={event => { event.preventDefault(); void onExport(ids, resolvedFormat); }}>
    <label className="wb-field">导出范围<select value={resolvedScope} onChange={e => setScope(e.target.value)}>
      <option value="selected" disabled={!selected.length}>已选择 {selected.length} 个账号</option><option value="filtered">当前筛选结果（{filtered.length} 个）</option>
    </select></label>
    <label className="wb-field">文件格式<select value={resolvedFormat} onChange={e => setFormat(e.target.value)}>{options.map(row => <option value={row[0]} key={row[0]}>{row[1]}</option>)}</select></label>
    <div className="wb-export-note">{options.find(row => row[0] === resolvedFormat)?.[2]}{resolvedFormat === "current" && <p>仅导出当前已生效的密码和 2FA 信息；更换未完成的账号会提示原因。</p>}</div>
    {error && <p className="wb-error" role="alert">{error}</p>}
    <div className="wb-modal-actions"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>取消</Button><Button type="submit" disabled={busy || !ids.length}><Download />{busy ? "正在导出…" : "下载文件"}</Button></div>
  </form></DialogContent></Dialog>;
}
export function JobAssociation({ job, data, detectionOnly = false }) {
  const details = data.details, status = data.status;
  const members = (details?.members || []).filter(row => row.jobId === job.id);
  const records = (status?.authMonitor?.records || details?.authMonitor?.records || []).filter(row => row.jobId === job.id);
  const ids = new Set([...members.map(row => row.sourceAccountId || row.accountId), ...records.map(row => row.accountId)]);
  const probes = (status?.qualityMonitor?.records || []).filter(row => ids.has(row.accountId));
  if (detectionOnly) return <div className="wb-stack">{probes.map(row => <section className="wb-probe-detail" key={row.accountId}><div className="wb-record-head"><strong>{row.label}</strong><QualityStatus rows={[row]} status={status?.qualityMonitor} stale={Boolean(details?.stale || status?.helperConnected === false)} /></div>
    <p>{row.message}</p><p className="wb-muted">连续失败 {row.failStreak} 次 · 连续通过 {row.passStreak} 次</p>
    <p className="wb-muted">上次：{date(row.lastCheckedAt)}<br />下次：{row.checking?"检测中":status?.qualityMonitor?.enabled?row.scheduled===false?"不在定时分组":date(row.nextDueAt):"定时已关闭"}</p>
    <div className="wb-probe-history">{[...(row.history || [])].reverse().map(item => <div key={item.runId}><time>{date(item.at)}</time><span>{({ code: "代码推导", schedule: "任务调度", logic: "约束求解", round: "整轮检测" })[item.family] || item.family}</span><Tone tone={item.result === "passed" ? "success" : item.result === "failed" ? "danger" : "neutral"}>{item.result === "passed" ? "通过" : item.result === "failed" ? "答错" : "未判分"}</Tone><small>{item.model} / {item.effort}{item.reason ? " · " + item.reason : ""}<br /><QualityCounts row={item} inline /> · 推理 Token <ReasoningUsage row={item} /></small></div>)}</div>
  </section>)}{!probes.length && <Empty>暂无已确认关联到该账号的检测结果</Empty>}</div>;
  return <div className="wb-job-association"><div><span>本机登录</span><Tone tone={job.status === "completed" ? "success" : "info"}>{job.status === "completed" ? "登录授权完成" : "以任务进度为准"}</Tone></div>
    <div><span>号池成员</span><Tone tone={members.length && !data.details?.stale && !members.some(row => row.paused) ? "success" : "neutral"}>{data.details?.stale ? "等待重新确认" : members.length ? members.some(row => row.paused) ? "包含已暂停成员" : members.length + " 个未暂停成员" : details?.members ? "暂无成员确认记录" : "正在读取"}</Tone></div>
    {records.map(row => <section className="wb-linked-recovery" key={row.accountId}><div><span>授权恢复</span><Tone tone={row.stage === "recovered" ? "success" : "info"}>{row.stageLabel}</Tone></div><p>{row.message}</p>{row.importMessage && <p>{row.importMessage}</p>}</section>)}
    {details?.stale && <p className="wb-error">{details.error}</p>}
  </div>;
}

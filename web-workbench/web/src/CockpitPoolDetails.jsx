import React, { useEffect, useState } from "react";

const date = value => value ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "暂无记录";
export default function CockpitPoolDetails({ open, status, request, busy, change, onOpenJob, onClose }) {
  const [details, setDetails] = useState(null), [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    let stopped = false, timer;
    async function load() {
      try { const value = await request("/api/cockpit/pool/details"); if (!stopped) { setDetails(value); setError(""); } }
      catch (failure) { if (!stopped) setError(failure.message); }
      finally { if (!stopped) timer = window.setTimeout(load, 5000); }
    }
    void load();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [open, request]);
  if (!open) return null;
  const monitor = details?.authMonitor || status?.authMonitor;
  const records = monitor?.records || [];
  function taskButton(row) {
    if (!row.jobId) return null;
    return onOpenJob && row.email
      ? <button type="button" className="secondary-button" onClick={() => onOpenJob({ id: row.jobId, email: row.email })}>查看登录任务</button>
      : <a href={`http://127.0.0.1:4401/#job-${row.jobId}`} target="_blank" rel="noreferrer">查看登录任务 ↗</a>;
  }
  return <section className="cockpit-pool-details" id="cockpit-pool-details" aria-label="Cockpit 号池与自动重登详情">
    <div className="pool-details-heading"><strong>号池与自动重登详情</strong><span>每5秒刷新</span><button type="button" className="secondary-button" onClick={onClose}>收起详情</button></div>
    {error && <p role="status" className="cockpit-pool-error">{error}，显示的记录可能尚未更新。</p>}
    <p className="pool-details-time">上次授权检查：{date(monitor?.lastCheckAt)}　{monitor?.enabled ? `下次检查：${date(monitor.nextCheckAt)}` : "自动重登监控已关闭"}</p>
    <h3>授权异常与恢复记录</h3>
    {!records.length && <p>{details ? "暂无掉授权记录。" : "正在读取详细信息…"}</p>}
    <div className="pool-recovery-records">{records.map(row => <article className="pool-recovery-record" key={row.accountId}>
      <div className="pool-details-heading"><strong>{row.email || row.accountId}</strong><span className={`pool-recovery-stage stage-${row.stage}`}>{row.stageLabel}</span></div>
      <p><strong>触发原因：</strong>{row.reasonLabel}</p>
      <p>{row.message}</p>
      {row.importMessage && <p className={row.importStatus === "error" ? "cockpit-pool-error" : ""}>{row.importMessage}</p>}
      <p><strong>登录进度：</strong>{row.jobStatusLabel}{row.attempt ? ` · 第${row.attempt}次登录` : ""}</p>
      <div className="pool-details-steps" aria-label="恢复步骤">
        <span className="done">① 检测授权异常</span><span className={row.jobStatus === "completed" ? "done" : ""}>② 重新登录</span>
        <span className={row.importStatus === "imported" ? "done" : row.importStatus === "error" ? "failed" : ""}>③ Cockpit 导入确认</span><span className={row.stage === "recovered" ? "done" : ""}>④ 恢复入池</span>
      </div>
      <p className="pool-details-time">发现异常：{date(row.observedAt)}　{row.startedAt ? `启动重登：${date(row.startedAt)}` : ""}{row.recoveredAt ? `　恢复完成：${date(row.recoveredAt)}` : ""}</p>
      {row.action && <p className="pool-details-action">{row.action}</p>}
      <div className="pool-details-heading">{taskButton(row)}{row.canRetryImport && <button type="button" className="secondary-button" disabled={busy || !status?.helperConnected || !status?.enabled}
        onClick={() => change("/api/cockpit/import", { ids: [row.jobId] })}>重试导入 Cockpit</button>}</div>
    </article>)}</div>
    <h3>号池成员{details?.members ? `（${details.members.length}）` : ""}</h3>
    <div className="pool-member-scroll"><table className="pool-member-table"><thead><tr><th>账号</th><th>接入渠道</th><th>调度状态</th><th>授权监控</th><th>操作</th></tr></thead><tbody>
      {details?.members?.map(row => <tr key={row.accountId || row.sourceAccountId}><td>{row.email || row.sourceAccountId}</td><td>{row.mode === "codex" ? "Codex" : row.mode === "official" ? "ChatGPT" : "其他"}</td>
        <td>{row.paused ? "已暂停" : "未暂停"}</td><td>{records.find(record => record.accountId === row.sourceAccountId)?.stageLabel || "暂无掉授权记录"}</td><td>{taskButton(row) || "无本机登录任务"}</td></tr>)}
    </tbody></table></div>
  </section>;
}

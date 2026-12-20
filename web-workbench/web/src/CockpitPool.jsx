import React, { useCallback, useEffect, useState } from "react";
import { Check, CircleAlert, LoaderCircle, RefreshCw, Send } from "lucide-react";
import CockpitQuality from "./CockpitQuality.jsx";
import CockpitPoolDetails from "./CockpitPoolDetails.jsx";

export default function CockpitPool({ token, onOpenJob }) {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const request = useCallback(async (path, body) => {
    const response = await fetch(path, { method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", "x-console-token": token },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || "Codex 池操作未完成");
    return value;
  }, [token]);
  useEffect(() => {
    if (!token) return;
    let stopped = false, timer;
    async function load() {
      try { const value = await request("/api/cockpit/pool"); if (!stopped) { setStatus(value); setError(""); } }
      catch (failure) { if (!stopped) { setError(failure.message); setStatus(current => current ? { ...current, connected: false } : current); } }
      finally { if (!stopped) timer = window.setTimeout(load, 5000); }
    }
    void load();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [token, request]);
  async function change(path, body) {
    setBusy(true); setError("");
    try { const value = await request(path, body); setStatus(value); return value; }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <div className="provider-toolbar cockpit-pool-toolbar" aria-label="Cockpit Codex 池连接与自动入池">
    <div className="provider-heading"><Send size={17} /><strong>Cockpit Codex 池</strong></div>
    <span className={`provider-ready ${status?.connected ? "" : "incomplete"}`}>
      {status?.connected ? <Check size={14} /> : <CircleAlert size={14} />}
      {status?.connected ? `已连接 · ${status.memberCount} 个成员${status.pausedCount ? ` · ${status.pausedCount} 个已暂停` : ""}` : status ? "等待 Cockpit 连接" : "正在连接…"}
    </span>
    <span className={`provider-ready ${status?.enabled ? "" : "incomplete"}`}>
      {status?.enabled ? "登录成功后自动入池" : status?.enabled === false ? "自动入池未启用" : "正在读取同步设置"}
    </span>
    <button type="button" className="secondary-button cockpit-pool-button" disabled={!token || busy || !status?.helperConnected}
      onClick={() => change("/api/cockpit/pool", { enabled: !status?.enabled })}>
      {status?.enabled ? "关闭自动入池" : "启用自动入池"}
    </button>
    <button type="button" className="secondary-button cockpit-pool-button" disabled={!token || busy || !status?.helperConnected}
      onClick={() => change("/api/cockpit/pool/sync", {})}>
      {busy ? <LoaderCircle className="spin" size={16} /> : <RefreshCw size={16} />}立即同步
    </button>
    {(error || status?.lastError) && <span className="cockpit-pool-error" role="status">{error || status.lastError}</span>}
    <span className={`provider-ready ${status?.authMonitor?.enabled ? "" : "incomplete"}`}>
      {status?.authMonitor?.enabled
        ? `掉授权自动重登已启用${status.authMonitor.pendingCount ? ` · ${status.authMonitor.pendingCount} 个处理中` : ""}${status.authMonitor.blockedCount ? ` · ${status.authMonitor.blockedCount} 个需处理` : ""}${status.authMonitor.recoveredCount ? ` · 已恢复 ${status.authMonitor.recoveredCount} 次` : ""}`
        : "掉授权自动重登未启用"}
    </span>
    <button type="button" className="secondary-button cockpit-pool-button" disabled={!token || busy || !status?.helperConnected || !status?.enabled}
      onClick={() => change("/api/cockpit/pool/auth-monitor", { enabled: !status?.authMonitor?.enabled })}>
      {status?.authMonitor?.enabled ? "关闭掉授权自动重登" : "启用掉授权自动重登"}
    </button>
    <button type="button" className="secondary-button cockpit-pool-button" disabled={!token || !status?.helperConnected}
      aria-expanded={detailsOpen} aria-controls="cockpit-pool-details" onClick={() => setDetailsOpen(value => !value)}>{detailsOpen ? "收起号池详情" : "查看号池与重登详情"}</button>
    {status?.authMonitor?.waitingCount > 0 && <span className="cockpit-pool-error">{status.authMonitor.waitingCount} 个账号等待完成验证，请查看任务提示</span>}
    {status?.authMonitor?.blockedCount > 0 && <span className="cockpit-pool-error">{status.authMonitor.blockedCount} 个账号需处理{status.authMonitor.importErrorCount ? `，其中 ${status.authMonitor.importErrorCount} 个等待 Cockpit 导入确认` : "，请展开详情查看原因"}</span>}
    {status?.authMonitor?.lastError && <span className="cockpit-pool-error" role="status">{status.authMonitor.lastError}</span>}
    <CockpitPoolDetails open={detailsOpen} status={status} request={request} busy={busy} change={change} onOpenJob={onOpenJob} onClose={() => setDetailsOpen(false)} />
    <CockpitQuality data={{status,busy,request,change,reload:()=>{void request("/api/cockpit/pool").then(setStatus);}}} onOpenJob={onOpenJob} />
  </div>;
}

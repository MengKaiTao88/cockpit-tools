import React, { useEffect, useState } from "react";
import { X, Search, RefreshCw } from "lucide-react";

const rotationLabels = {
  not_started: "首次成功登录后自动更换",
  prepared: "已准备更换", disabled: "旧密钥已移除，等待激活新密钥",
  enrolled: "新密钥待激活", activated: "新密钥已激活，等待保存", completed: "新密钥已保存，后续登录默认使用",
};

async function request(token, url, body, signal) {
  const response = await fetch(url, {
    method: body === undefined ? "GET" : "POST", signal,
    headers: { "x-console-token": token, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "查询失败，请重试");
  return data;
}

function dateText(value) {
  if (!value) return "未提供";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "未提供" : date.toLocaleString("zh-CN");
}

export default function AccountSecurity({ token, initialJobId, onClose }) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState({ accounts: [] });
  const [selected, setSelected] = useState(null);
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [settings, setSettings] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    request(token, "/api/security/settings", undefined, controller.signal).then(setSettings).catch((e) => {
      if (e.name !== "AbortError") setError(e.message);
    });
    return () => controller.abort();
  }, [token]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      request(token, "/api/accounts?query=" + encodeURIComponent(query), undefined, controller.signal)
        .then((data) => {
          setResult(data);
          if (initialJobId) {
            const account = data.accounts.find((item) => item.jobId === initialJobId);
            if (account) setSelected((current) => current || account);
          }
        }).catch((e) => { if (e.name !== "AbortError") setError(e.message); });
    }, 150);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [token, query, initialJobId]);
  useEffect(() => {
    setReport(null);
    if (!selected?.jobId) return;
    const controller = new AbortController();
    request(token, "/api/jobs/" + selected.jobId + "/security", undefined, controller.signal)
      .then(setReport).catch((e) => { if (e.name !== "AbortError") setError(e.message); });
    return () => controller.abort();
  }, [token, selected?.jobId]);
  async function refresh() {
    if (!selected?.jobId || busy) return;
    setBusy(true);
    setError("");
    try { setReport(await request(token, "/api/jobs/" + selected.jobId + "/security", {})); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function toggleSetting(event, key) {
    const value = event.target.checked;
    setBusy(true);
    setError("");
    try { setSettings(await request(token, "/api/security/settings", { [key]: value })); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  const sessions = report?.sessions;
  return (
    <div className="modal-backdrop">
      <section className="batch-dialog account-security-dialog" role="dialog" aria-modal="true" aria-labelledby="account-security-title">
        <div className="dialog-header">
          <h2 id="account-security-title">账号与登录设备</h2>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭"><X size={18} /></button>
        </div>
        <label className="security-option">
          <input type="checkbox" checked={settings?.rotateOnFirstLogin || false} disabled={!settings || busy} onChange={(event) => toggleSetting(event, "rotateOnFirstLogin")} />
          全局默认：首次成功登录后自动更换 2FA
        </label>
        <p className="dialog-hint">仅对选择“跟随全局设置”的账号生效。账号登录时可单独选择保留原有 2FA。每个账号仅自动更换一次。</p>
        <label className="security-option">
          <input type="checkbox" checked={settings?.cleanupSessionsOnFirstLogin || false} disabled={!settings || busy} onChange={(event) => toggleSetting(event, "cleanupSessionsOnFirstLogin")} />
          首次成功登录后退出其他全部会话，只保留本工具当前会话
        </label>
        <p className="dialog-hint">开启后，每个账号在本工具下一次成功登录时执行一次，也会退出你自己的手机和其他浏览器。后续登录不重复执行；未完成时会继续处理。仅覆盖官方设备列表中的网页会话。</p>
        <label className="security-search"><Search size={17} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="按邮箱或账号 ID 查询" aria-label="查询账号" autoFocus /></label>
        {error && <div role="alert" className="dialog-error">{error}</div>}
        <div className="security-columns">
          <div className="security-accounts">
            <p className="dialog-hint">匹配 {result.total ?? result.accounts.length} 个账号{result.total > 500 ? "，显示前 500 个，请缩小搜索范围" : ""}</p>
            {result.cockpitIndexStatus === "unavailable" && <p className="dialog-hint">Cockpit 账号索引暂不可用，当前仅显示登录服务中的账号。</p>}
            {result.accounts.map((account) => (
              <button type="button" key={account.id} className={"security-account" + (selected?.id === account.id ? " selected" : "")} onClick={() => { setSelected(account); setError(""); }} disabled={busy}>
                <strong>{account.email}</strong><span>{account.inCockpit ? "已在 Cockpit" : "本机登录任务"}{account.jobId ? "" : " · 尚无本工具登录记录"}</span>
              </button>
            ))}
            {!result.accounts.length && <p className="dialog-hint">没有匹配的账号。</p>}
          </div>
          <div className="security-report">
            {!selected ? <p className="dialog-hint">选择账号，查看安全状态和登录设备。</p> : (
              <>
                <h3>{selected.email}</h3>
                {!selected.jobId ? <p>这个账号仅保存在 Cockpit。请先通过本工具登录一次，建立可查询的网页会话。</p> : (
                  <>
                    <button className="secondary-button" type="button" onClick={refresh} disabled={busy}><RefreshCw size={15} />{busy ? "正在查询…" : "查询官方信息"}</button>
                    {report?.message && <p className="security-notice">{report.message}</p>}
                    {report?.rotation && <p>2FA 状态　{rotationLabels[report.rotation.phase] || report.rotation.phase}</p>}
                    {report?.rotation?.error && <p className="row-error">{report.rotation.error}</p>}
                    {report?.sessionCleanup && <div className="security-notice" role="status">
                      <p>其他会话退出状态　{report.sessionCleanup.message}</p>
                      {report.sessionCleanup.targetCount > 0 && <p>目标 {report.sessionCleanup.targetCount} 条 · 已确认退出 {report.sessionCleanup.confirmedCount} 条 · 请求已接受 {report.sessionCleanup.submittedCount} 条 · 失败 {report.sessionCleanup.failedCount} 条</p>}
                      {report.sessionCleanup.unresolvedCount > 0 && <p>另有 {report.sessionCleanup.unresolvedCount} 项尚未处理或状态不明确。</p>}
                      {report.sessionCleanup.error && <p className="row-error">{report.sessionCleanup.error}</p>}
                      {report.sessionCleanup.phase === "pending" && <p>稍后点击“查询官方信息”核对，提交请求不代表已全部退出。</p>}
                    </div>}
                    {report?.checkedAt && <p className="dialog-hint">{report.cached ? "缓存查询时间" : "查询时间"}　{dateText(report.checkedAt)}</p>}
                    {report?.account && <dl className="security-account-info">
                      <dt>账号 ID</dt><dd>{report.account.accountId || "未提供"}</dd>
                      <dt>用户 ID</dt><dd>{report.account.userId || "未提供"}</dd>
                      <dt>套餐</dt><dd>{report.account.plan || "未提供"}</dd>
                      <dt>官方 2FA 状态</dt><dd>{report.mfa?.status === "ok" ? report.mfa.totpEnabled ? "验证器已启用" : "验证器未启用" : "暂不可用"}</dd>
                    </dl>}
                    <h4>登录设备</h4>
                    <p className="dialog-hint">这里显示官方会话识别信息。工具登录时可能上报 macOS 浏览器标识，所以 Windows 本机也可能被标记为 Mac。多次登录或不同浏览器可以产生多条记录，无法仅凭名称判断设备归属。</p>
                    {sessions?.status === "ok" ? (
                      <>
                        <p className="security-notice">{sessions.otherActiveCount > 0 ? "官方返回 " + sessions.otherActiveCount + " 条其他活跃会话记录。记录数不等于实际电脑数或使用人数，请结合时间和位置核对。" : "本次查询未发现明确的其他活跃会话记录。"}{sessions.unknownCount > 0 ? "另有 " + sessions.unknownCount + " 项状态不明确。" : ""}</p>
                        {sessions.devices.map((device) => (
                          <article className="security-device" key={device.id}>
                            <strong>{device.current === true ? "本工具当前会话" : "官方设备名称　" + device.device}</strong>
                            <span>{device.current === true ? "官方标记为当前会话" : device.current === false ? "其他会话，归属待核对" : "是否当前会话未知"}{device.active === false ? " · 已退出的受信任设备" : ""}</span>
                            {device.current === true && sessions.localPlatform && <p>查询程序运行系统　{sessions.localPlatform}</p>}
                            <p>官方识别　{[device.device, device.platform].filter(Boolean).join(" · ")}</p>
                            <p>位置（官方近似值）　{device.location || "未提供"}</p>
                            <p>会话建立时间　{dateText(device.signedInAt)}</p>
                            <p>最近登录时间　{dateText(device.lastSignedInAt)}</p>
                            {device.lastActiveAt && <p>最近活动时间　{dateText(device.lastActiveAt)}</p>}
                          </article>
                        ))}
                      </>
                    ) : <p>{sessions?.error || "尚无可用的官方设备列表。"}</p>}
                    {sessions?.limitation && <p className="dialog-hint">{sessions.limitation}</p>}
                    <a href="https://chatgpt.com/#settings/Security" target="_blank" rel="noreferrer">打开官方安全设置 ↗</a>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

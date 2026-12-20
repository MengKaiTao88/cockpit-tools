import React, { useEffect, useState } from "react";

export default function SmsConnectionCheck({ token, config }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { setResult(null); setError(""); }, [config]);
  async function check() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/sms-providers/smsbazaar/check", {
        method: "POST", headers: { "content-type": "application/json", "x-console-token": token },
        body: JSON.stringify({ config }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "连接检测失败");
      setResult(data);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <div className="sms-connection-check">
    <button type="button" className="secondary-button" disabled={!token || busy} onClick={check}>{busy ? "正在检测…" : "检测各平台 API 连接"}</button>
    <p className="dialog-hint">仅查询余额以检测密钥和接口连接，不购买号码。</p>
    {error && <div className="dialog-error" role="alert">{error}</div>}
    {result?.providers.map((provider) => <div key={provider.id} className={"sms-check-result " + (provider.status === "error" ? "row-error" : "")}>
      <strong>{provider.name}　{provider.status === "ok" ? "连接正常" : "连接失败"}</strong>
      <span>{provider.message}</span>
    </div>)}
  </div>;
}

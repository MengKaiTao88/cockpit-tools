import { useCallback, useEffect, useState } from "react";

export function useWorkbench(token, enabled, section) {
  const [snapshot, setSnapshot] = useState(null), [status, setStatus] = useState(null);
  const [details, setDetails] = useState(null), [error, setError] = useState("");
  const [busy, setBusy] = useState(false), [refresh, setRefresh] = useState(0);
  const request = useCallback(async (url, body, signal) => {
    const response = await fetch(url, { method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", "x-console-token": token },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "工作台数据暂时无法读取");
    return data;
  }, [token]);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController(); let stopped = false, timer;
    async function load() {
      const results = await Promise.allSettled([
        request("/api/workspace", undefined, controller.signal),
        ...(enabled ? [request("/api/cockpit/pool", undefined, controller.signal)] : []),
      ]);
      if (stopped) return;
      const failures = [];
      if (results[0].status === "fulfilled") setSnapshot({ ...results[0].value, stale: false });
      else { failures.push(results[0].reason.message); setSnapshot(current => current ? { ...current, stale: true } : current); }
      if (results[1]?.status === "fulfilled") setStatus(results[1].value);
      else if (results[1]) { failures.push(results[1].reason.message); setStatus(current => current ? { ...current, connected: false, helperConnected: false } : current); }
      setError(failures.join("；"));
      const monitor = results[1]?.value?.qualityMonitor;
      const live = section === "quality" && (monitor?.running || monitor?.queuedCount);
      timer = window.setTimeout(load, live ? 2000 : 5000);
    }
    void load(); return () => { stopped = true; controller.abort(); window.clearTimeout(timer); };
  }, [token, enabled, request, refresh, section]);
  useEffect(() => {
    if (!token || !enabled || !["login", "quality", "patrol"].includes(section)) return;
    const controller = new AbortController(); let stopped = false, timer;
    async function load() {
      try { const value = await request("/api/cockpit/pool/details", undefined, controller.signal); if (!stopped) setDetails({ ...value, stale: false }); }
      catch (failure) { if (!stopped) setDetails(current => ({ ...current, stale: true, error: failure.message })); }
      finally { if (!stopped) timer = window.setTimeout(load, 10000); }
    }
    void load(); return () => { stopped = true; controller.abort(); window.clearTimeout(timer); };
  }, [token, enabled, section, request, refresh]);
  const change = useCallback(async (url, body) => {
    setBusy(true); setError("");
    try { const value = await request(url, body); setStatus(value); setRefresh(n => n + 1); return value; }
    catch (failure) { setError(failure.message); return null; }
    finally { setBusy(false); }
  }, [request]);
  return { snapshot, status, details, error, busy, change, request, reload: () => setRefresh(n => n + 1) };
}

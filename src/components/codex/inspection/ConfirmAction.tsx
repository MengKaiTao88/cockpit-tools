import { labelText } from './labels';
import { useRef, useState } from 'react';
import { request } from './service';
import type { Pool, Query } from './inspection';

export function ConfirmAction({
  label,
  message,
  query,
  refresh,
  done,
}: {
  label: string;
  message: string;
  query: Extract<Query, { kind: 'check' | 'retryImport' | 'authorize' | 'reconcile' }>;
  refresh: () => void;
  done?: () => void;
}) {
  const [open, show] = useState(false);
  const [error, warn] = useState(false);
  const [busy, setBusy] = useState(false);
  const sent = useRef(false);
  async function submit() {
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    try {
      await request<Pool>(query);
      done?.();
      refresh();
    } catch {
      warn(true);
    }
  }
  if (error)
    return (
      <span role="alert">
        结果待核对，请先刷新。
        <button type="button" onClick={refresh}>
          刷新状态
        </button>
      </span>
    );
  return open ? (
    <div className="inspection-line">
      <span>{message}</span>
      <button type="button" disabled={busy} onClick={() => void submit()}>
        {busy ? labelText('sending', '提交中…') : labelText('confirm', '确认执行')}
      </button>
      <button type="button" disabled={busy} onClick={() => show(false)}>
        {labelText('cancel', '取消')}
      </button>
    </div>
  ) : (
    <button type="button" onClick={() => show(true)}>
      {label}
    </button>
  );
}

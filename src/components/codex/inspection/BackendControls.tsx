import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from './WorkspaceUI';
import { request } from './service';
import type { BackendState } from './inspection';
const labels = { merge: '切换到统一后台', restore: '恢复原双后台', backup: '备份后台数据' };
export function BackendControls({ available }: { available: boolean }) {
  const [status, set] = useState<BackendState>();
  const mode = status?.state;
  const sequence = useRef(0);
  const desktop = status?.desktop;
  const live = status?.backend;
  const last = status?.last;
  const newer = Number(live ?? last) > Number(desktop);
  const conflict = !!live && live !== last;
  const same = !!live && live === desktop && live === last;
  const noSync = mode === 'merged' && (newer || conflict || !last || last === desktop);
  const desktopLabel = status?.number ? '第 ' + status.number + ' 版 · ' + desktop : desktop;
  const description = conflict
    ? '运行版本与同步记录不符，请先重新核对。'
    : same
      ? '版本一致 · 桌面升级后将在空闲时自动同步'
      : newer
        ? '后台版本较新，已阻止降级。'
        : status?.paused
          ? '自动同步已暂停，请核对运行状态后手动重试。'
          : status?.scheduled
            ? '等待空闲 · 任务结束后将自动备份并同步'
            : '无法确认运行版本，请重新核对连接。';
  const [selected, choose] = useState<keyof typeof labels>();
  const [message, report] = useState('');
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  const read = useCallback(async () => {
    const id = ++sequence.current;
    try {
      const data = await request<BackendState>({ kind: 'backend', action: 'status', confirmed: false });
      if (sequence.current === id) set(data);
    } catch {
      if (sequence.current === id) set(undefined);
    }
  }, []);
  useEffect(() => {
    void read();
    const timer = window.setInterval(() => {
      if (!lock.current) void read();
    }, 10000);
    return () => {
      window.clearInterval(timer);
      sequence.current++;
    };
  }, [read]);
  const run = async () => {
    if (!available || lock.current || !selected || (selected === 'merge' && noSync)) return;
    lock.current = true;
    wait(true);
    try {
      const result = await request<BackendState>({ kind: 'backend', action: selected, confirmed: true });
      report(result.state === 'current' ? '版本已同步，无需重启。' : '操作已完成，请重新核对连接和记录。');
    } catch (error) {
      report(
        error === 'waiting'
          ? '任务尚未空闲或服务暂时不可用，未执行切换。'
          : '操作未确认。请检查是否有运行中任务、版本不兼容、存储不足或回退待核对。不要重复提交。',
      );
    } finally {
      choose(undefined);
      await read();
      lock.current = false;
      wait(false);
    }
  };
  if (!mode) return <small>后台切换仅限已验签的 Windows 托管完整版。</small>;
  if (mode === 'pending') return <p role="alert">切换中或上次切换中断。请先核对进程、备份与启动项。</p>;
  return (
    <section className="ci-management">
      <p>上次切换状态 · {mode === 'merged' ? '统一后台' : '原双后台'}</p>
      <p>桌面版本 · {desktopLabel ?? '未知'}</p>
      {mode === 'merged' && (
        <>
          <p>
            后台版本 · {live ? (same ? desktopLabel : live) : '未上报'}
            {!live && last && ' · 上次同步 ' + last}
          </p>
          <p role="status">{description}</p>
        </>
      )}
      {!available ? (
        <small>服务离线或只读，暂时无法切换或备份。</small>
      ) : selected ? (
        <>
          <p>
            {labels[selected]}前将检查本机版本和任务状态。
            {selected === 'backup'
              ? '保存后台数据的本机加密备份。'
              : '将短暂停止后台，创建本机加密备份，切换进程和登录启动项。恢复原双后台会保留切换后的记录。'}
            请保持软件打开。
          </p>
          <Button disabled={busy} onClick={() => choose(undefined)}>
            暂不切换
          </Button>
          <Button disabled={busy || (selected === 'merge' && noSync)} onClick={() => void run()}>
            {busy ? '处理中…' : '确认执行'}
          </Button>
        </>
      ) : (
        <div className="ci-flex">
          <Button onClick={() => choose('backup')}>备份后台数据</Button>
          <Button disabled={noSync} onClick={() => choose('merge')}>
            {same ? '版本已同步' : mode === 'merged' ? '同步当前后台版本' : labels.merge}
          </Button>
          {mode === 'merged' && <Button onClick={() => choose('restore')}>{labels.restore}</Button>}
        </div>
      )}
      <small role="status">{message}</small>
    </section>
  );
}

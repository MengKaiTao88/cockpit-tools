import { useEffect, useRef, useState } from 'react';
import { Button } from './WorkspaceUI';
import { request } from './service';
import type { BackendState } from './inspection';
const labels = { merge: '切换到统一后台', restore: '恢复原双后台', backup: '备份后台数据' };
export function BackendControls({ available }: { available: boolean }) {
  const [mode, set] = useState<BackendState['state']>();
  const [selected, choose] = useState<keyof typeof labels>();
  const [message, report] = useState('');
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  const read = () =>
    request<BackendState>({ kind: 'backend', action: 'status', confirmed: false })
      .then((r) => set(r.state))
      .catch(() => set(undefined));
  useEffect(() => {
    void read();
  }, []);
  const run = async () => {
    if (!available || lock.current || !selected) return;
    lock.current = true;
    wait(true);
    try {
      await request<BackendState>({ kind: 'backend', action: selected, confirmed: true });
      report('操作已完成，请重新核对连接和记录。');
    } catch {
      report('操作未确认。请检查是否有运行中任务、版本不兼容、存储不足或回退待核对。不要重复提交。');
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
          <Button disabled={busy} onClick={() => void run()}>
            {busy ? '处理中…' : '确认执行'}
          </Button>
        </>
      ) : (
        <div className="ci-flex">
          <Button onClick={() => choose('backup')}>备份后台数据</Button>
          <Button onClick={() => choose('merge')}>
            {mode === 'merged' ? '同步当前后台版本' : labels.merge}
          </Button>
          {mode === 'merged' && <Button onClick={() => choose('restore')}>{labels.restore}</Button>}
        </div>
      )}
      <small role="status">{message}</small>
    </section>
  );
}

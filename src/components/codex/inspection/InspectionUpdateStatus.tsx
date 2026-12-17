import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

const labels: Record<string, string> = {
  checking: '正在检查增强版更新，下载和验签将在后台完成',
  current: '已是最新版本',
  staged: '新版本已验签，完全退出后重新打开即可升级',
  blocked: '更新校验未通过，已保留当前版本',
  unavailable: '暂时无法检查更新，请从增强版快捷方式启动',
};

export function InspectionUpdateStatus({ passive = false }: { passive?: boolean }) {
  const [state, setState] = useState('checking');
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll(check: boolean) {
      const result = await invoke<string>('inspection_update_status', { check }).catch(() => 'unavailable');
      if (disposed) return;
      setState(result);
      if (passive || result === 'checking') {
        timer = setTimeout(() => void poll(false), result === 'checking' ? 1500 : 15000);
      }
    }
    void poll(!passive);
    return () => { disposed = true; clearTimeout(timer); };
  }, [passive]);
  return <span role="status">{labels[state] ?? labels.unavailable}</span>;
}

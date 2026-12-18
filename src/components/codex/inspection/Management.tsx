import { BackendControls } from './BackendControls';
import { save } from '@tauri-apps/plugin-dialog';
import { invoke } from '@tauri-apps/api/core';
import { Activity } from './Activity';
import { useEffect, useState } from 'react';
import { Drawer } from './Drawer';
import { Button, QueryField, Tag } from './WorkspaceUI';
import { type DirectorySource, useDirectory } from './useDirectory';
import { managementSnapshot, type Snapshot } from './managementSnapshot';
import { jobs, time } from './Records';
import { JobInspector } from './JobPage';

export function Management({
  source,
  openTwoFactor,
}: {
  source: DirectorySource;
  openTwoFactor?: () => void;
}) {
  const [open, show] = useState(false);
  return (
    <div className="ci-flex ci-admin">
      <Button kind="flat" onClick={() => show(true)}>
        管理与诊断
      </Button>
      {open && (
        <Drawer title="管理与诊断" close={() => show(false)}>
          <Dashboard source={source} openTwoFactor={openTwoFactor} />
        </Drawer>
      )}
    </div>
  );
}
function Dashboard({ source, openTwoFactor }: { source: DirectorySource; openTwoFactor?: () => void }) {
  const [data, set] = useState<Snapshot>();
  const [revision, refresh] = useState(0);
  const [tab, select] = useState('运行概览');
  const [query, search] = useState('');
  const [notice, notify] = useState('');
  const [task, inspect] = useState<string>();
  const people = useDirectory(source);
  useEffect(() => {
    const cancel = new AbortController();
    set(undefined);
    void managementSnapshot(cancel.signal).then((s) => {
      if (!cancel.signal.aborted) set(s);
    });
    return () => cancel.abort();
  }, [revision]);
  if (!data || !people) return <p>正在读取本机状态…</p>;
  const { tasks, pool, rows } = data;
  const matches = [...people.values()].filter((p) =>
    [p.label, p.plan, p.group, ...(p.orders ?? [])]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const selected = [...people.values()].filter((p) => p.selected);
  async function exportList(list: typeof matches) {
    try {
      const path = await save({
        defaultPath: 'accounts-masked.json',
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (!path) return;
      const safe = list.map((p) => ({
        account: p.label,
        plan: p.plan,
        inApi: p.inApi ?? null,
        linkedTasks: rows.filter((r) => r.account === p.key).length,
      }));
      await invoke('save_text_file', { path, content: JSON.stringify(safe, null, 2) });
      notify('已导出 ' + safe.length + ' 条脱敏记录');
    } catch {
      notify('导出失败，请检查保存位置');
    }
  }
  if (task)
    return (
      <div className="ci-app">
        <Button onClick={() => inspect(undefined)}>返回管理</Button>
        <JobInspector id={task} readOnly={!!tasks?.readOnly} />
      </div>
    );
  return (
    <div className="ci-app ci-management">
      <div className="ci-flex">
        <Tag tone={tasks ? 'ok' : 'bad'}>{tasks ? '工作台在线' : '工作台不可用'}</Tag>
        <Tag tone={pool ? 'ok' : 'bad'}>{pool ? '助手在线' : '助手不可用'}</Tag>
        <Button onClick={() => refresh((n) => n + 1)}>重新核对</Button>
      </div>
      <small>
        读取于 {time(data.at)}
        {!data.linked ? ' · 导入状态不完整' : ''}
        {tasks?.partial ? ' · 分页数据不完整，请重新核对' : ''}
      </small>
      <div className="ci-flex">
        {['运行概览', '账号关联', '运行日志', '接码汇总', '连接与安全'].map((key) => (
          <Button key={key} kind={key === tab ? 'primary' : 'flat'} onClick={() => select(key)}>
            {key}
          </Button>
        ))}
      </div>
      {tab === '运行概览' && (
        <p>
          当前账号 {people.size} · 登录任务 {tasks?.total ?? '未知'} · 上次检查{' '}
          {pool?.auth.checkedMembers ?? '未知'} 人
        </p>
      )}
      {tab === '运行日志' ? (
        <Activity data={data} />
      ) : tab === '连接与安全' ? (
        <>
          <BackendControls available={!!tasks && !tasks.readOnly && !!pool && !pool.readOnly} />
          <p>工作台 · {tasks ? (tasks.readOnly ? '只读' : '已连接') : '无法连接，请检查本机服务'}</p>
          <p>
            助手扩展 ·{' '}
            {pool?.quality.inspection
              ? pool.quality.inspection.plan
                ? '支持计划编辑'
                : '基础巡检'
              : '未连接或版本不支持'}
          </p>
          <p>账号池 · {pool?.connected ? '已连接' : '连接状态待核对'}</p>
          <Button disabled={!openTwoFactor} onClick={openTwoFactor}>
            本地 2FA
          </Button>
          <small>使用 Cockpit 原生工具。这里不读取验证码或密钥。</small>
        </>
      ) : (
        <>
          {tab === '接码汇总' && (
            <p>
              已读取任务合计 · 已取得{' '}
              {rows.length && rows.every((r) => r.job.smsAcquired != null)
                ? rows.reduce((n, r) => n + (r.job.smsAcquired ?? 0), 0)
                : '未知'}{' '}
              · 费用未知，后台未提供账单金额。
            </p>
          )}
          <QueryField title="搜索任务、账号、订单编号或分组" value={query} change={search} />
          {tab === '账号关联' && (
            <>
              <div className="ci-flex">
                <Button
                  disabled={!selected.length || !!tasks?.readOnly}
                  onClick={() => void exportList(selected)}
                >
                  导出已选账号
                </Button>
                <Button
                  disabled={!matches.length || !!tasks?.readOnly}
                  onClick={() => void exportList(matches)}
                >
                  导出筛选账号
                </Button>
              </div>
              <small>{notice || '清单仅含脱敏账号、套餐、池归属和已读取的关联任务数。'}</small>
              {matches.map((p) => (
                <p key={p.key}>
                  {p.label} · {p.group || '未分组'} ·{' '}
                  {p.inApi == null ? '归属未知' : p.inApi ? 'API 内' : '非 API 内'} · 关联{' '}
                  {rows.filter((r) => r.account === p.key).length} 条任务
                  {!!p.orders?.length &&
                    ` · 已关联订单 ${p.orders.map((id) => '***' + id.slice(-3)).join('、')}`}
                </p>
              ))}
            </>
          )}
          {rows
            .filter(({ job, account, state }) => {
              const p = account ? people.get(account) : null;
              return [job.id, job.label, p?.label, p?.group, state, jobs[job.status]]
                .join(' ')
                .toLowerCase()
                .includes(query.trim().toLowerCase());
            })
            .map(({ job, account, state }) => (
              <div key={job.id} className="ci-card ci-pad">
                <Button aria-label={'打开任务 · ' + job.label} onClick={() => inspect(job.id)}>
                  {job.label} · {jobs[job.status] ?? '未知'}
                </Button>
                {tab === '接码汇总' ? (
                  <p>
                    已取得 {job.smsAcquired ?? '未知'} · 待取消 {job.pendingCancellations ?? '未知'} ·
                    取消失败 {job.failedCancellations ?? '未知'}
                  </p>
                ) : (
                  <p>
                    {state} · {account ? (people.get(account)?.label ?? '未匹配历史') : '未确认归属'} ·{' '}
                    {time(job.updated)}
                  </p>
                )}
              </div>
            ))}
        </>
      )}
    </div>
  );
}

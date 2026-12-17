import { labelText } from './labels';
import { Component, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ExternalLink, Settings2, X } from 'lucide-react';
import { watch, type Query, type Jobs, type Job, type Pool, type View } from './inspection';
import { accountKey, openWorkbench, request } from './service';
import { AuthRecords, JobDetails, JobList, QualityRecords, time } from './Records';
import { SettingsForm } from './SettingsForm';
import { SmsPanel } from './SmsPanel';
import build from './build.json';
import { InspectionUpdateStatus } from './InspectionUpdateStatus';

type Props = {
  view: View | null; change: (view: View | null) => void;
  authorize: (id: string) => void;
  accounts: ReadonlyArray<{ id: string; email: string }>; selected: ReadonlySet<string>;
};

function useSnapshot(query: Query | null) {
  const [snapshot, setSnapshot] = useState<{ query: Query; data?: Pool | Job | Jobs; error?: string }>();
  useEffect(() => {
    if (!query) return;
    return watch(() => request(query), data => setSnapshot({ query, data }),
      error => setSnapshot({ query, error: error === 'incompatible'
        ? '本机服务接口不兼容，请核对助手版本或任务是否仍存在。'
        : '本机服务暂时无法连接，请检查助手是否已启动。' }));
  }, [query]);
  return snapshot?.query === query ? snapshot : undefined;
}

function useAccountIndex(accounts: Props['accounts'], active: boolean) {
  const [index, setIndex] = useState(new Map<string, { id: string; label: string }>());
  useEffect(() => {
    if (!active) return;
    let closed = false;
    void Promise.all(accounts.map(async ({ id, email }) =>
      [await accountKey(id), { id, label: (email?.slice(0, 1) || '*') + '***' }] as const))
      .then(pairs => { if (!closed) setIndex(new Map(pairs)); })
      .catch(() => { if (!closed) setIndex(new Map()); });
    return () => { closed = true; };
  }, [accounts, active]);
  return index;
}

// Keep the optional panel outside the failure path of the original account controls.
class PanelBoundary extends Component<{ children: ReactNode; close: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="inspection-panel" id="codex-inspection" role="alert">
      {labelText('unavailable', '增强面板暂时不可用，请收起后重试。')}
      <button type="button" onClick={this.props.close}>{labelText('collapse', '收起面板')}</button>
    </div>;
  }
}

export function InspectionPanel(props: Props) {
  if (!props.view) return null;
  return <PanelBoundary close={() => props.change(null)}>
    <PanelContent {...props} />
  </PanelBoundary>;
}

function PanelContent({ view, change, accounts, selected, authorize }: Props) {
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<{ id: string; from: View }>();
  const [revision, refresh] = useState(0);
  const [settings, showSettings] = useState(false);
  const [sms, showSms] = useState(false);
  const [onlySelected, filter] = useState(false);
  const [fallbackError, setFallbackError] = useState(false);
  const task = detail?.from === view ? detail.id : null;
  const inPool = !!view && view !== 'jobs' && !task;
  const query = useMemo<Query | null>(() => {
    if (!view) return null;
    if (task) return { kind: 'detail', id: task };
    return view === 'jobs' ? { kind: 'jobs', page } : { kind: 'pool' };
  }, [view, task, page, revision]);
  const snapshot = useSnapshot(query);
  const index = useAccountIndex(accounts, inPool);
  if (!view) return null;
  const data = snapshot?.data;
  const readOnly = data?.readOnly === true;
  const updates: Record<string, string> = {
    current: '已是最新版本', checking: '正在检查更新', staged: '新版本已验签，重启增强版后生效',
    unavailable: '暂时无法检查更新，保留当前版本', blocked: '未通过更新校验，保留当前版本',
  };
  const pool = data && 'quality' in data ? data : undefined;
  const mode = view === 'auth' ? 'auth' : 'quality';
  const monitor = pool?.[mode];
  const match = (row: { id: string }) => !onlySelected || !selected.size || selected.has(index.get(row.id)?.id ?? '');
  const label = (id: string) => (index.get(id)?.label ?? '账号') + ' · ' + id.slice(0, 6);
  const openTask = (id: string) => { showSms(false); setDetail({ id, from: view }); };
  const navigate = (next: View | null) => {
    setDetail(undefined);
    showSettings(false);
    showSms(false);
    change(next);
  };
  return <section className="inspection-panel" id="codex-inspection" aria-label={inPool ? '自动巡检' : '登录任务'}>
    <header className="inspection-line">
      {task ? <button type="button" onClick={() => navigate(view)}>‹ 返回{view === 'auth' ? labelText('auth', '掉线巡检') : '登录任务'}</button>
        : view === 'jobs' ? <strong>登录任务</strong> : <>
          <button type="button" aria-pressed={view === 'quality'} onClick={() => navigate('quality')}>{labelText('quality', '智力巡检')}</button>
          <button type="button" aria-pressed={view === 'auth'} onClick={() => navigate('auth')}>{labelText('auth', '掉线巡检')}</button>
        </>}
      <span className="inspection-spacer" />
      {!inPool && data && !readOnly && <button type="button" aria-expanded={sms} onClick={() => showSms(!sms)}>
        <Settings2 size={14} />接码设置
      </button>}
      {inPool && view === 'quality' && pool && !readOnly &&
        <button type="button" aria-expanded={settings} onClick={() => showSettings(!settings)}><Settings2 size={14} />{labelText('settings', '设置')}</button>}
      {!readOnly && <button type="button" onClick={() => void openWorkbench().catch(() => setFallbackError(true))}>
        <ExternalLink size={14} />{labelText('fallback', '备用工作台')}
      </button>}
      <button type="button" aria-label="收起面板" onClick={() => navigate(null)}><X size={16} /></button>
    </header>
    {readOnly && <p>个人版 · 本机后台只读。账号是独立副本，登录和账号变更请在原版操作。</p>}
    {fallbackError && <p role="alert">请在浏览器中打开 http://127.0.0.1:4399/#login</p>}
    {!snapshot && <p role="status">正在读取本机状态…</p>}
    {snapshot?.error && <div role="alert">{snapshot.error}
      <button type="button" onClick={() => refresh(n => n + 1)}>{labelText('reconnect', '重新连接')}</button></div>}
    {!inPool && data && !readOnly && sms && <SmsPanel />}
    {data && 'jobs' in data && <JobList data={data} page={setPage} detail={openTask} />}
    {data && 'status' in data && <JobDetails job={data} />}
    {pool && monitor && <>
      <div className="inspection-line inspection-summary">
        <strong>{monitor.running ? '执行中' : monitor.enabled ? '已启用' : '未启用'}</strong>
        <span>上次检查 {time(monitor.lastCheckAt)}</span>
        <span>下次计划 {monitor.enabled ? time(monitor.nextCheckAt) : '无'}</span>
        {!!selected.size && <label><input type="checkbox" checked={onlySelected} onChange={e => filter(e.target.checked)} /> 仅看已选（{selected.size}）</label>}
      </div>
      {(!pool.connected || monitor.error) && <div role="alert">
        {!pool.connected ? '助手与账号池连接中断，下方为已有记录。' : '上次巡检未正常完成，请在备用工作台核对。'}
        <button type="button" onClick={() => refresh(n => n + 1)}>{labelText('reconnect', '重新连接')}</button>
      </div>}
      {view === 'quality' && !readOnly && (!pool.quality.inspection ? <p>旧版助手仅支持原有客观题。定时绘图、视觉评分、独立复测和导入核对需要助手扩展。</p>
        : pool.quality.inspection.needsReview ? <p role="alert">策略或评分服务已变化，新增检测与处置暂停。请核对设置。</p>
        : !pool.quality.inspection.initialized ? <p>请在设置中确认范围并启用增强规则。当前沿用原助手策略。</p>
        : pool.quality.inspection.scopeChanged ? <p>新成员尚未加入检测，请在设置中重新确认范围。</p> : null)}
      {view === 'quality' && settings && !readOnly && <SettingsForm quality={pool.quality}
        done={() => { showSettings(false); refresh(n => n + 1); }} />}
      <div className="inspection-records">
        {!monitor.records.some(match) && <p>暂无匹配的巡检记录</p>}
        {view === 'quality'
          ? <QualityRecords rows={pool.quality.records.filter(match)} label={label} quality={pool.quality} refresh={() => refresh(n => n + 1)} />
          : <AuthRecords rows={pool.auth.records.filter(match)} label={label} detail={openTask}
              pool={pool} refresh={() => refresh(n => n + 1)} authorize={id => {
                const account = index.get(id);
                if (account) authorize(account.id);
              }} />}
      </div>
    </>}
    <footer>官方基线 {build.baseline} · 增强版 {build.version} {build.commit.slice(0, 8)} · {readOnly
      ? updates[data?.updateState ?? ''] ?? '个人更新由本机启动器管理'
      : build.channel === 'full-v1' ? <>个人完整版 · <InspectionUpdateStatus passive /></>
      : build.signed ? '更新状态见应用设置' : '未签名测试版，自动更新已关闭'}</footer>
  </section>;
}

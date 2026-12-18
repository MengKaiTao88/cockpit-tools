import { labelText } from './labels';
import { Component, useEffect, useLayoutEffect, useRef, useMemo, useState, type ReactNode } from 'react';
import { ExternalLink, Settings2, X } from 'lucide-react';
import { watch, type Query, type Jobs, type Job, type Pool, type View } from './inspection';
import { accountKey, openWorkbench, request } from './service';
import { AccountHistory, PatrolList } from './Patrol';
import { SummaryFilters, SummaryProvider, type Overview } from './Overview';
import { Drawer } from './Drawer';
import { JobDetails, JobList, type JobFilter, time } from './Records';
import { SettingsForm } from './SettingsForm';
import { SmsPanel } from './SmsPanel';
import build from './build.json';
import { InspectionUpdateStatus } from './InspectionUpdateStatus';

type Props = {
  children?: ReactNode; overview: Overview; active?: boolean;
  direct?: string;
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
  const [direct, show] = useState<{ key: string; mode: 'quality' | 'auth' }>();
  useEffect(() => { if (props.active === false || props.view) show(undefined); }, [props.active, props.view]);
  const host = useRef<HTMLDivElement>(null);
  const active = !!props.view;
  useLayoutEffect(() => {
    if (!active || !host.current) return;
    const origin = document.activeElement;
    const positions = new Map<HTMLElement, number>();
    for (let node = host.current.parentElement; node; node = node.parentElement) {
      if (node.scrollTop) positions.set(node, node.scrollTop);
    }
    host.current.hidden = true;
    const back = document.querySelector<HTMLElement>('#codex-inspection .inspection-back');
    back?.focus({ preventScroll: true });
    back?.scrollIntoView({ block: 'nearest' });
    return () => {
      if (host.current) host.current.hidden = false;
      if (origin instanceof HTMLElement && origin.isConnected) origin.focus({ preventScroll: true });
      positions.forEach((top, node) => { node.scrollTop = top; });
    };
  }, [active]);
  return <>
    <div ref={host} className="inspection-original">
      <SummaryFilters overview={props.overview} />
      <SummaryProvider value={{items: props.overview.items, open: show}}>{props.children}</SummaryProvider>
    </div>
    {!active && direct && props.active !== false && <PanelBoundary close={() => show(undefined)}>
      <PanelContent {...props} view={direct.mode} direct={direct.key}
        change={() => { show(undefined); props.overview.refresh(); }} />
    </PanelBoundary>}
    {active && <PanelBoundary close={() => props.change(null)}>
      <PanelContent {...props} change={next => {
        if (!next) props.overview.refresh();
        props.change(next);
      }} />
    </PanelBoundary>}
  </>;
}

function PanelContent({ view, change, accounts, selected, authorize, direct }: Props) {
  const panel = useRef<HTMLElement>(null);
  const taskOrigin = useRef<{ top: number; id: string } | null>(null);
  const platformOrigin = useRef<number | null>(null);
  const [choosing, choose] = useState(false);
  const [historyTab, switchHistory] = useState<'auth' | 'quality'>(view === 'auth' ? 'auth' : 'quality');
  const [history, openHistory] = useState<string | undefined>(direct);
  const focusRow = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!history && focusRow.current) {
      focusRow.current.focus({ preventScroll: true });
      focusRow.current = null;
    }
  }, [history]);
  const [search, updateSearch] = useState('');
  const [jobFilter, selectJobFilter] = useState<JobFilter>('all');
  const [jobSearch, searchJobs] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<{ id: string; from: View }>();
  const [revision, refresh] = useState(0);
  const [settings, showSettings] = useState(false);
  const [record, showRecord] = useState(false);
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
  useLayoutEffect(() => {
    const node = panel.current;
    if (sms || !snapshot?.data || !node) return;
    if (platformOrigin.current !== null) {
      node.scrollTop = platformOrigin.current;
      platformOrigin.current = null;
      node.querySelector<HTMLElement>('[data-platform]')?.focus({ preventScroll: true });
    }
    if (!task && taskOrigin.current) {
      const { top, id } = taskOrigin.current;
      node.scrollTop = top;
      taskOrigin.current = null;
      const trigger = [...node.querySelectorAll<HTMLElement>('[data-task]')].find(button => button.dataset.task === id);
      trigger?.focus({ preventScroll: true });
    }
  }, [task, sms, snapshot]);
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
  const openTask = (id: string) => {
    taskOrigin.current = { top: panel.current?.scrollTop ?? 0, id };
    if (panel.current) panel.current.scrollTop = 0;
    showRecord(false);
    showSms(false);
    setDetail({ id, from: view });
  };
  const navigate = (next: View | null) => {
    setDetail(undefined);
    showSettings(false);
    choose(false);
    openHistory(direct);
    showSms(false);
    change(next);
  };
  const extension = pool?.quality.inspection;
  const schedule = pool?.quality.settings;
  const candidates = pool && pool.connected && extension?.initialized && !extension.needsReview && !readOnly
    ? pool.quality.records.filter(r => match(r) && r.canCheck && !r.checking && !r.queued) : [];
  const showHistory = (id: string) => {
    switchHistory(mode);
    openHistory(id);
  };
  const accountHistory = history && pool && <AccountHistory key={history} id={history} mode={historyTab} select={switchHistory} pool={pool} label={label}
    close={() => {
      if (direct) return change(null);
      openHistory(undefined);
      const trigger = [...(panel.current?.querySelectorAll<HTMLElement>('[data-member]') ?? [])].find(b => b.dataset.member === history);
      focusRow.current = trigger ?? null;
    }} detail={openTask} refresh={() => refresh(n => n + 1)}
    authorize={id => {
      const account = index.get(id);
      if (account) { if (direct) change(null); else openHistory(undefined); authorize(account.id); }
    }} />;
  if (direct && !task) return accountHistory || <Drawer title="账号历史" close={() => change(null)}>
    {snapshot?.error ? <p role="alert">{snapshot.error}<button type="button" onClick={() => refresh(n => n+1)}>重新连接</button></p> : '正在读取…'}
  </Drawer>;
  const body = <section ref={panel} className="inspection-panel" id="codex-inspection" aria-label={inPool ? '自动巡检' : '登录任务'}>
    <button className="inspection-back" type="button" onClick={() => navigate(null)}>‹ {labelText('returnHome', '返回账号总览')}</button>
    <header className="inspection-line">
      {sms ? <strong>{labelText('smsPlatform', '接码平台')}</strong> : task ? <button type="button" onClick={() => setDetail(undefined)}>‹ 返回{history ? labelText('recovery', '掉线恢复') : '登录任务'}</button>
        : view === 'jobs' ? <strong>登录任务</strong> : <>
          <button type="button" aria-pressed={view === 'quality'} onClick={() => navigate('quality')}>{labelText('quality', '智力巡检')}</button>
          <button type="button" aria-pressed={view === 'auth'} onClick={() => navigate('auth')}>{labelText('recovery', '掉线恢复')}</button>
        </>}
      <span className="inspection-spacer" />
      {!inPool && data && !readOnly && <button type="button" data-platform aria-expanded={sms} onClick={() => {
        if (!sms && panel.current) {
          platformOrigin.current = panel.current.scrollTop;
          panel.current.scrollTop = 0;
        }
        showSms(!sms);
      }}>
        <Settings2 size={14} />{sms ? (task ? labelText('returnTask', '返回任务详情') : labelText('returnJobs', '返回登录任务')) : labelText('smsPlatform', '接码平台')}
      </button>}
      {inPool && view === 'quality' && candidates.length > 0 &&
        <button type="button" className="inspection-primary" onClick={() => {
          if (candidates.length === 1) showHistory(candidates[0].id);
          else choose(true);
        }}>{labelText('runSingle', '立即巡检')}</button>}
      {inPool && view === 'quality' && pool && !readOnly &&
        <button type="button" aria-expanded={settings} onClick={() => showSettings(!settings)}><Settings2 size={14} />{labelText('settings', '设置')}</button>}
      {view === 'jobs' && !task && data && !readOnly && !sms &&
        <button type="button" title="在原工作台新建，不会自动提交" onClick={() => void openWorkbench().catch(() => setFallbackError(true))}>
          <ExternalLink size={14} />新建任务
        </button>}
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
    {!sms && data && 'jobs' in data && <JobList data={data} page={setPage} detail={openTask}
      filter={jobFilter} select={selectJobFilter} search={jobSearch} update={searchJobs} />}
    {data && 'status' in data && <JobDetails key={data.id} job={data} hidden={sms} sms={record} show={showRecord} />}
    {pool && monitor && <>
      <div className="inspection-line inspection-summary">
        <strong>{monitor.running ? '执行中' : monitor.enabled ? '已启用' : '未启用'}</strong>
        {mode === 'quality' && schedule && <>
          <span>{schedule.scheduleType === 'interval' ? schedule.intervalMinutes + ' 分钟' : schedule.scheduleType === 'daily' ? '每日' : 'Cron'}</span>
          <span>{extension?.policy.mode === 'both' ? '客观题 + 绘图' : extension?.policy.mode === 'drawing' ? '鹈鹕绘图' : '客观题'}</span>
        </>}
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
      {view === 'quality' && settings && !readOnly && <Drawer title={labelText('inspectionSettings', '巡检设置')} close={() => showSettings(false)}>
        <SettingsForm quality={pool.quality}
        done={() => { showSettings(false); refresh(n => n + 1); }} />
      </Drawer>}
      {mode === 'auth' && <p>原助手负责掉线检查与恢复。调整计划请在备用工作台核对。</p>}
      {choosing && <Drawer title="选择一个巡检账号" close={() => choose(false)}>
        <p>请在账号历史中核对范围与预计用量后确认。当前仅支持单账号执行。</p>
        {!candidates.length && <p>没有可检测的账号</p>}
        {candidates.map(r => <button key={r.id} type="button" onClick={() => {
          choose(false); showHistory(r.id);
        }}>{label(r.id)}</button>)}
      </Drawer>}
      <PatrolList pool={pool} mode={mode} match={match} label={label} open={showHistory} search={search} update={updateSearch} />
      {accountHistory}
    </>}
    <footer>官方基线 {build.baseline} · 增强版 {build.version} {build.commit.slice(0, 8)} · {readOnly
      ? updates[data?.updateState ?? ''] ?? '个人更新由本机启动器管理'
      : build.channel === 'full-v1' ? <>个人完整版 · <InspectionUpdateStatus passive /></>
      : build.signed ? '更新状态见应用设置' : '未签名测试版，自动更新已关闭'}</footer>
  </section>;
  return direct ? <Drawer title="任务详情" close={() => sms ? showSms(false) : setDetail(undefined)}>{body}</Drawer> : body;
}

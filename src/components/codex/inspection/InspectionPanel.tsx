import { OrderImport } from './OrderImport';
import { Management } from './Management';
import { Component, useEffect, useState, type ReactNode } from 'react';
import { type Pool, type Jobs, type View } from './inspection';
import { accountKey } from './service';
import { AccountHistory } from './Patrol';
import { SummaryFilters, SummaryProvider, type Overview } from './Overview';
import { Drawer } from './Drawer';
import build from './build.json';
import { InspectionUpdateStatus } from './InspectionUpdateStatus';
import { QualityPage } from './QualityPage';
import { RecoveryPage } from './RecoveryPage';
import { JobPage, JobInspector } from './JobPage';
import { type DirectorySource, useDirectory } from './useDirectory';
import { useSnapshot } from './useSnapshot';
import { Button, Loading, labelFor } from './WorkspaceUI';
import { labelText } from './labels';
import './inspection.css';
import './workspace.css';

type History = { key: string; mode: 'quality' | 'auth' };
type Source = DirectorySource & { authorize: (id: string) => void };
type WorkspaceProps = Source & {
  openTwoFactor?: () => void;
  adding?: boolean;
  oauthAdded?: boolean;
  addAccount?: () => void;
  reloadAccounts?: () => Promise<unknown>;
  view: View;
  change: (view: View | 'overview') => void;
  running?: boolean;
};

// Keep the optional panel outside the failure path of the original account controls.
class PanelBoundary extends Component<{ children: ReactNode; close: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="inspection-panel" id="codex-inspection" role="alert">
        {labelText('unavailable', '增强面板暂时不可用，请收起后重试。')}
        <button type="button" onClick={this.props.close}>
          {labelText('collapse', '收起面板')}
        </button>
      </div>
    );
  }
}

export function InspectionPanel(
  props: Source & { children: ReactNode; overview: Overview; active?: boolean },
) {
  const [direct, show] = useState<History>();
  useEffect(() => {
    if (props.active === false) show(undefined);
  }, [props.active]);
  const close = () => {
    show(undefined);
    props.overview.refresh();
  };
  return (
    <>
      <div className="inspection-original">
        <SummaryFilters overview={props.overview} />
        <SummaryProvider value={{ items: props.overview.items, open: show }}>
          {props.children}
        </SummaryProvider>
      </div>
      {direct && props.active !== false && (
        <PanelBoundary close={close}>
          <DirectHistory source={props} direct={direct} close={close} />
        </PanelBoundary>
      )}
    </>
  );
}

function authorization(source: Source, close: () => void) {
  return async (key: string) => {
    // Only the native dialog receives the local account ID. Never match on a masked name.
    const account = await Promise.all(
      source.accounts.map(async (a) => ((await accountKey(a.id)) === key ? a.id : null)),
    ).then(
      (ids) => ids.find(Boolean),
      () => undefined,
    );
    if (account) {
      close();
      source.authorize(account);
    }
  };
}

function DirectHistory({ source, direct, close }: { source: Source; direct: History; close: () => void }) {
  const [mode, select] = useState(direct.mode);
  const people = useDirectory(source);
  const snapshot = useSnapshot<'pool'>({ kind: 'pool' });
  if (!snapshot.data)
    return (
      <Drawer title={labelText('accountHistory', '账号历史')} close={close}>
        <div className="ci-app">
          <Loading error={snapshot.error} refresh={snapshot.refresh} />
        </div>
      </Drawer>
    );
  return (
    <HistoryDrawer
      pool={snapshot.data}
      id={direct.key}
      mode={mode}
      select={select}
      close={close}
      label={(id) => people?.get(id)?.label ?? labelFor(id)}
      refresh={snapshot.refresh}
      authorize={people?.has(direct.key) ? authorization(source, close) : undefined}
    />
  );
}

function HistoryDrawer(props: Omit<React.ComponentProps<typeof AccountHistory>, 'detail'>) {
  const [task, detail] = useState<string>();
  if (task)
    return (
      <Drawer title="任务详情" close={() => detail(undefined)}>
        <div className="ci-app">
          <Button onClick={() => detail(undefined)}>‹ 返回掉线恢复</Button>
          <JobInspector id={task} readOnly={!!props.pool.readOnly} />
        </div>
      </Drawer>
    );
  return <AccountHistory {...props} detail={detail} />;
}

export function InspectionWorkspace(props: WorkspaceProps) {
  const [linked, link] = useState<{ job: string; account: string }>();
  useEffect(() => {
    if (props.view === 'quality') link(undefined);
  }, [props.view]);
  return (
    <PanelBoundary key={props.view} close={() => props.change('overview')}>
      <div className="ci-app" id="codex-inspection">
        <section className="ci-workspace">
          <Workspace {...props} linked={linked} link={link} />
          <Management source={props} openTwoFactor={props.openTwoFactor} />
        </section>
      </div>
    </PanelBoundary>
  );
}

type LinkProps = {
  linked?: { job: string; account: string };
  link: (v?: { job: string; account: string }) => void;
};
function Workspace(props: WorkspaceProps & LinkProps) {
  if (props.view === 'jobs')
    return (
      <JobPage
        orderButton={
          <OrderImport
            adding={props.adding}
            oauthAdded={props.oauthAdded}
            source={props}
            addAccount={props.addAccount}
            reload={props.reloadAccounts}
          />
        }
        initial={props.linked?.job}
        recovery={() => props.change('auth')}
        status={(data) => <Status data={data} />}
      />
    );
  return <MonitorPage {...props} view={props.view} />;
}

function MonitorPage(props: WorkspaceProps & LinkProps & { view: 'auth' | 'quality' }) {
  const { view } = props;
  const [origin] = useState(props.linked?.account);
  useEffect(() => {
    props.link(undefined);
  }, [props.link]);
  const snapshot = useSnapshot<'pool'>({ kind: 'pool' });
  const people = useDirectory(props);
  const [history, show] = useState<History>();
  const pool = snapshot.data,
    refresh = snapshot.refresh;
  if (!pool || !people) return <Loading error={snapshot.error} refresh={refresh} />;
  const selected = new Set([...people.values()].filter((p) => p.selected).map((p) => p.key));
  const label = (id: string) => people.get(id)?.label ?? labelFor(id);
  const close = () => show(undefined);
  const authorize = authorization(props, close);
  return (
    <>
      {(!pool.connected || pool[view].error) && (
        <div role="alert" className="ci-feedback">
          {!pool.connected
            ? '助手与账号池连接中断，下方为已有记录。'
            : '上次巡检未正常完成，请查看账号历史并刷新。'}
          <Button onClick={refresh}>{labelText('reconnect', '重新连接')}</Button>
        </div>
      )}
      {view === 'quality' ? (
        <QualityPage
          pool={pool}
          people={people}
          refresh={refresh}
          running={props.running}
          selected={selected}
          history={(key) => show({ key, mode: view })}
        />
      ) : (
        <RecoveryPage
          initial={origin}
          openTask={(job, account) => {
            props.link({ job, account });
            props.change('jobs');
          }}
          pool={pool}
          people={people}
          refresh={refresh}
          authorize={authorize}
          history={(key) => show({ key, mode: view })}
        />
      )}
      {history && (
        <HistoryDrawer
          pool={pool}
          id={history.key}
          mode={history.mode}
          select={(mode) => show({ ...history, mode })}
          label={label}
          close={close}
          refresh={refresh}
          authorize={people.has(history.key) ? authorize : undefined}
        />
      )}
      <Status data={pool} />
    </>
  );
}

function Status({ data }: { data: Pool | Jobs }) {
  const updates: Record<string, string> = {
    current: '已是最新版本',
    checking: '正在检查更新',
    staged: '新版本已验签，重启增强版后生效',
    unavailable: '暂时无法检查更新，保留当前版本',
    blocked: '未通过更新校验，保留当前版本',
  };
  return (
    <footer className="ci-status">
      {data.readOnly && <span>个人版 · 本机后台只读。登录和账号变更请在原版操作。</span>}
      <span>
        官方基线 {build.baseline} · 增强版 {build.version} {build.commit.slice(0, 8)} ·{' '}
        {data.readOnly ? (
          (updates[data.updateState ?? ''] ?? '个人更新由本机启动器管理')
        ) : build.channel === 'full-v1' ? (
          <>
            个人完整版 · <InspectionUpdateStatus passive />
          </>
        ) : build.signed ? (
          '更新状态见应用设置'
        ) : (
          '未签名测试版，自动更新已关闭'
        )}
      </span>
    </footer>
  );
}

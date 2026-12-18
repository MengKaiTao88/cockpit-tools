import { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CircleAlert,
  CircleCheck,
  Clock3,
  FileText,
  KeyRound,
  RefreshCw,
  ScanLine,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { Drawer } from './Drawer';
import { AuthActions, reasons, stages, time, type AuthRecord } from './Records';
import type { Pool } from './inspection';
import { type Directory, unknownPerson } from './useDirectory';
import {
  Button,
  Connected,
  Event,
  Header,
  Identity,
  ListHeader,
  Metrics,
  Options,
  Pair,
  QueryField,
  Refresh,
  Row,
  Tag,
  Workbench,
  clock,
  type Tone,
} from './WorkspaceUI';
import { labelText } from './labels';

const filters = [
  ['all', '全部'],
  ['auth', '待授权'],
  ['retry', '重试中'],
  ['import', '导入失败'],
  ['restored', '已恢复'],
  ['paused', '已暂停'],
] as const;
type Filter = (typeof filters)[number][0];
type State = { group: Filter; name: string; tone: Tone; note: string; hint: string };

function state(row: AuthRecord): State {
  const stage = row.stage;
  const stamp = stages[stage] ?? '状态待确认';
  if (stage === 'import_error')
    return {
      group: 'import',
      name: '导入失败',
      tone: 'bad',
      note: row.jobStatus === 'completed' ? '登录已完成，导入未确认' : '交接未完成',
      hint: row.ticket ? '确认后只重试这次导入，无需再次登录。' : '请先核对导入记录和账号池状态。',
    };
  if (['waiting', 'blocked', 'failed', 'exhausted'].includes(stage) || row.canAuthorize)
    return {
      group: 'auth',
      name: '待授权',
      tone: 'warn',
      note: '本人授权后才能恢复',
      hint: row.jobId
        ? '请在原登录流程完成本人验证。已有登录任务，不会重复创建。'
        : stamp + '。请核对账号状态后再继续。',
    };
  if (stage === 'paused' || stage === 'not_in_pool')
    return {
      group: 'paused',
      name: stage === 'paused' ? '已暂停' : '已移出',
      tone: '',
      note: stamp,
      hint: '恢复连接不会自动解除人工暂停或移出状态。',
    };
  if (stage === 'recovered' || stage === 'healthy')
    return {
      group: stage === 'healthy' ? 'all' : 'restored',
      name: stage === 'healthy' ? '连接正常' : '已恢复',
      tone: 'ok',
      note: stamp,
      hint: '账号授权和质量隔离分别记录。成员状态请以账号池为准。',
    };
  if (
    [
      'dispatching',
      'running',
      'syncing',
      'cooldown',
      'deferred',
      'waiting_connection',
      'waiting_pool',
    ].includes(stage)
  )
    return {
      group: 'retry',
      name: ['cooldown', 'deferred', 'waiting_connection'].includes(stage) ? '重试中' : stamp,
      tone: 'blue',
      note: row.nextRetryAt ? '将在 ' + clock(row.nextRetryAt) + ' 重试' : stamp,
      hint: '由本机助手按已有计划处理。刷新状态不会新建登录任务。',
    };
  return { group: 'all', name: stamp, tone: 'warn', note: '恢复状态待核对', hint: '请在原工作台核对状态。' };
}

type Props = {
  pool: Pool;
  people: Directory;
  initial?: string;
  refresh: () => void;
  history: (id: string) => void;
  authorize: (id: string) => void;
  openTask: (id: string, account: string) => void;
};
export function RecoveryPage({ pool, people, initial, refresh, history, authorize, openTask }: Props) {
  const a = pool.auth;
  const [filter, select] = useState<Filter>('all');
  const [query, search] = useState('');
  const [focus, choose] = useState(initial);
  const [dialog, open] = useState<'settings' | 'check'>();
  const rows = a.records.map((row) => ({ row, s: state(row), p: people.get(row.id) ?? unknownPerson(row.id) }));
  const visible = rows.filter(
    ({ row, s, p }) =>
      (filter === 'all' || s.group === filter) &&
      [p.label, p.group, p.plan, reasons[row.reason], s.name]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const active = visible.find((x) => x.row.id === focus) ?? visible[0];
  const count = (key: Filter) => rows.filter((x) => x.s.group === key).length;
  const today = new Date().toDateString();
  const recovered = rows.filter(
    ({ row }) =>
      row.stage === 'recovered' && row.recoveredAt && new Date(row.recoveredAt).toDateString() === today,
  ).length;
  const who = ({ p, s }: (typeof rows)[number]) => (
    <Identity title={p.label} subtitle={p.group || p.plan || '未分组'} tone={s.tone || 'blue'} />
  );
  const reason = (r: AuthRecord) =>
    reasons[r.reason] ?? (r.stage === 'import_error' ? '交接未完成' : (stages[r.stage] ?? '原因待确认'));
  const tag = (s: State) => <Tag tone={s.tone}>{s.name}</Tag>;
  const at = (r: AuthRecord) => clock(r.recoveredAt ?? r.observedAt);
  const canAct = !!(
    active &&
    pool.connected &&
    !pool.readOnly &&
    pool.quality.inspection &&
    (active.row.ticket || (active.row.canAuthorize && !active.row.jobId && people.has(active.row.id)))
  );
  const plan = a.running ? '正在检查连接' : a.enabled ? '按助手计划检查连接' : '定时检查已暂停';
  return (
    <>
      <section className="ci-card ci-panel ci-pad">
        <Header
          icon={RefreshCw}
          title={labelText('recovery', '掉线恢复')}
          badge={<Connected online={pool.connected} />}
        >
          <Button icon={SlidersHorizontal} onClick={() => open('settings')}>
            恢复设置
          </Button>
          <Button icon={ScanLine} kind="primary" onClick={() => open('check')}>
            立即检查
          </Button>
        </Header>
        <p className="ci-desc">
          {plan}。网络异常按计划重试，授权失效需本人确认。上次检查 {clock(a.lastCheckAt)}。
        </p>
        <Metrics
          stats={[
            ['监测账号', rows.length, Users, 'blue'],
            ['待本人授权', count('auth'), KeyRound, 'warn'],
            ['重试或待导入', count('retry') + count('import'), RefreshCw, 'blue'],
            ['今日已恢复', recovered, CircleCheck, 'ok'],
          ]}
        />
      </section>
      <div className="ci-filter">
        <Options
          label="恢复状态"
          options={filters}
          value={filter}
          change={(v) => {
            select(v);
            choose(undefined);
          }}
        />
        <div className="ci-grow" />
        <QueryField title="搜索账号…" value={query} change={search} />
        <Refresh refresh={refresh} />
      </div>
      <div className="ci-split">
        {!active ? (
          <div className="ci-card ci-empty">{rows.length ? '没有匹配的记录' : '暂无掉线记录'}</div>
        ) : (
          <>
            <section className="ci-card ci-list">
              <ListHeader step="异常原因" status="恢复状态" />
              {visible.map((item) => (
                <Row
                  key={item.row.id}
                  active={active === item}
                  name={who(item)}
                  step={reason(item.row)}
                  status={tag(item.s)}
                  at={at(item.row)}
                  select={() => choose(item.row.id)}
                />
              ))}
              <div className="ci-spread ci-foot">
                <span>共 {visible.length} 条记录</span>
                <span>上次检查 {clock(a.lastCheckAt)}</span>
              </div>
            </section>
            <aside key={active.row.id} className="ci-card ci-pad ci-detail">
              <div className="ci-spread">
                <button
                  className="ci-identity-link"
                  type="button"
                  aria-label="账号历史"
                  title="账号历史"
                  onClick={() => history(active.row.id)}
                >
                  {who(active)}
                </button>
                {tag(active.s)}
              </div>
              <hr />
              <div
                className={'ci-note' + (active.s.tone === 'warn' || active.s.tone === 'bad' ? ' ci-warn' : '')}
              >
                <div>{active.s.note}</div>
                {active.s.hint}
              </div>
              <h3 className="ci-sectionTitle">恢复记录</h3>
              <div className="ci-timeline">
                <Event icon={Check} tone="ok" title="检查账号连接" at={clock(a.lastCheckAt)}>
                  已读取本机助手的检测结果。
                </Event>
                <Event
                  icon={active.s.tone === 'ok' ? Check : CircleAlert}
                  tone={active.s.tone}
                  title={reason(active.row)}
                  at={clock(active.row.observedAt)}
                >
                  {stages[active.row.stage] ?? '状态待确认'}
                  {active.row.attempts != null ? ' · 已尝试 ' + active.row.attempts + ' 次' : ''}
                  {!!active.row.nextRetryAt && ' · 冷却至 ' + time(active.row.nextRetryAt)}
                </Event>
                <Event
                  icon={active.s.tone === 'ok' ? Check : Clock3}
                  tone={active.s.tone}
                  title={active.s.name}
                  at={at(active.row)}
                >
                  {active.row.jobId ? '已关联登录任务 ' + active.row.jobId.slice(0, 8) + '。' : active.s.hint}
                  {pool.quality.records.some(
                    (r) => r.id === active.row.id && ['isolated', 'confirming'].includes(r.phase),
                  ) && '质量隔离仍有效。'}
                </Event>
              </div>
              <hr />
              <div className="ci-flex ci-recovery-actions">
                {active.row.jobId && !canAct && (
                  <Button
                    kind="primary"
                    icon={ArrowUpRight}
                    onClick={() => openTask(active.row.jobId!, active.row.id)}
                  >
                    查看登录任务
                  </Button>
                )}
                <AuthActions
                  row={active.row}
                  pool={pool}
                  refresh={refresh}
                  authorize={people.has(active.row.id) ? authorize : undefined}
                />
                {!canAct && !active.row.jobId && (
                  <Button icon={FileText} kind="primary" onClick={() => history(active.row.id)}>
                    {active.s.group === 'retry'
                      ? '查看重试计划'
                      : active.s.group === 'paused'
                        ? '查看暂停记录'
                        : '查看恢复记录'}
                  </Button>
                )}
              </div>
            </aside>
          </>
        )}
      </div>
      {dialog && (
        <Drawer title={dialog === 'settings' ? '恢复设置' : '立即检查'} close={() => open(undefined)}>
          <div className="ci-app">
            <Pair name="检查计划">{plan}</Pair>
            <Pair name="上次检查">{time(a.lastCheckAt)}</Pair>
            <Pair name="下次检查">{a.enabled ? time(a.nextCheckAt) : '无'}</Pair>
            <Pair name="重试上限">{a.maxAttempts ? '最多 ' + a.maxAttempts + ' 次' : '沿用助手设置'}</Pair>
            <Pair name="本人授权">必须由本人完成</Pair>
            <Pair name="人工暂停">保留暂停状态</Pair>
            <hr />
            {dialog === 'check' && (
              <>
                <p>重新读取助手的连接检查结果，不触发登录或导入。主动发起网络检测请使用原工作台。</p>
                <Button
                  kind="primary"
                  onClick={() => {
                    refresh();
                    open(undefined);
                  }}
                >
                  刷新检查结果
                </Button>
              </>
            )}
            {dialog === 'settings' && <p>检查周期和自动恢复策略由原助手管理。</p>}
            {!pool.readOnly && <Workbench title="打开原工作台" />}
          </div>
        </Drawer>
      )}
    </>
  );
}

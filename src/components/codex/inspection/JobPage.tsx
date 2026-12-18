import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Clock3,
  ListChecks,
  LoaderCircle,
  MessageSquareText,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { request } from './service';
import { jobs, time } from './Records';
import { type Job, type Jobs } from './inspection';
import { SmsPanel } from './SmsPanel';
import { Drawer } from './Drawer';
import { useSnapshot } from './useSnapshot';
import {
  Button,
  Connected,
  Event,
  Header,
  Identity,
  ListHeader,
  Loading,
  Metrics,
  Options,
  Pair,
  QueryField,
  Refresh,
  Row,
  Tag,
  clock,
  type Tone,
} from './WorkspaceUI';
import { labelText } from './labels';

const filters = [
  ['all', '全部任务'],
  ['attention', '需处理'],
  ['inProgress', '进行中'],
  ['complete', '已完成'],
] as const;
type Filter = (typeof filters)[number][0];
function category(status: string): Exclude<Filter, 'all'> {
  if (status === 'completed') return 'complete';
  if (['queued', 'starting', 'working', 'finalizing', 'refreshing'].includes(status)) return 'inProgress';
  return 'attention';
}
function display(job: Job) {
  const group = category(job.status);
  const ended = ['canceled', 'failed'].includes(job.status);
  const phone = ['phone', 'phone_otp'].includes(job.status);
  const prompt = ['password', 'email_otp', 'mfa_otp', 'totp_setup_otp', 'reauth_required'].includes(
    job.status,
  );
  const tone: Tone = ended ? 'bad' : group === 'complete' ? 'ok' : group === 'inProgress' ? 'blue' : 'warn';
  const step = phone ? '短信验证' : prompt ? '本人授权' : (jobs[job.status] ?? '待确认');
  const label =
    group === 'complete'
      ? '已完成'
      : group === 'inProgress'
        ? '进行中'
        : ended
          ? step
          : prompt
            ? '待本人确认'
            : '需处理';
  const note = ended
    ? '任务已停止'
    : group === 'complete'
      ? '登录已完成，核对导入状态'
      : phone
        ? job.sms === '等待短信超时'
          ? '短信送达情况未知'
          : '等待短信验证'
        : prompt
          ? '正在等待本人完成授权'
          : step;
  const description =
    job.issue ||
    (ended
      ? '请核对原任务后再操作。'
      : group === 'complete'
        ? '登录与导入分开记录。请在掉线恢复中核对账号池状态。'
        : phone && job.sms === '等待短信超时'
          ? (job.accepted ? '发送请求已受理，' : '') + '等待短信超时。没有读取证据，无法判断是否送达。'
          : phone && job.automation
            ? '助手正在处理短信验证，状态会自动刷新。'
            : phone || prompt
              ? '点「本人授权」打开验证窗口，完成后状态会自动同步。'
              : '已有登录任务，请等待任务更新。');
  return { step, tone, label, note, description, group, ended, phone, prompt };
}
const jobNumber = (job: Job) => job.id.slice(0, 8);
function who(job: Job) {
  const { tone } = display(job);
  return (
    <Identity
      title={job.label.split(' · ')[0]}
      subtitle={
        job.started ? new Date(job.started).toLocaleDateString() + ' ' + clock(job.started) : '发起时间未知'
      }
      tone={tone}
    />
  );
}
function badge(job: Job) {
  const { tone, label } = display(job);
  return <Tag tone={tone}>{label}</Tag>;
}

function SmsRecord({ job }: { job: Job }) {
  const read = job.delivery === '助手已读取';
  const timeout = job.sms === '等待短信超时';
  const warning = timeout || !!job.sms?.match(/异常|失败|未通过/);
  return (
    <>
      <div className="ci-note">
        <Pair name="自动接码">
          {job.automation == null ? '状态未知' : job.automation ? '运行中' : '未运行'}
        </Pair>
        <Pair name="平台">{job.provider || '—'}</Pair>
        <Pair name="订单状态">
          {job.failedCancellations
            ? job.failedCancellations + ' 笔订单取消失败'
            : job.pendingCancellations
              ? '取消待确认'
              : '暂无待核对记录'}
        </Pair>
      </div>
      <h3 className="ci-sectionTitle">短信事件</h3>
      <div className="ci-timeline">
        {job.accepted && (
          <Event icon={Check} title="短信请求已受理" tone="ok">
            平台已接受发送请求。
          </Event>
        )}
        <Event
          icon={warning ? Clock3 : MessageSquareText}
          title={job.sms || '短信状态未知'}
          tone={warning ? 'warn' : ''}
          at={time(job.smsAt)}
        >
          {timeout
            ? '未发现助手读取记录。'
            : job.sms === '暂无接码记录'
              ? '该任务目前没有可核实的短信事件。'
              : undefined}
        </Event>
        {(job.accepted || read || timeout) && (
          <Event
            icon={read ? Check : CircleHelp}
            tone={read ? 'ok' : ''}
            title={read ? '助手已读取' : '送达情况未知'}
            at={time(job.smsAt)}
          >
            {read ? '助手已进入验证码提交流程。' : '无法判定平台是否收到短信。'}
          </Event>
        )}
        {!!job.pendingCancellations && (
          <Event icon={Clock3} tone="warn" title={'正在取消 ' + job.pendingCancellations + ' 笔订单'}>
            请核对平台账单。
          </Event>
        )}
        {!!job.failedCancellations && <div role="alert">订单取消失败，请核对平台账单。</div>}
        {job.issue && <p role="alert">{job.issue}</p>}
      </div>
    </>
  );
}

function Progress({ job }: { job: Job }) {
  const { group, note, description, tone, step } = display(job);
  return (
    <>
      <div className={'ci-note' + (tone === 'warn' || tone === 'bad' ? ' ci-warn' : '')}>
        <div>{note}</div>
        {description}
      </div>
      <h3 className="ci-sectionTitle">任务时间线</h3>
      <div className="ci-timeline">
        <Event icon={Check} tone="ok" title="已创建任务" at={time(job.started)}>
          任务编号 {jobNumber(job)}
          {job.attempt != null ? ' · 第 ' + job.attempt + ' 次尝试' : ''}
        </Event>
        <Event icon={tone === 'ok' ? Check : Clock3} tone={tone} title={step} at={time(job.updated)}>
          {job.sms === '等待短信超时'
            ? '等待短信超时，查看接码记录。'
            : (jobs[job.status] ?? '等待任务更新。')}
        </Event>
        <Event icon={RefreshCw} title="同步到账号池" at="—">
          {group === 'complete' ? '请核对导入结果。' : '完成登录后核对导入状态。'}
        </Event>
      </div>
    </>
  );
}

type InspectorProps = {
  id: string;
  readOnly: boolean;
  sms?: boolean;
  show?: (sms: boolean) => void;
  platform?: () => void;
  recovery?: () => void;
  back?: () => void;
};
export function JobInspector({ id, readOnly, sms, show, platform, recovery, back }: InspectorProps) {
  const [ownRecord, set] = useState(false);
  const [more, open] = useState(false);
  const record = sms ?? ownRecord,
    tab = show ?? set;
  const snapshot = useSnapshot<'detail'>({ kind: 'detail', id });
  const job = snapshot.data;
  if (!job || job.id !== id)
    return (
      <aside className="ci-card ci-pad ci-detail">
        <Loading error={job ? '任务编号不匹配，请重新读取。' : snapshot.error} refresh={snapshot.refresh} />
        {back && (
          <Button icon={ChevronLeft} onClick={back}>
            返回掉线恢复
          </Button>
        )}
      </aside>
    );
  const info = display(job);
  const writable = !job.readOnly && !readOnly;
  return (
    <aside className="ci-card ci-pad ci-detail">
      <div className="ci-spread">
        <button
          className="ci-identity-link"
          type="button"
          aria-label="查看详情"
          title="查看详情"
          onClick={() => open(true)}
        >
          {who(job)}
        </button>
        {badge(job)}
      </div>
      <Options
        label="任务详情"
        options={[
          ['progress', labelText('progress', '任务进度')],
          ['sms', labelText('smsRecord', '接码记录')],
        ]}
        value={record ? 'sms' : 'progress'}
        change={(v) => tab(v === 'sms')}
      />
      {record ? <SmsRecord job={job} /> : <Progress job={job} />}
      <hr />
      <div className="ci-flex">
        {record && writable && platform ? (
          <Button kind="primary" icon={MessageSquareText} onClick={platform}>
            查看接码平台
          </Button>
        ) : !record && info.phone ? (
          <Button kind="primary" icon={ArrowUpRight} onClick={() => tab(true)}>
            查看接码记录
          </Button>
        ) : !record && info.group === 'complete' && recovery ? (
          <Button icon={ArrowUpRight} kind="primary" onClick={recovery}>
            核对掉线恢复
          </Button>
        ) : (
          <Button icon={ArrowUpRight} kind="primary" onClick={() => open(true)}>
            查看详情
          </Button>
        )}
        {back && (
          <Button icon={ChevronLeft} onClick={back}>
            返回掉线恢复
          </Button>
        )}
      </div>
      {writable && job.updated && (info.prompt || info.phone || info.group === 'inProgress') ? (
        <TaskControls
          job={job}
          updated={job.updated}
          canVerify={(info.prompt || info.phone) && job.status !== 'totp_setup_otp'}
          refresh={snapshot.refresh}
        />
      ) : null}
      {more && (
        <Drawer title="事件详情" close={() => open(false)}>
          <div className="ci-app">
            {who(job)}
            <hr />
            <Pair name="发起时间">{time(job.started)}</Pair>
            <Pair name="最后活动">{time(job.updated)}</Pair>
            <Pair name="当前状态">{jobs[job.status] ?? '待确认'}</Pair>
            <Pair name="处理步骤">{info.step}</Pair>
            <p>{info.description}</p>
          </div>
        </Drawer>
      )}
    </aside>
  );
}

export function JobPage({
  initial,
  recovery,
  status,
}: {
  initial?: string;
  recovery: () => void;
  status: (data: Jobs) => ReactNode;
}) {
  const [creating, create] = useState(false);
  const [page, setPage] = useState(1);
  const [focus, choose] = useState(initial);
  const [linked, setLinked] = useState(!!initial);
  const [filter, select] = useState<Filter>('all');
  const [query, search] = useState('');
  const [sms, show] = useState<string>();
  const [platform, toggle] = useState(false);
  const snapshot = useSnapshot<'jobs'>({ kind: 'jobs', page });
  const data = snapshot.data;
  const restore = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!platform && restore.current) {
      root.current
        ?.querySelector<HTMLElement>('.ci-panel [aria-expanded="false"]')
        ?.focus({ preventScroll: true });
      restore.current = false;
    }
  }, [platform]);
  if (!data) return <Loading error={snapshot.error} refresh={snapshot.refresh} />;
  const { jobs: rows, readOnly } = data;
  const visible = rows.filter(
    (job) =>
      (filter === 'all' || category(job.status) === filter) &&
      [job.id, job.label, display(job).step].join(' ').toLowerCase().includes(query.toLowerCase().trim()),
  );
  const selected = focus;
  const count = (key: Filter) => rows.filter((j) => category(j.status) === key).length;
  const reset = () => {
    setLinked(false);
    choose(undefined);
    show(undefined);
  };
  const move = (n: number) => {
    reset();
    setPage(n);
  };
  const openPlatform = () => {
    reset();
    restore.current = true;
    toggle(true);
  };
  const close = () => toggle(false);
  const switchTo = (id: string) => {
    select('all');
    search('');
    choose(id);
    setLinked(false);
    show(id);
    close();
  };
  const paged = data.pages > 1;
  const newest = rows.reduce((max, j) => Math.max(max, j.updated ?? 0), 0);
  if (platform && !readOnly)
    return (
      <>
        <SmsPanel back={close} jobs={rows} detail={switchTo} />
        {status(data)}
      </>
    );
  return (
    <>
      <div ref={root}>
        <section className="ci-card ci-panel ci-pad">
          <Header icon={ListChecks} title={labelText('jobs', '登录任务')} badge={<Connected workbench />}>
            {!readOnly && (
              <>
                <Button icon={MessageSquareText} aria-expanded={false} onClick={openPlatform}>
                  {labelText('smsPlatform', '接码平台')}
                </Button>
                <Button icon={Plus} kind="primary" onClick={() => create(true)}>
                  新建任务
                </Button>
              </>
            )}
          </Header>
          <p className="ci-desc">
            查看授权、短信验证和导入进度。只显示脱敏账号，验证由本人完成。
            {data.total != null && '共 ' + data.total + ' 条登录任务。'}
            {paged && '统计、分类和搜索仅限本页。'}
          </p>
          <Metrics
            stats={[
              [paged ? '本页任务' : '全部任务', rows.length, ListChecks, 'blue'],
              ['需处理', count('attention'), CircleAlert, 'warn'],
              ['进行中', count('inProgress'), LoaderCircle, 'blue'],
              ['已完成', count('complete'), CircleCheck, 'ok'],
            ]}
          />
        </section>
        <div className="ci-filter">
          <Options
            label="任务分类"
            options={filters}
            value={filter}
            change={(v) => {
              select(v);
              reset();
            }}
          />
          <div className="ci-grow" />
          <QueryField
            title="搜索账号、任务号…"
            value={query}
            change={(v) => {
              search(v);
              reset();
            }}
          />
          <Refresh refresh={snapshot.refresh} />
        </div>
        {creating && !readOnly && (
          <Drawer title="新建登录任务" close={() => create(false)}>
            <NewJob
              done={(id) => {
                create(false);
                reset();
                choose(id);
                setLinked(true);
                snapshot.refresh();
              }}
            />
          </Drawer>
        )}
        {linked && focus && !visible.some((j) => j.id === focus) && (
          <div className="ci-feedback">
            关联任务不在本页，详情已单独打开。<Button onClick={reset}>返回本页</Button>
          </div>
        )}
        <div className="ci-split">
          {visible.length || paged ? (
            <section className="ci-card ci-list">
              <ListHeader step="当前步骤" status="任务状态" />
              {visible.map((job) => (
                <Row
                  key={job.id}
                  title={'查看任务 · ' + job.label}
                  name={who(job)}
                  active={selected === job.id}
                  step={
                    <>
                      {display(job).step}
                      <small style={{ display: 'block' }}>{jobNumber(job)}</small>
                    </>
                  }
                  status={badge(job)}
                  at={time(job.updated)}
                  select={() => {
                    choose(job.id);
                    show(undefined);
                    setLinked(false);
                  }}
                />
              ))}
              {!visible.length && <div className="ci-empty">暂无匹配的任务</div>}
              <div className="ci-spread ci-foot">
                <span>
                  {paged ? '本页匹配' : '共'} {visible.length} 条记录
                </span>
                {paged ? (
                  <div className="ci-flex">
                    <Button icon={ChevronLeft} disabled={data.page <= 1} onClick={() => move(data.page - 1)}>
                      上一页
                    </Button>
                    <span>
                      {data.page} / {data.pages}
                    </span>
                    <Button disabled={data.page >= data.pages} onClick={() => move(data.page + 1)}>
                      下一页
                      <ChevronRight />
                    </Button>
                  </div>
                ) : (
                  <span>更新于 {clock(newest)}</span>
                )}
              </div>
            </section>
          ) : (
            <div className="ci-card ci-empty">{rows.length ? '暂无匹配的任务' : '暂无登录任务'}</div>
          )}
          {selected && (
            <Drawer title="任务详情" close={reset}>
              <div className="ci-app">
                <JobInspector
                  key={selected}
                  id={selected}
                  readOnly={!!readOnly}
                  sms={sms === selected}
                  show={(v) => show(v ? selected : undefined)}
                  platform={openPlatform}
                  recovery={recovery}
                  back={linked && initial === selected ? recovery : undefined}
                />
              </div>
            </Drawer>
          )}
        </div>
      </div>
      {status(data)}
    </>
  );
}

// Keep the desktop bridge's address subset. Reject ambiguous input instead of guessing.
function validAddress(value: string) {
  return value.length <= 254 && /^[a-z0-9._+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value);
}

function pastedAddress(text: string) {
  if (text.length > 8192 || text.indexOf('@') !== text.lastIndexOf('@')) return '';
  const parts = text.split(/----|[\s<>,;:，；：|]+/);
  return parts.find(validAddress) ?? '';
}

function NewJob({ done }: { done: (id: string) => void }) {
  const [email, set] = useState(''),
    [busy, wait] = useState(false),
    [error, warn] = useState('');
  const lock = useRef(false);
  const [pasteHint, hint] = useState('');
  const valid = validAddress(email.trim());
  async function submit() {
    if (!valid || lock.current) return;
    lock.current = true;
    wait(true);
    try {
      const job = await request<Job>({ kind: 'createJob', email: email.trim(), confirmed: true });
      done(job.id);
    } catch {
      warn('创建结果未确认，请关闭并刷新列表核对，避免重复创建。');
      wait(false);
    }
  }
  return (
    <div className="ci-app">
      <fieldset className="ci-fields" disabled={busy || !!error}>
        <label>
          本人邮箱
          <input
            type="email"
            autoComplete="off"
            value={email}
            onPaste={(e) => {
              e.preventDefault();
              const value = pastedAddress(e.clipboardData.getData('text/plain'));
              set(value);
              hint(
                value
                  ? '已识别一个邮箱。只使用邮箱，其余内容已忽略。'
                  : '请只粘贴一个本人邮箱，多个地址不会自动创建任务。',
              );
            }}
            onChange={(e) => {
              set(e.target.value);
              hint('');
            }}
            maxLength={254}
          />
        </label>
      </fieldset>
      {pasteHint && <p role="status">{pasteHint}</p>}
      <p>
        仅创建一个本人任务。已有任务会直接打开，不修改登录资料。新任务将开始登录，可能按已有设置发送短信或产生费用。
      </p>
      <Button kind="primary" disabled={!valid || busy || !!error} onClick={() => void submit()}>
        确认创建本人任务
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
function TaskControls({
  job,
  updated,
  canVerify,
  refresh,
}: {
  job: Job;
  updated: number;
  canVerify: boolean;
  refresh: () => void;
}) {
  const [plan, choose] = useState<{ action: 'browser' | 'cancel'; updated: number }>();
  const [busy, wait] = useState(false),
    [message, report] = useState('');
  const sent = useRef(false);
  async function run() {
    if (sent.current || !plan || plan.updated !== updated) return;
    sent.current = true;
    wait(true);
    try {
      await request<Job>({ kind: 'jobAction', id: job.id, action: plan.action, updated, confirmed: true });
      report(
        plan.action === 'browser' ? '已请求本人验证，请在验证窗口内完成。' : '已请求取消，请核对任务状态。',
      );
    } catch {
      report('任务可能已变化，请刷新核对。不会自动重试。');
    } finally {
      wait(false);
      choose(undefined);
      refresh();
    }
  }
  return (
    <div className="ci-feedback">
      {message ? (
        <span role="status">{message}</span>
      ) : plan ? (
        <>
          <p>
            {plan.updated !== updated
              ? '任务已变化，请返回重新核对。'
              : plan.action === 'browser'
                ? '将中断当前步骤并打开本人验证窗口。请在官方授权页完成验证，可能产生短信费用。'
                : '确认停止这一个登录任务？已有费用不会撤销。'}
          </p>
          <Button disabled={busy || plan.updated !== updated} onClick={() => void run()}>
            确认继续
          </Button>
          <Button disabled={busy} onClick={() => choose(undefined)}>
            返回
          </Button>
        </>
      ) : (
        <div className="ci-flex">
          {canVerify && (
            <Button kind="primary" onClick={() => choose({ action: 'browser', updated })}>
              本人授权
            </Button>
          )}
          <Button kind="danger" onClick={() => choose({ action: 'cancel', updated })}>
            取消任务
          </Button>
        </div>
      )}
    </div>
  );
}

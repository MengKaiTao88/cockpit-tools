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
  Workbench,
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
  const prompt = ['password', 'email_otp', 'mfa_otp', 'totp_setup_otp', 'reauth_required'].includes(job.status);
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
              ? '在原登录窗口完成授权后，任务会继续同步。'
              : '已有登录任务，请等待工作台更新。');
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
          at={clock(job.smsAt)}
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
            at={clock(job.smsAt)}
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
        <Event icon={Check} tone="ok" title="已创建任务" at={clock(job.started)}>
          任务编号 {jobNumber(job)}
          {job.attempt != null ? ' · 第 ' + job.attempt + ' 次尝试' : ''}
        </Event>
        <Event icon={tone === 'ok' ? Check : Clock3} tone={tone} title={step} at={clock(job.updated)}>
          {job.sms === '等待短信超时' ? '等待短信超时，查看接码记录。' : (jobs[job.status] ?? '等待任务更新。')}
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
        ) : !record && info.prompt && writable ? (
          <Workbench title="继续本人授权" primary />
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
            {writable && <Workbench title="打开原工作台" />}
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
  const selected = linked && focus ? focus : (visible.find((x) => x.id === focus) ?? visible[0])?.id;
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
                <Workbench title="新建任务" icon={Plus} primary />
              </>
            )}
          </Header>
          <p className="ci-desc">
            查看授权、短信验证和导入进度。只显示脱敏账号，验证由本人完成。
            {paged && '统计、分类和搜索仅限本页。'}
          </p>
          <Metrics
            stats={[
              ['全部任务', rows.length, ListChecks, 'blue'],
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
                  name={who(job)}
                  active={selected === job.id}
                  step={
                    <>
                      {display(job).step}
                      <small style={{ display: 'block' }}>{jobNumber(job)}</small>
                    </>
                  }
                  status={badge(job)}
                  at={clock(job.updated)}
                  select={() => {
                    choose(job.id);
                    show(undefined);
                    setLinked(false);
                  }}
                />
              ))}
              {!visible.length && <div className="ci-empty">暂无匹配的任务</div>}
              <div className="ci-spread ci-foot">
                <span>共 {visible.length} 条记录</span>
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
            <JobInspector
              key={selected}
              id={selected}
              readOnly={!!readOnly}
              sms={sms === selected}
              show={(v) => show(v ? selected : undefined)}
              platform={openPlatform}
              recovery={recovery}
              back={linked ? recovery : undefined}
            />
          )}
        </div>
      </div>
      {status(data)}
    </>
  );
}

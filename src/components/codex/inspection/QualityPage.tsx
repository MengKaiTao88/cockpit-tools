import { useEffect, useMemo, useRef, useState } from 'react';
import { CircleCheck, Clock3, Folder, ImageOff, LoaderCircle, TriangleAlert, UserMinus } from 'lucide-react';
import {
  cardHistory,
  checkScope,
  checkTargets,
  conclusion,
  qualityState,
  roundVerdict,
  verdict,
  type Member,
  type Pool,
  type Round,
  type Verdict,
} from './inspection';
import { evidence, Preview, score, RunMetrics } from './Evidence';
import { Drawer } from './Drawer';
import { QualitySettings } from './QualitySettings';
import { estimate } from './PolicyFields';
import { request } from './service';
import { type Directory, type Person, unknownPerson } from './useDirectory';
import { Button, Options, QueryField, clock, Tag, type Tone } from './WorkspaceUI';
import { labelText } from './labels';

const tones: Record<Verdict, Tone> = {
  normal: 'ok',
  low: 'bad',
  missing: '',
  testing: 'blue',
  unscored: '',
  failed: 'warn',
};
const names: Record<Verdict, string> = {
  normal: '正常',
  low: '待复测',
  missing: '未测试',
  testing: '测试中',
  unscored: '已出图 · 未评分',
  failed: '失败',
};
const filters = [
  ['all', '全部'],
  ['low', '降智'],
  ['normal', '正常'],
  ['testing', '测试中'],
  ['unscored', '未评分'],
  ['missing', '未测试'],
  ['failed', '失败'],
] as const;
type Filter = (typeof filters)[number][0];

function Badge({ status, round }: { status: Verdict; round?: Round }) {
  const v = round?.visual?.reason === 'scored' ? round.visual.score : undefined;
  return (
    <Tag tone={tones[status]}>
      {names[status]}
      {v != null && v >= 0 && v <= 10 && status !== 'failed' && ' ' + v + '/10'}
    </Tag>
  );
}
function RunningTime({ start }: { start: number }) {
  const [now, update] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => update(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <>{clock(start)} 开始 · 已用 {Math.max(0, Math.floor((now - start) / 1000))} 秒</>;
}
function EvidenceCard({
  id,
  round,
  prior = false,
  incomparable = false,
  threshold,
  checking = false,
  started,
  queued,
  skipped,
}: {
  id: string;
  round?: Round;
  prior?: boolean;
  incomparable?: boolean;
  threshold: number;
  checking?: boolean;
  started?: number | null;
  queued?: boolean;
  skipped?: string;
}) {
  const v = round?.visual;
  const status = checking ? 'testing' : roundVerdict(round, threshold);
  const failed = status === 'failed';
  const Icon = checking ? LoaderCircle : failed ? TriangleAlert : ImageOff;
  const note =
    round?.mode === 'objective' ? '本轮仅客观题' : queued ? '等待执行' : checking ? '正在检测…' : failed ? '无 SVG' : '暂无题图';
  const elapsed =
    round?.startedAt && round.at >= round.startedAt ? Math.round((round.at - round.startedAt) / 1000) : null;
  const reason = v?.findings
    ?.map((code) => evidence[code])
    .filter(Boolean)
    .join('、');
  return (
    <div className="ci-evidence">
      <div className="ci-spread">
        <span className="ci-mut">{prior ? '上一次' : skipped ? '历史结果' : '最近一次'}</span>
        {incomparable ? <Tag>无可比记录</Tag> : <Badge status={status} round={round} />}
      </div>
      {round?.runId && v?.hasImage ? (
        <Preview key={id + round.runId} id={id} round={round} card />
      ) : (
        <div className="ci-picture ci-missing">
          <Icon strokeWidth={1.85} />
          {note}
        </div>
      )}
      <small title={round ? new Date(round.at).toLocaleString() : undefined}>
        {round ? new Date(round.at).toLocaleString() : checking && started ? <RunningTime start={started} />
          : queued ? '排队中' : checking ? '检测中' : '—'}
        {elapsed != null ? ' · ' + elapsed + ' 秒' : ''}
      </small>
      {round && <RunMetrics round={round} />}
      <p className={failed ? 'ci-bad' : ''}>
        {round
          ? reason || (v && v.score == null ? score(v) : conclusion(round))
          : incomparable ? '检测条件不同，可在账号历史查看'
          : checking
            ? '等待本轮结果'
            : prior
              ? '暂无上一轮可比记录'
              : '暂无本轮记录'}
      </p>
    </div>
  );
}
function due(row: Member | undefined, enabled: boolean) {
  if (!row) return '无巡检记录';
  if (row.checking || row.queued) return qualityState(row);
  if (row.scheduled && row.nextDueAt) {
    const minutes = Math.ceil((row.nextDueAt - Date.now()) / 60000);
    if (minutes <= 0) return row.inspectionStatus === 'retest' ? '等待复测' : '等待巡检';
    const when = minutes <= 1440 ? minutes + ' 分钟后' : new Date(row.nextDueAt).toLocaleString() + ' ';
    return when + (row.inspectionStatus === 'retest' ? '复测' : '');
  }
  if (row.phase !== 'active' || row.inspectionStatus === 'review') return qualityState(row);
  if (!enabled) return '定时巡检暂停';
  return row.lastCheckedAt ? '上次检查 ' + clock(row.lastCheckedAt) : qualityState(row);
}

export function QualityPage({
  pool,
  people,
  running,
  refresh,
  history,
  selected,
}: {
  pool: Pool;
  people: Directory;
  running?: boolean;
  refresh: () => void;
  history: (id: string) => void;
  selected?: ReadonlySet<string>;
}) {
  const quality = pool.quality,
    ext = quality.inspection,
    threshold = ext?.policy.threshold ?? 0;
  const [filter, select] = useState<Filter>('all');
  type Bucket = 'in' | 'out' | 'unknown' | 'history';
  const [group, groupBy] = useState<Bucket>();
  const [query, search] = useState('');
  const [onlySelected, limit] = useState(false);
  const [dialog, open] = useState<'batch' | 'stop' | 'clear'>();
  const [progress, report] = useState('');
  const [busy, setBusy] = useState(false);
  const [hidden, hide] = useState(new Map<string, string>());
  const [plan, planBatch] = useState<{ version?: string; targets: Member[]; skipped: Map<string, string> }>({ targets: [], skipped: new Map() });
  const [excluded, setExcluded] = useState(new Map<string, string>());
  const pending = useRef<AbortController | undefined>(undefined);
  useEffect(
    () => () => {
      pending.current?.abort();
    },
    [],
  );
  const rows = useMemo(() => {
    const records = new Map(quality.records.map((r) => [r.id, r]));
    const cards: { person: Person; row?: Member; status: Verdict }[] = [];
    const append = (person: Person) => {
      const row = records.get(person.key);
      cards.push({ person, row, status: row ? verdict(row, threshold) : 'missing' });
    };
    people.forEach(append);
    for (const [id] of records) if (!people.has(id)) append(unknownPerson(id));
    return cards;
  }, [people, quality.records, threshold]);
  const inApi = rows.filter((r) => r.person.inApi === true).length;
  const outside = rows.filter((r) => r.person.inApi === false).length;
  const unmatched = rows.filter((r) => !people.has(r.person.key)).length;
  const unknown = people.size - inApi - outside;
  const buckets: [Bucket, React.ReactNode][] = [
    [
      'in',
      <>
        <CircleCheck />
        API 内账号 ({inApi})
      </>,
    ],
    [
      'out',
      <>
        <UserMinus />非 API 内 ({outside})
      </>,
    ],
  ];
  if (unknown) buckets.push(['unknown', '归属未知 (' + unknown + ')']);
  if (unmatched) buckets.push(['history', '未匹配历史 (' + unmatched + ')']);
  const chosen =
    group && buckets.some(([key]) => key === group)
      ? group
      : inApi
        ? 'in'
        : outside
          ? 'out'
          : unknown
            ? 'unknown'
            : unmatched
              ? 'history'
              : 'in';
  const visible = rows.filter(
    ({ person: p, status }) =>
      (!people.has(p.key) ? 'history' : p.inApi === true ? 'in' : p.inApi === false ? 'out' : 'unknown') ===
        chosen &&
      (!onlySelected || !selected?.size || selected.has(p.key)) &&
      (filter === 'all' || status === filter) &&
      [p.label, p.group, p.plan].join(' ').toLowerCase().includes(query.toLowerCase().trim()),
  );
  const count = (kind: Verdict) => rows.filter((r) => people.has(r.person.key) && r.status === kind).length;
  const counts: [string, number | string, Tone][] = [
    ['库内 OAuth', people.size, ''],
    ['API 内', inApi, ''],
    ['非 API 内', outside, ''],
    ['最近正常', count('normal'), 'ok'],
    ['疑似降智', count('low'), 'bad'],
    ['检测及排队', count('testing'), 'blue'],
  ];
  const quota = new Map([...people].map(([id, p]) => [id, p.hasQuota]));
  const scope = checkScope(quality.records, quota);
  const targets =
    pool.connected && !pool.readOnly && ext?.initialized && !ext.needsReview
      ? scope.targets
      : [];
  const skipped = new Map<string, string>();
  const included = new Set(targets.map((r) => r.id));
  for (const p of people.values()) {
    if (p.inApi && !included.has(p.key))
      skipped.set(p.key, scope.skipped.get(p.key) ?? '尚未同步巡检成员');
  }
  const matches =
    plan.version === ext?.version &&
    plan.skipped.size === skipped.size &&
    [...plan.skipped].every(([id, reason]) => skipped.get(id) === reason) &&
    plan.targets.length === targets.length &&
    targets.every((r, i) => r.id === plan.targets[i].id && r.lastRunId === plan.targets[i].lastRunId);

  // Freeze the reviewed target list. Reuse the native single-account command and
  // its version guard, never retry an ambiguous write or launch a second schedule.
  const run = async () => {
    if (!ext || !matches || !plan.targets.length || pending.current) return;
    setExcluded(plan.skipped);
    const signal = new AbortController();
    pending.current = signal;
    open(undefined);
    setBusy(true);
    let sent = 0;
    let latest = pool;
    try {
      for (const row of plan.targets) {
        if (signal.signal.aborted) break;
        if (
          !checkTargets(latest.quality.records, quota).some(
            (r) => r.id === row.id && r.lastRunId === row.lastRunId,
          )
        )
          break;
        report('正在提交 ' + (sent + 1) + ' / ' + plan.targets.length);
        const next: Pool = await request<Pool>({
          kind: 'check',
          account: row.id,
          previous: row.lastRunId ?? null,
          version: ext.version,
          confirmed: true,
        });
        sent++;
        if (
          !next.connected ||
          next.readOnly ||
          next.quality.inspection?.needsReview ||
          next.quality.inspection?.version !== ext.version
        )
          break;
        latest = next;
      }
      report(
        '已提交 ' +
          sent +
          ' / ' +
          plan.targets.length +
          ' 个账号。' +
          (sent < plan.targets.length ? '其余已停止，请核对成员和计划。' : '请以助手返回的结果为准。') +
          (plan.skipped.size ? ' 本批跳过 ' + plan.skipped.size + ' 个 API 成员，原因见账号卡片。' : ''),
      );
    } catch {
      report('已确认提交 ' + sent + ' 个账号，当前请求结果待核对。已停止其余请求，不会自动重试。');
    } finally {
      pending.current = undefined;
      setBusy(false);
      refresh();
    }
  };

  return (
    <>
      <QualitySettings
        people={people}
        pool={pool}
        running={running}
        counts={counts}
        refresh={refresh}
        testing={count('testing')}
        busy={busy}
        check={() => {
          planBatch({ version: ext?.version, targets, skipped });
          open('batch');
        }}
        clear={() => open('clear')}
        stop={() => open('stop')}
      />
      {chosen === 'history' && unmatched > 0 && (
        <p className="ci-feedback">有 {unmatched} 条历史记录未匹配当前账号库，不计入库内账号和检测统计。</p>
      )}
      {progress && (
        <div className="ci-feedback" role="status">
          {progress}
        </div>
      )}
      {hidden.size > 0 && (
        <div className="ci-feedback">
          已在本页隐藏旧记录，助手历史和判分依据未改变。
          <button type="button" onClick={() => hide(new Map())}>
            恢复显示
          </button>
        </div>
      )}
      <div className="ci-filter">
        <Options
          label="账号范围"
          value={chosen}
          options={buckets}
          change={(v) => {
            groupBy(v);
            select('all');
            search('');
          }}
        />
        <Options label="检测结果" chips value={filter} options={filters} change={select} />
        <QueryField title="搜索账号、分组…" value={query} change={search} />
        {!!selected?.size && (
          <button
            type="button"
            className={'ci-btn' + (onlySelected ? ' ci-blue' : '')}
            aria-pressed={onlySelected}
            onClick={() => limit(!onlySelected)}
          >
            仅看已选 ({selected.size})
          </button>
        )}
      </div>
      <div className="ci-accounts">
        {visible.map(({ row, person: p, status }) => {
          const cleared =
            row && hidden.has(p.key) && hidden.get(p.key) === String(row.lastRunId ?? row.lastCheckedAt);
          const [last, prior] = row && !cleared ? cardHistory(row) : [];
          return (
            <article
              tabIndex={0}
              role="button"
              className="ci-card ci-account"
              key={p.key}
              aria-label={labelText('accountHistory', '账号历史') + ' · ' + p.label}
              aria-disabled={busy}
              onClick={() => {
                if (!busy) history(p.key);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (!busy) history(p.key);
                }
              }}
            >
              <div className="ci-spread">
                <span className="ci-email">{p.label}</span>
                {p.plan && <span className="ci-tag ci-plan ci-ok">{p.plan}</span>}
              </div>
              <span className="ci-folder">
                <Folder />
                {p.group || '未分组'}
              </span>
              <div className="ci-spread">
                {row && ['review', 'suggested', 'isolated'].includes(row.inspectionStatus ?? '') ? (
                  <Tag tone="warn">{qualityState(row)}</Tag>
                ) : (
                  <Badge status={status} round={last} />
                )}
                <small>{p.quota || '额度未知'}</small>
              </div>
              <span className="ci-due ci-mut">
                <Clock3 />
                {p.hasQuota === false ? '无额度跳过' : due(row, quality.enabled)}
              </span>
              {excluded.has(p.key) && <small className="ci-mut">上批跳过 · {excluded.get(p.key)}</small>}
              <EvidenceCard id={p.key} round={last} threshold={threshold} checking={status === 'testing'}
                started={row?.checkStartedAt} queued={row?.queued} skipped={excluded.get(p.key)} />
              <EvidenceCard id={p.key} round={prior} threshold={threshold} prior
                incomparable={!cleared && !!last && !prior && (row?.history.length ?? 0) > 1} />
            </article>
          );
        })}
        {!visible.length && <div className="ci-card ci-empty">没有匹配的账号</div>}
      </div>
      {dialog === 'batch' && (
        <Drawer title="确认检测范围" close={() => open(undefined)}>
          <p>
            本次按助手的检测范围执行，包含所有确认有额度且可检测的账号，不受当前页筛选影响。已排除额度未知、暂停、未授权和正在检查的成员。
          </p>
          {plan.skipped.size > 0 && (
            <section>
              <strong>本次跳过 {plan.skipped.size} 个 API 成员</strong>
              {[...plan.skipped].map(([id, reason]) => <div key={id}>{people.get(id)?.label} · {reason}</div>)}
            </section>
          )}
          {plan.targets.length && ext ? (
            <>
              <p>{plan.targets.map((t) => people.get(t.id)?.label).join('、')}</p>
              <p>
                {quality.settings.model} / {quality.settings.effort} ·{' '}
                {estimate(
                  ext.policy,
                  quality.settings.bankMode,
                  quality.settings.customCount,
                  plan.targets.length,
                )}
              </p>
              {ext.policy.vision ? <p>合成题图将发送至 {ext.provider}</p>
                : ext.policy.mode !== 'objective' && <p>本次只出图，不调用视觉裁判。如需评分，请返回「保存配置」勾选视觉评分。</p>}
              <p>逐个提交。手动检测不自动隔离。离开页面停止后续提交，不撤回已发出的请求。</p>
              {!matches && <p role="alert">检测范围或策略已变化，请关闭后重新核对。</p>}
              <Button disabled={!matches || busy} onClick={() => void run()}>
                {labelText('confirm', '确认执行')}
              </Button>
            </>
          ) : (
            <p>
              {!ext
                ? '助手扩展未连接，请检查版本。'
                : !ext.targets
                  ? '当前巡检范围没有可用成员，请检查 API 号池、分组、暂停及授权状态。'
                  : !quality.records.some((r) => r.canCheck)
                    ? '当前成员尚未获得检测授权，或正在等待恢复。'
                    : quality.records.some((r) => r.canCheck && (r.queued || r.checking))
                      ? '有任务正在检测或排队，请稍后刷新。'
                      : quality.records.some((r) => r.canCheck && quota.get(r.id) == null)
                        ? '部分可检测成员的额度尚未同步，请在账号总览刷新额度。'
                        : '当前可检测的成员没有剩余额度。'}
            </p>
          )}
          <Button onClick={() => open(undefined)}>{labelText('cancel', '取消')}</Button>
        </Drawer>
      )}
      {dialog === 'stop' && (
        <Drawer title="停止全部" close={() => open(undefined)}>
          <p>
            {busy ? '停止本页尚未发出的全部检测。' : '本页没有待提交的检测。'}
            助手没有中断在途请求的接口。暂停定时巡检请点标题右侧的计划按钮。
          </p>
          {busy && (
            <Button
              onClick={() => {
                pending.current?.abort();
                open(undefined);
              }}
            >
              停止后续提交
            </Button>
          )}
        </Drawer>
      )}
      {dialog === 'clear' && (
        <Drawer title="清空记录" close={() => open(undefined)}>
          <p>
            只清空本页卡片中的历史展示。助手不支持删除历史，检测结果和策略不会改变。离开本页或点击「恢复显示」可重新查看。
          </p>
          <Button
            onClick={() => {
              hide(new Map(quality.records.map((r) => [r.id, String(r.lastRunId ?? r.lastCheckedAt)])));
              open(undefined);
            }}
          >
            仅清空本页
          </Button>
          <Button onClick={() => open(undefined)}>取消</Button>
        </Drawer>
      )}
    </>
  );
}

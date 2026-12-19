export const inspectionTabs = ['quality', 'auth', 'jobs'] as const;
export type View = (typeof inspectionTabs)[number];

export function isInspectionTab(tab: string): tab is View {
  return inspectionTabs.some((id) => id === tab);
}

export type Policy = {
  benchmark?: string;
  mode: 'objective' | 'drawing' | 'both';
  vision: boolean;
  isolate: boolean;
  restore: boolean;
  threshold: number;
  maxRetests: number;
  confirmMinutes: number;
  degradeThreshold: number;
  recoverThreshold: number;
  recoveryMinutes: number;
  questionTimeoutSeconds: number;
};
export type JudgeSource = 'local' | 'preset';
export type Question = {
  id: string;
  enabled: boolean;
  title?: string;
  prompt?: string;
  answer?: string;
  caseSensitive?: boolean;
  matcher?: 'exact' | 'contains';
};
export type Plan = {
  scheduleType: string;
  dailyTime: string;
  cron: string;
  scheduleGroupId: string;
  questions: Question[];
  timezone: string;
  groups: { id: string; label: string }[];
  targets?: number;
};
export type PlanPreview = { targets: number; next: number };
export type Extension = {
  plan?: Plan;
  benchmarks?: string[];
  judge?: { source: JudgeSource; preset: string | null };
  version: string;
  initialized: boolean;
  provider: string | null;
  policy: Policy;
  needsReview: boolean;
  scopeChanged: boolean;
  targets: number;
};
export type Visual = {
  tokens?: number | null;
  durationMs?: number | null;
  reason: string;
  score?: number;
  parts?: number[];
  findings?: string[];
  at: number | null;
  source: string | null;
  hasImage: boolean;
  rubric: string;
};
export type Round = {
  tokens?: number | null;
  probeMs?: number | null;
  bankVersion?: string | null;
  questions?: { benchmark?: string | null; questionRef?: string | null; reason: string; result: string }[];
  runId?: string;
  parent?: string;
  trigger?: 'manual' | 'scheduled' | 'retest' | 'unknown';
  basis?: string;
  bank?: string;
  benchmark?: string | null;
  visual?: Visual;
  mode?: string;
  action?: 'isolate' | 'restore' | 'isolate_pending' | 'restore_pending' | 'unknown';
  startedAt?: number;
  plannedAt?: number;
  result: string;
  reason: string;
  at: number;
  plannedCount: number | null;
  completedCount: number | null;
  passedCount: number | null;
  model: string;
  effort: string;
};
export type Settings = {
  model: string;
  effort: string;
  intervalMinutes: number;
  concurrency: number;
  bankMode: string;
  scheduleType: string;
  actionEnabled: boolean;
  customCount: number;
  recoveryMaxMinutes?: number;
  errorPolicy: string;
  degradeThreshold: number;
  hasHistory: boolean;
};
export type RecoverySettings = {
  intervalSeconds: number;
  cooldownSeconds: number;
  maxAttempts: number;
  requestTimeoutSeconds: number;
  loginTimeoutSeconds: number;
};
type Monitor = {
  enabled: boolean;
  running: boolean;
  lastCheckAt: number | null;
  nextCheckAt: number | null;
  error: boolean;
};
type Personal = { readOnly?: boolean; updateState?: string };
export type Pool = Personal & {
  connected: boolean;
  quality: Monitor & {
    settings: Settings;
    inspection?: Extension;
    records: {
      inspectionStatus?:
        | 'review'
        | 'retest'
        | 'observing'
        | 'recovered'
        | 'suggested'
        | 'isolated'
        | 'ungraded'
        | 'unknown';
      canReconcile?: boolean;
      lastRunId?: string;
      canCheck?: boolean;
      skipReason?: string;
      passStreak?: number;
      id: string;
      phase: string;
      reason: string;
      failStreak: number;
      lastCheckedAt: number | null;
      nextDueAt: number | null;
      checking: boolean;
      checkStartedAt?: number | null;
      queued: boolean;
      scheduled: boolean;
      history: Round[];
    }[];
  };
  auth: Monitor & {
    checkedMembers?: number;
    settings?: RecoverySettings;
    maxAttempts?: number;
    records: {
      attempts?: number;
      startedAt?: number;
      lastLoginAt?: number;
      nextRetryAt?: number;
      recoveredAt?: number;
      ticket?: string;
      jobStatus?: 'completed' | 'failed' | 'canceled' | 'unknown';
      canAuthorize?: boolean;
      id: string;
      stage: string;
      reason: string;
      jobId: string | null;
      observedAt: number | null;
    }[];
  };
};
export type Job = Personal & {
  id: string;
  label: string;
  status: string;
  started: number | null;
  updated: number | null;
  accepted?: boolean;
  smsAt?: number;
  attempt?: number;
  sms?: string;
  delivery?: string;
  issue?: string;
  automation?: boolean | null;
  provider?: string | null;
  smsAcquired?: number | null;
  pendingCancellations?: number | null;
  failedCancellations?: number | null;
};
export type SmsLimits = { cents: number; attempts: number | null };
export type SmsPolicy = {
  balanceRetrySeconds: number;
  memoryFailureLimit: number;
  priceOrder: 'asc' | 'desc';
};
export type SmsSettings = { policy?: SmsPolicy; providers: string[]; limits: SmsLimits };
export type Jobs = Personal & { page: number; pages: number; total?: number; jobs: Job[] };
export type ProviderResult = { saved: boolean; connected?: boolean };
export type Transfers = {
  ready?: boolean;
  rows: { job: string; account?: string | null; status: string; at?: number | null }[];
};
export type Order = {
  id: string;
  shop?: string;
  contact?: string;
  ordered?: string;
  paid?: string;
  shipped?: string;
};
export type OrderResult = { result: 'saved' | 'existing'; version: string };
export type BackendState = {
  state: 'original' | 'merged' | 'pending' | 'complete' | 'current';
  desktop?: string;
  number?: string | null;
  backend?: string | null;
  last?: string | null;
  paused?: boolean;
  scheduled?: boolean;
};
export type Query =
  | { kind: 'backend'; action: 'status' | 'merge' | 'restore' | 'backup'; confirmed: boolean }
  | { kind: 'previewPlan'; version: string; plan: Plan; interval: number }
  | { kind: 'appendOrder'; account: string; order: Order; version: string; confirmed: true }
  | { kind: 'transfers' }
  | { kind: 'createJob'; email: string; confirmed: true }
  | { kind: 'jobAction'; id: string; action: 'browser' | 'cancel'; updated: number; confirmed: true }
  | {
      kind: 'smsProvider';
      provider: string;
      action: 'status' | 'save' | 'delete' | 'test';
      key?: string;
      confirmed: boolean;
    }
  | { kind: 'judge'; source: JudgeSource; model: string; version: string; confirmed: true; test: boolean }
  | {
      kind: 'recovery';
      original: { enabled: boolean; settings: RecoverySettings };
      settings: RecoverySettings;
      enabled: boolean;
      check: boolean;
      confirmed: true;
    }
  | { kind: 'pool' }
  | { kind: 'jobs'; page: number }
  | { kind: 'detail'; id: string }
  | { kind: 'smsSettings' }
  | { kind: 'smsPolicy'; original: SmsPolicy; policy: SmsPolicy; confirmed: true }
  | { kind: 'restrictSms'; original: SmsLimits; limits: SmsLimits; confirmed: true }
  | { kind: 'stopSms'; confirmed: true }
  | { kind: 'check'; account: string; previous: string | null; version: string; confirmed: boolean }
  | { kind: 'authorize'; account: string; version: string; confirmed: boolean }
  | { kind: 'reconcile'; account: string; previous: string; version: string; confirmed: boolean }
  | { kind: 'retryImport'; account: string; ticket: string; version: string; confirmed: boolean }
  | { kind: 'image'; account: string; runId: string }
  | {
      kind: 'configure';
      plan?: Plan;
      policy: Policy;
      version: string;
      enabled: boolean;
      confirmed: boolean;
      edit: Pick<Settings, 'model' | 'effort' | 'intervalMinutes' | 'concurrency' | 'bankMode'>;
    }
  | {
      kind: 'save';
      original: { settings: Settings; enabled: boolean };
      edit: Pick<Settings, 'model' | 'effort' | 'intervalMinutes' | 'concurrency' | 'bankMode'>;
      enabled: boolean;
      confirmed: boolean;
    };

const problems: Record<string, string> = {
  no_objective: '本轮仅绘图',
  account_unavailable: '账号不可用',
  unsupported_account: '账号不支持',
  unsupported_storage: '存储暂不支持',
  unsupported_pool_proxy: '代理配置不支持',
  quota: '额度不足',
  timeout: '请求超时',
  network_error: '网络连接异常',
  auth_required: '授权待确认',
  request_failed: '请求异常',
  matcher_error: '评分不可用',
  rate_limit: '请求限流',
  model_capacity: '模型繁忙',
  stale_result: '配置已变化',
  access_denied: '请求被拒绝',
  model_mismatch: '模型不匹配',
  format_error: '格式异常',
  upstream_error: '上游服务异常',
  cancelled: '检测已停止',
  incomplete: '响应不完整',
  manual_pause: '已手动暂停',
  manual_removed: '已手动移出',
  policy_changed: '策略已变化',
};

function complete(round: Round) {
  return (
    round.plannedCount !== null &&
    round.plannedCount > 0 &&
    round.completedCount === round.plannedCount &&
    round.passedCount !== null &&
    round.passedCount >= 0 &&
    round.passedCount <= round.plannedCount
  );
}
function incorrect(round: Round) {
  return (
    complete(round) &&
    round.result === 'failed' &&
    round.reason === 'wrong_answer' &&
    round.passedCount !== round.plannedCount
  );
}
export function conclusion(round: Round) {
  if (round.reason === 'no_objective') return '本轮仅绘图';
  const count = round.passedCount + '/' + round.plannedCount;
  if (incorrect(round)) return '有题答错 · ' + count;
  if (complete(round) && round.result === 'passed' && round.reason === 'correct' && round.passedCount) {
    return '通过 · ' + count;
  }
  return '未判分 · ' + (problems[round.reason] ?? '无有效结论');
}

const phases: Record<string, string> = {
  isolated: '已隔离',
  confirming: '恢复观察',
  restore_pending: '等待恢复确认',
  remove_pending: '等待隔离确认',
  review: '待人工核对',
  manual_pause: '已手动暂停',
  manual_removed: '已手动移出',
  deleted: '已移除',
};
export function phaseLabel(phase: string, streak: number, last?: Round) {
  if (phase !== 'active') return phases[phase] ?? '状态待确认';
  if (last && incorrect(last)) return streak > 1 ? '待复测' : '初次异常';
  return '监测中';
}
export type Member = Pool['quality']['records'][number];
export function currentRound(row: Member): Round | undefined {
  const last = row.history[row.history.length - 1];
  if (
    !last ||
    row.checking ||
    row.queued ||
    (row.lastCheckedAt && row.lastCheckedAt > last.at) ||
    (row.lastRunId && last.runId !== row.lastRunId)
  )
    return undefined;
  return last;
}

const exclusions: Record<string, string> = {
  authorization: '授权异常，请核对掉线恢复',
  protected: '受保护或已暂停',
  group: '不在巡检分组',
  unconfirmed: '尚未确认加入巡检',
  pending: '上次操作待核对',
  isolated: '已隔离',
};
export function checkScope(records: Member[], quota: ReadonlyMap<string, boolean | undefined>) {
  const count = new Map<string, number>();
  for (const row of records) count.set(row.id, (count.get(row.id) ?? 0) + 1);
  const skipped = new Map<string, string>();
  const targets = records.filter((row) => {
    const reason = count.get(row.id) !== 1 ? '成员记录重复'
      : row.checking ? '正在检测'
      : row.queued ? '已排队'
      : row.canReconcile ? '待人工核对'
      : row.phase !== 'active' ? phases[row.phase] ?? '成员状态待核对'
      : !row.canCheck ? (exclusions[row.skipReason ?? ''] ?? '不在当前可检测范围')
      : quota.get(row.id) == null ? '额度未知'
      : !quota.get(row.id) ? '额度不足'
      : '';
    if (reason) skipped.set(row.id, reason);
    return !reason;
  });
  return { targets, skipped };
}
export function checkTargets(records: Member[], quota: ReadonlyMap<string, boolean | undefined>) {
  return checkScope(records, quota).targets;
}

export function cardHistory(row: Member): [Round | undefined, Round | undefined] {
  const last = currentRound(row);
  if (!last) return [undefined, row.checking || row.queued ? row.history[row.history.length - 1] : undefined];
  const before = row.history
    .slice(0, -1)
    .reverse()
    .find(
      (r) =>
        (last.runId ? r.runId && r.runId !== last.runId : r.at < last.at) &&
        (last.basis
          ? last.basis === r.basis
          : !last.runId && r.model === last.model && r.effort === last.effort) &&
        r.mode === last.mode &&
        (!last.visual || (last.visual.rubric !== 'unknown' && r.visual?.rubric === last.visual.rubric)),
    );
  return [last, before];
}

export type Verdict = 'low' | 'normal' | 'testing' | 'missing' | 'failed' | 'unscored';
export function roundVerdict(round: Round | undefined, threshold: number): Verdict {
  if (!round) return 'missing';
  const visual = round.visual;
  const drawing = round.mode === 'drawing' && round.reason === 'no_objective';
  const incorrectAnswer = incorrect(round);
  const passed =
    complete(round) && round.result === 'passed' && round.reason === 'correct' && !!round.passedCount;
  if (!drawing && !incorrectAnswer && !passed) return 'failed';
  if (visual?.reason === 'vision_off' && visual.hasImage && !incorrectAnswer) return 'unscored';
  if (round.mode === 'both' || drawing || visual) {
    const value = visual?.score;
    if (
      visual?.reason !== 'scored' ||
      value == null ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > 10 ||
      !Number.isInteger(threshold) ||
      threshold < 1 ||
      threshold > 10
    )
      return 'failed';
    if (value < threshold) return 'low';
  }
  return incorrectAnswer ? 'low' : 'normal';
}

export function verdict(row: Member, threshold: number): Verdict {
  if (row.checking || row.queued) return 'testing';
  return roundVerdict(currentRound(row), threshold);
}

export function qualityState(row: Member) {
  if (row.checking || row.queued) return latestResult(row);
  const names = {
    suggested: '建议隔离',
    review: '待人工核对',
    recovered: '已恢复',
    retest: '待复测',
    ungraded: '证据不足',
    observing: '恢复观察',
    isolated: '已隔离',
    unknown: '状态未知',
  };
  const last = currentRound(row);
  if (row.inspectionStatus && row.inspectionStatus !== 'unknown')
    return names[row.inspectionStatus] ?? '状态未知';
  if (row.phase === 'active' && !(last && incorrect(last))) return latestResult(row);
  return phaseLabel(row.phase, row.failStreak, last);
}
export function qualitySummary(row: Member) {
  const state = qualityState(row);
  const result = latestResult(row);
  return state === result ? state : state + ' · ' + result;
}

export function latestResult(row: Member) {
  const last = currentRound(row);
  if (row.checking) return '检测中';
  if (row.queued) return '排队中';
  if (!last) {
    return problems[row.reason] ?? '暂无有效结果';
  }
  return conclusion(last);
}

// A view never schedules checks. Wait for one read to settle before starting another.
export function watch<T>(
  read: () => Promise<T>,
  accept: (data: T) => void,
  failed: (error: unknown) => void,
) {
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function refresh() {
    try {
      const data = await read();
      if (!closed) {
        accept(data);
        timer = setTimeout(refresh, 12000);
      }
    } catch (error) {
      if (!closed) failed(error);
    }
  }
  void refresh();
  return () => {
    closed = true;
    clearTimeout(timer);
  };
}

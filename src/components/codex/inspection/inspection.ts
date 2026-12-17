export type View = 'quality' | 'auth' | 'jobs';
export type Round = {
  result: string; reason: string; at: number; plannedCount: number | null;
  completedCount: number | null; passedCount: number | null; model: string; effort: string;
};
export type Settings = {
  model: string; effort: string; intervalMinutes: number; concurrency: number;
  bankMode: string; scheduleType: string; actionEnabled: boolean; customCount: number;
  errorPolicy: string; degradeThreshold: number; hasHistory: boolean;
};
type Monitor = {
  enabled: boolean; running: boolean; lastCheckAt: number | null; nextCheckAt: number | null;
  error: boolean;
};
export type Pool = {
  connected: boolean;
  quality: Monitor & {
    settings: Settings;
    records: {
      id: string; phase: string; reason: string; failStreak: number; lastCheckedAt: number | null;
      nextDueAt: number | null; checking: boolean; queued: boolean; scheduled: boolean; history: Round[];
    }[];
  };
  auth: Monitor & {
    records: { id: string; stage: string; reason: string; jobId: string | null; observedAt: number | null }[];
  };
};
export type Job = {
  id: string; label: string; status: string; started: number | null; updated: number | null;
  sms?: string; delivery?: string; issue?: string;
};
export type Jobs = { page: number; pages: number; jobs: Job[] };
export type Query = { kind: 'pool' } | { kind: 'jobs'; page: number } | { kind: 'detail'; id: string }
  | { kind: 'save'; original: { settings: Settings; enabled: boolean };
      edit: Pick<Settings, 'model' | 'effort' | 'intervalMinutes' | 'concurrency' | 'bankMode'>;
      enabled: boolean; confirmed: boolean };

const problems: Record<string, string> = {
  quota: '额度不足', timeout: '请求超时', network_error: '网络连接异常',
  auth_required: '授权待确认', request_failed: '请求异常', matcher_error: '评分不可用',
  rate_limit: '请求限流', model_capacity: '模型繁忙', stale_result: '配置已变化',
  access_denied: '请求被拒绝', model_mismatch: '模型不匹配', format_error: '格式异常',
  upstream_error: '上游服务异常', cancelled: '检测已停止', incomplete: '响应不完整',
  manual_pause: '已手动暂停', manual_removed: '已手动移出', policy_changed: '策略已变化',
};

function complete(round: Round) {
  return round.plannedCount !== null && round.plannedCount > 0 &&
    round.completedCount === round.plannedCount && round.passedCount !== null &&
    round.passedCount >= 0 && round.passedCount <= round.plannedCount;
}
function incorrect(round: Round) {
  return complete(round) && round.result === 'failed' && round.reason === 'wrong_answer' &&
    round.passedCount !== round.plannedCount;
}
export function conclusion(round: Round) {
  const count = round.passedCount + '/' + round.plannedCount;
  if (incorrect(round)) return '有题答错 · ' + count;
  if (complete(round) && round.result === 'passed' && round.reason === 'correct' && round.passedCount) {
    return '通过 · ' + count;
  }
  return '未判分 · ' + (problems[round.reason] ?? '无有效结论');
}

const phases: Record<string, string> = {
  isolated: '已隔离', confirming: '恢复观察', restore_pending: '等待恢复确认',
  remove_pending: '等待隔离确认', review: '待人工核对', manual_pause: '已手动暂停',
  manual_removed: '已手动移出', deleted: '已移除',
};
export function phaseLabel(phase: string, streak: number, last?: Round) {
  if (phase !== 'active') return phases[phase] ?? '状态待确认';
  if (last && incorrect(last)) return streak > 1 ? '待复测' : '初次异常';
  return '监测中';
}
export function latestResult(row: Pool['quality']['records'][number]) {
  const last = row.history[row.history.length - 1];
  if (row.checking) return '检测中';
  if (row.queued) return '排队中';
  if (!last || (row.lastCheckedAt && row.lastCheckedAt > last.at)) {
    return problems[row.reason] ?? '暂无有效结果';
  }
  return conclusion(last);
}

// A view never schedules checks. Wait for one read to settle before starting another.
export function watch<T>(read: () => Promise<T>, accept: (data: T) => void, failed: (error: unknown) => void) {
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
  return () => { closed = true; clearTimeout(timer); };
}

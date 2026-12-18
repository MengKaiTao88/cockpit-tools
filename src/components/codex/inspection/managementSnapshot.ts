import { request } from './service';
import type { Pool, Job, Jobs, Transfers } from './inspection';

// Read only on demand. A moving page boundary must never present a partial result as complete.
async function allJobs(signal: AbortSignal) {
  const first = await request<Jobs>({ kind: 'jobs', page: 1 });
  const jobs = new Map<string, Job>();
  let partial = false;
  const pages = Math.max(1, first.pages);
  for (let page = 1; page <= pages; page++) {
    if (signal.aborted) throw Error('cancelled');
    const data = page === 1 ? first : await request<Jobs>({ kind: 'jobs', page }).catch(() => null);
    if (
      !data ||
      data.page !== page ||
      data.pages !== first.pages ||
      data.total !== first.total ||
      data.readOnly !== first.readOnly
    ) {
      partial = true;
      break;
    }
    for (const job of data.jobs) {
      if (jobs.has(job.id)) partial = true;
      jobs.set(job.id, job);
    }
  }
  return {
    rows: [...jobs.values()],
    readOnly: first.readOnly,
    partial: partial || (first.total != null && first.total !== jobs.size),
    total: first.total,
  };
}
export async function managementSnapshot(signal: AbortSignal) {
  const [tasks, pool, links] = await Promise.all([
    allJobs(signal).catch(() => null),
    request<Pool>({ kind: 'pool' }).catch(() => null),
    request<Transfers>({ kind: 'transfers' }).catch(() => null),
  ]);
  const byJob = new Map<string, Set<string>>();
  const relate = (job: string | null, key?: string | null) => {
    if (!job || !key) return;
    const ids = byJob.get(job) ?? new Set<string>();
    ids.add(key);
    byJob.set(job, ids);
  };
  const events = new Map<string, string>();
  for (const item of links?.rows ?? []) {
    relate(item.job, item.account);
    events.set(item.job, item.status);
  }
  for (const row of pool?.auth.records ?? []) relate(row.jobId, row.id);
  const rows =
    tasks?.rows.map((job) => {
      const ids = byJob.get(job.id);
      const conflict = (ids?.size ?? 0) > 1;
      const account = ids?.size === 1 ? [...ids][0] : undefined;
      const status = events.get(job.id);
      const state = conflict
        ? '关联冲突'
        : status === 'imported'
          ? '已导入'
          : status === 'importing'
            ? '导入中'
            : status === 'error'
              ? '导入失败'
              : account
                ? '恢复任务'
                : '待核对';
      return { job, account, state };
    }) ?? [];
  return { tasks, pool, rows, linked: !!links && links.ready !== false, at: Date.now() };
}
export type Snapshot = Awaited<ReturnType<typeof managementSnapshot>>;

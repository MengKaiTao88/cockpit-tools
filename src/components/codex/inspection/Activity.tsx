import { useState } from 'react';
import type { Snapshot } from './managementSnapshot';
import { conclusion } from './inspection';
import { jobs, stages, time } from './Records';
import { Button, QueryField } from './WorkspaceUI';

export function Activity({ data }: { data: Snapshot }) {
  const [filter, select] = useState('');
  const [date, onDate] = useState('');
  const [query, search] = useState('');
  const [message, report] = useState('');
  const quality = data.pool?.quality.records.flatMap((row) => row.history) ?? [];
  const rows = [
    ...quality.map((r) => ({
      kind: '智力巡检',
      at: r.at,
      state: [
        conclusion(r),
        r.trigger === 'retest' ? '复测' : r.trigger === 'scheduled' ? '定时' : '',
        r.action === 'isolate' ? '隔离' : r.action === 'restore' ? '恢复' : '',
      ]
        .filter(Boolean)
        .join(' · '),
      id: r.runId,
    })),
    ...(data.pool?.auth.records ?? []).map((r) => ({
      kind: '掉线恢复',
      at: r.recoveredAt ?? r.startedAt ?? r.observedAt,
      state: stages[r.stage] ?? '待核对',
      id: r.jobId,
    })),
    ...data.rows.map(({ job, state }) => ({
      kind: '登录任务',
      at: job.updated,
      state: (jobs[job.status] ?? '待核对') + ' · ' + state,
      id: job.id,
    })),
  ]
    .filter(
      (r) =>
        (!filter || filter === r.kind) &&
        (!date || (r.at && new Date(r.at).toDateString() === new Date(date + 'T00:00:00').toDateString())) &&
        [r.id, r.state].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const summary = rows.map((r) => [time(r.at), r.kind, r.state, r.id?.slice(0, 8)].join(' · '));
  return (
    <>
      <p>
        已保留 {quality.length} 轮 · 完成判分 {quality.reduce((sum, r) => sum + (r.completedCount ?? 0), 0)}{' '}
        题 · 视觉评分 {quality.filter((r) => r.visual?.score != null).length} 次
      </p>
      <small>
        仅显示助手保留的最近轮次、恢复摘要和任务最近状态。请求重试和实际费用以服务账单为准。关闭后清空本页副本。
      </small>
      <fieldset className="inspection-settings">
        <select aria-label="日志模块" value={filter} onChange={(e) => select(e.target.value)}>
          <option value="">全部模块</option>
          {['智力巡检', '掉线恢复', '登录任务'].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <input type="date" aria-label="事件日期" value={date} onChange={(e) => onDate(e.target.value)} />
      </fieldset>
      <QueryField title="按任务号或状态筛选" value={query} change={search} />
      <Button
        disabled={!summary.length}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(summary.join('\n'));
            report('已复制');
          } catch {
            report('复制失败，请手动选择');
          }
        }}
      >
        复制脱敏摘要
      </Button>
      <small>{message}</small>
      {summary.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
    </>
  );
}

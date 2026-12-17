import { useState } from 'react';
import { conclusion, latestResult, phaseLabel, type Pool, type Job, type Jobs } from './inspection';
import { Drawings } from './Drawings';

export const time = (at: number | null) => at ? new Date(at).toLocaleString() : '暂无';

const stages: Record<string, string> = {
  dispatching: '任务创建中', running: '任务处理中', waiting: '等待本人验证', syncing: '导入待确认',
  cooldown: '冷却中', deferred: '等待重试', exhausted: '重试次数已用完', recovered: '已恢复',
  healthy: '最近请求成功', failed: '登录未完成', blocked: '授权待确认', unmanaged: '未匹配任务',
  import_error: '导入未确认', paused: '已手动暂停', not_in_pool: '已移出号池',
  waiting_connection: '等待服务连接', waiting_pool: '等待自动入池',
};
const reasons: Record<string, string> = {
  upstream_unauthorized: '上游返回 401', refresh_token_expired: '刷新凭据过期',
  refresh_token_reused: '刷新凭据重复使用', refresh_token_revoked: '刷新凭据被撤销',
  token_expired: '访问凭据过期', token_revoked: '访问凭据被撤销', invalid_token: '授权校验失败',
  token_invalidated: '访问凭据失效', invalid_grant: '授权已失效', authentication_error: '上游鉴权失败',
  login_required: '需要重新登录', reauthentication_required: '需要重新验证', account_disabled: '账号已停用',
};
const jobs: Record<string, string> = {
  queued: '排队中', starting: '启动中', working: '处理中', password: '等待本人验证',
  email_otp: '等待本人确认', mfa_otp: '等待两步验证', totp_setup_otp: '等待本人确认',
  phone: '等待本人确认', phone_otp: '等待本人确认', completed: '已完成', failed: '登录失败',
  canceled: '已取消', reauth_required: '需要重新授权', resume_available: '待继续',
  finalizing: '正在保存', refreshing: '正在刷新授权',
};

export function JobDetails({ job }: { job: Job }) {
  return <article>
    <strong>{job.label} · {jobs[job.status] ?? '待确认'}</strong>
    <p>发起时间 {time(job.started)}　最后活动 {time(job.updated)}</p>
    <h4>接码管理</h4>
    <p>{job.sms} · {job.delivery}</p>
    {job.issue && <p role="alert">{job.issue}</p>}
  </article>;
}

export function JobList({ data, page, detail }: { data: Jobs; page: (n: number) => void; detail: (id: string) => void }) {
  return <>
    {!data.jobs.length && <p>暂无登录任务</p>}
    {data.jobs.map(job => <article className="inspection-row" key={job.id}>
      <strong>{job.label}</strong><span>{jobs[job.status] ?? '待确认'}</span>
      <span>最后活动 {time(job.updated)}</span>
      <button type="button" onClick={() => detail(job.id)}>任务详情</button>
    </article>)}
    {data.pages > 1 && <div className="inspection-line">
      <button type="button" disabled={data.page <= 1} onClick={() => page(data.page - 1)}>上一页</button>
      {data.page} / {data.pages}
      <button type="button" disabled={data.page >= data.pages} onClick={() => page(data.page + 1)}>下一页</button>
    </div>}
  </>;
}

export function AuthRecords({ rows, detail, label }: {
  rows: Pool['auth']['records']; detail: (id: string) => void; label: (id: string) => string;
}) {
  return <>{rows.map(row => <article className="inspection-row" key={row.id}>
    <strong>{label(row.id)}</strong><span>{stages[row.stage] ?? '状态待确认'}</span>
    <span>上次异常 {time(row.observedAt)} · {reasons[row.reason] ?? '原因待确认'}</span>
    {row.jobId && <button type="button" onClick={() => detail(row.jobId!)}>查看任务</button>}
  </article>)}</>;
}

export function QualityRecords({ rows, label }: {
  rows: Pool['quality']['records']; label: (id: string) => string;
}) {
  const [expanded, setExpanded] = useState<{ id: string; drawings: boolean }>();
  function toggle(id: string, drawings: boolean) {
    setExpanded(expanded?.id === id && expanded.drawings === drawings ? undefined : { id, drawings });
  }
  return <>{rows.map(row => {
    const history = [...row.history].reverse();
    const latest = history[0];
    return <article key={row.id}>
      <div className="inspection-row">
        <strong>{label(row.id)}</strong>
        <span>{phaseLabel(row.phase, row.failStreak, latest)} · {latestResult(row)}</span>
        <span>上次 {time(row.lastCheckedAt)}{row.scheduled && ' · 计划 ' + time(row.nextDueAt)}</span>
        <div className="inspection-line">
          <button type="button" aria-expanded={expanded?.id === row.id && !expanded.drawings}
            onClick={() => toggle(row.id, false)}>记录</button>
          <button type="button" aria-expanded={expanded?.id === row.id && expanded.drawings}
            onClick={() => toggle(row.id, true)}>绘图</button>
        </div>
      </div>
      {expanded?.id === row.id && (expanded.drawings ? <Drawings id={row.id} /> :
        <section>
          <strong>近期客观题记录 · 助手规则判分</strong>
          {!history.length && <p>暂无记录</p>}
          {history.map((round, i) => <p key={i}>{time(round.at)} · {round.model} / {round.effort} · {conclusion(round)}</p>)}
        </section>)}
    </article>;
  })}</>;
}

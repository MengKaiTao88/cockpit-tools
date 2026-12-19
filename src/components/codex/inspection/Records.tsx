import { questionLabel } from './benchmarks';
import { labelText } from './labels';
import { useState } from 'react';
import { conclusion, currentRound, qualitySummary, type Pool } from './inspection';
import { Evidence, score, RunMetrics } from './Evidence';
import { ConfirmAction } from './ConfirmAction';
import { estimate } from './PolicyFields';
import { Drawings } from './Drawings';

export const time = (at?: number | null) => (at ? new Date(at).toLocaleString() : '暂无');

export const stages: Record<string, string> = {
  dispatching: '任务创建中',
  running: '任务处理中',
  waiting: '等待本人验证',
  syncing: '导入待确认',
  cooldown: '冷却中',
  deferred: '等待重试',
  exhausted: '重试次数已用完',
  recovered: '授权已恢复',
  healthy: '最近请求成功',
  failed: '登录未完成',
  blocked: '授权待确认',
  unmanaged: '未匹配任务',
  import_error: '导入未确认',
  paused: '已手动暂停',
  not_in_pool: '已移出号池',
  waiting_connection: '等待服务连接',
  waiting_pool: '等待自动入池',
};
export const reasons: Record<string, string> = {
  upstream_unauthorized: '上游返回 401',
  refresh_token_expired: '刷新凭据过期',
  refresh_token_reused: '刷新凭据重复使用',
  refresh_token_revoked: '刷新凭据被撤销',
  token_expired: '访问凭据过期',
  token_revoked: '访问凭据被撤销',
  invalid_token: '授权校验失败',
  token_invalidated: '访问凭据失效',
  invalid_grant: '授权已失效',
  authentication_error: '上游鉴权失败',
  login_required: '需要重新登录',
  reauthentication_required: '需要重新验证',
  account_disabled: '账号已停用',
};
export const jobs: Record<string, string> = {
  queued: '排队中',
  starting: '启动中',
  working: '处理中',
  password: '等待本人验证',
  email_otp: '等待本人确认',
  mfa_otp: '等待两步验证',
  totp_setup_otp: '等待本人确认',
  phone: '等待本人确认',
  phone_otp: '等待本人确认',
  completed: '已完成',
  failed: '登录失败',
  canceled: '已取消',
  reauth_required: '需要重新授权',
  resume_available: '待继续',
  finalizing: '正在保存',
  refreshing: '正在刷新授权',
};

export type AuthRecord = Pool['auth']['records'][number];

export function AuthActions({
  row,
  pool,
  refresh,
  authorize,
}: {
  row: AuthRecord;
  pool: Pool;
  refresh: () => void;
  authorize?: (id: string) => void;
}) {
  return (
    <>
      {!pool.readOnly &&
        authorize &&
        row.canAuthorize &&
        !row.jobId &&
        pool.connected &&
        pool.quality.inspection && (
          <ConfirmAction
            key={pool.quality.inspection.version + row.id}
            label={labelText('reauth', '本人重新授权')}
            message="重新核对登录任务后打开原生授权，五分钟内不重复发起。"
            query={{
              kind: 'authorize',
              version: pool.quality.inspection.version,
              confirmed: true,
              account: row.id,
            }}
            refresh={refresh}
            done={() => authorize(row.id)}
          />
        )}
      {!pool.readOnly && pool.connected && row.ticket && pool.quality.inspection && (
        <ConfirmAction
          key={pool.quality.inspection.version + row.ticket}
          label={labelText('retry', '仅重试导入')}
          message="只核对并重新交接本任务，不重新登录。"
          refresh={refresh}
          query={{
            kind: 'retryImport',
            version: pool.quality.inspection.version,
            confirmed: true,
            account: row.id,
            ticket: row.ticket,
          }}
        />
      )}
    </>
  );
}

export function AuthRecords({
  rows,
  detail,
  label,
  pool,
  refresh,
  authorize,
}: {
  pool: Pool;
  refresh: () => void;
  authorize?: (id: string) => void;
  rows: Pool['auth']['records'];
  detail: (id: string) => void;
  label: (id: string) => string;
}) {
  return (
    <>
      {rows.map((row) => (
        <article className="inspection-row" key={row.id}>
          <strong>{label(row.id)}</strong>
          <span>{stages[row.stage] ?? '状态待确认'}</span>
          <span>
            上次异常 {time(row.observedAt)} · {reasons[row.reason] ?? '原因待确认'}
          </span>
          <div className="inspection-line">
            {row.jobId && (
              <button type="button" onClick={() => detail(row.jobId!)}>
                查看任务
              </button>
            )}
            <AuthActions row={row} pool={pool} refresh={refresh} authorize={authorize} />
          </div>
          <div className="inspection-line inspection-wide">
            {row.jobStatus === 'completed' && <span>登录已完成</span>}
            {row.attempts != null && (
              <span>
                已尝试 {row.attempts} 次
                {pool.auth.maxAttempts
                  ? '，剩余 ' + Math.max(0, pool.auth.maxAttempts - row.attempts) + ' 次'
                  : '，未设置次数上限'}
              </span>
            )}
            {row.nextRetryAt && <span>冷却至 {time(row.nextRetryAt)}</span>}
            {row.recoveredAt && <span>授权核对 {time(row.recoveredAt)}，成员状态以账号池为准</span>}
            {pool.quality.records.some(
              (r) => r.id === row.id && ['isolated', 'confirming'].includes(r.phase),
            ) && <span>质量隔离仍有效</span>}
            {row.stage === 'waiting' && <span>请返回原登录流程完成验证</span>}
          </div>
        </article>
      ))}
    </>
  );
}

export function QualityDetail({
  row,
  label,
  quality,
  refresh,
  writable,
}: {
  quality: Pool['quality'];
  refresh: () => void;
  writable: boolean;
  row: Pool['quality']['records'][number];
  label: (id: string) => string;
}) {
  const history = [...row.history].reverse();
  const latest = currentRound(row);
  const [showNative, setShowNative] = useState(false);
  const ext = writable ? quality.inspection : undefined;
  const s = quality.settings;
  return (
    <article key={row.id}>
      <div className="inspection-row">
        <strong>{label(row.id)}</strong>
        <span>
          {qualitySummary(row)}
          {latest?.visual && ' · 视觉 ' + score(latest.visual)}
          {row.failStreak > 0 && ' · 连续异常 ' + row.failStreak}
          {!!row.passStreak && ' · 连续通过 ' + row.passStreak}
        </span>
        <span>
          上次 {time(row.lastCheckedAt)}
          {row.scheduled && ' · 计划 ' + time(row.nextDueAt)}
        </span>
        <div className="inspection-line">
          {ext && row.canReconcile && row.lastRunId && (
            <ConfirmAction
              label={labelText('review', '核对中断操作')}
              message="按当前账号池状态结束待确认操作。缺席成员将保持移出，不自动恢复。"
              refresh={refresh}
              query={{
                kind: 'reconcile',
                version: ext.version,
                confirmed: true,
                account: row.id,
                previous: row.lastRunId,
              }}
            />
          )}
          {ext && row.canCheck && !row.checking && !row.queued && (
            <ConfirmAction
              key={ext.version + row.lastRunId}
              label={latest ? labelText('retest', '复测') : labelText('check', '立即检测')}
              refresh={refresh}
              message={
                label(row.id) +
                ' · ' +
                s.model +
                ' / ' +
                s.effort +
                ' · ' +
                estimate(ext.policy, s.bankMode, s.customCount, 1) +
                (ext.policy.vision ? ' 题图将发往 ' + ext.provider : '')
              }
              query={{
                kind: 'check',
                version: ext.version,
                account: row.id,
                previous: row.lastRunId ?? null,
                confirmed: true,
              }}
            />
          )}
        </div>
      </div>
      {latest ? <Evidence id={row.id} history={history} /> : <p>本次没有对应证据，请查看历史记录。</p>}
      <section>
        <strong>近期巡检记录 · 逐题判分</strong>
        <p>请求模型来自本轮检测配置。当前 CLI 未提供可独立核对的服务端模型标识。</p>
        {!history.length && <p>暂无记录</p>}
        {history.map((round, i) => (
          <p key={i}>
            {time(round.at)} · {conclusion(round)}
            <RunMetrics round={round} />
            {round.basis && (
              <>
                {' '}
                · {round.trigger === 'manual' ? '手动' : round.parent ? '独立复测' : '定时'}
                {' · '}
                {round.runId?.slice(0, 8)}
                {round.parent && ' ← ' + round.parent.slice(0, 8)}
                {' · '}有效 {round.completedCount}/{round.plannedCount} · 通过 {round.passedCount}
                {' · '}
                {round.mode === 'drawing' ? '静态绘图' : questionLabel(round.benchmark || round.bank || '')} ·
                基线 {round.basis.slice(0, 8)}
                {round.bankVersion && ' · 题库版本 ' + round.bankVersion.slice(0, 12)}
                {round.questions?.map((q, n) => (
                  <span key={n}>
                    <br />
                    {q.benchmark ? questionLabel(q.benchmark) : '第 ' + (n + 1) + ' 题'}{' '}
                    {q.questionRef?.slice(0, 8)} ·{' '}
                    {q.reason === 'correct'
                      ? '正确'
                      : q.reason === 'wrong_answer'
                        ? '错误'
                        : (reasons[q.reason] ?? q.reason ?? '未判分')}
                  </span>
                ))}
                {round.visual && ' · 视觉 ' + score(round.visual)}
                {round.action === 'isolate' ? ' · 已隔离' : round.action === 'restore' ? ' · 已恢复' : ''}
                {round.basis !== history[0].basis && ' · 条件不同，不累计'}
              </>
            )}
          </p>
        ))}
      </section>
      <details open={showNative} onToggle={(e) => setShowNative(e.currentTarget.open)}>
        <summary>原生测智历史图</summary>
        {showNative && <Drawings id={row.id} />}
      </details>
    </article>
  );
}

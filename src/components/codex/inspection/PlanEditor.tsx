import { useState } from 'react';
import type { Plan, Question, PlanPreview } from './inspection';
import { request } from './service';
import { Button } from './WorkspaceUI';
import { time } from './Records';

export function PlanEditor({
  plan,
  interval,
  version,
  update,
  preview,
  review,
}: {
  plan: Plan;
  interval: number;
  version: string;
  update: (p: Plan) => void;
  preview?: PlanPreview;
  review: (p: PlanPreview) => void;
}) {
  const [error, warn] = useState('');
  const [busy, wait] = useState(false);
  const change = (patch: Partial<Plan>) => {
    warn('');
    update({ ...plan, ...patch });
  };
  const patch = (i: number, delta: Partial<Question>) =>
    change({ questions: plan.questions.map((q, j) => (i === j ? { ...q, ...delta } : q)) });
  const empty = { title: '', prompt: '', answer: '', matcher: 'exact' as const, caseSensitive: true };
  async function calculate() {
    wait(true);
    warn('');
    try {
      review(await request<PlanPreview>({ kind: 'previewPlan', plan, interval, version }));
    } catch {
      warn('无法预览，请核对题目、分组、时间和助手版本。');
    } finally {
      wait(false);
    }
  }
  return (
    <section className="ci-management">
      <fieldset disabled={busy}>
        <label>
          执行计划 · {plan.timezone}
          <select value={plan.scheduleType} onChange={(e) => change({ scheduleType: e.target.value })}>
            <option value="interval">固定间隔</option>
            <option value="daily">每日</option>
            <option value="cron">Cron</option>
          </select>
        </label>
        {plan.scheduleType === 'daily' && (
          <label>
            每天执行时间
            <input
              required
              type="time"
              value={plan.dailyTime}
              onChange={(e) => change({ dailyTime: e.target.value })}
            />
          </label>
        )}
        {plan.scheduleType === 'cron' && (
          <label>
            Cron（五段）
            <input required value={plan.cron} onChange={(e) => change({ cron: e.target.value })} />
          </label>
        )}
        <label>
          巡检分组
          <select value={plan.scheduleGroupId} onChange={(e) => change({ scheduleGroupId: e.target.value })}>
            <option value="all">全部</option>
            <option value="ungrouped">未分组</option>
            {plan.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <small>已有题目仅显示序号，可停用、删除或替换。新增后还需在测试题目中选用自定义题。</small>
      {plan.questions.map((q, i) => (
        <section key={q.id}>
          <label>
            <input
              type="checkbox"
              disabled={busy}
              checked={q.enabled}
              onChange={(e) => patch(i, { enabled: e.target.checked })}
            />
            启用第 {i + 1} 题
          </label>
          {q.prompt == null ? (
            <Button disabled={busy} onClick={() => patch(i, empty)}>
              替换本题
            </Button>
          ) : (
            <fieldset disabled={busy}>
              <label>
                标题
                <input
                  required
                  maxLength={100}
                  value={q.title}
                  onChange={(e) => patch(i, { title: e.target.value })}
                />
              </label>
              <label>
                题面
                <textarea
                  required
                  maxLength={8000}
                  value={q.prompt}
                  onChange={(e) => patch(i, { prompt: e.target.value })}
                />
              </label>
              <label>
                参考答案
                <textarea
                  required
                  aria-label="参考答案"
                  maxLength={8000}
                  value={q.answer}
                  onChange={(e) => patch(i, { answer: e.target.value })}
                />
              </label>
              <label>
                判定规则
                <select
                  value={q.matcher}
                  onChange={(e) => patch(i, { matcher: e.target.value as Question['matcher'] })}
                >
                  <option value="exact">完全一致</option>
                  <option value="contains">包含答案</option>
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={q.caseSensitive}
                  onChange={(e) => patch(i, { caseSensitive: e.target.checked })}
                />
                区分大小写
              </label>
            </fieldset>
          )}
          <Button
            disabled={busy}
            onClick={() => change({ questions: plan.questions.filter((row) => row !== q) })}
          >
            移除本题
          </Button>
        </section>
      ))}
      <Button
        disabled={busy || plan.questions.length >= 20}
        onClick={() =>
          change({ questions: [...plan.questions, { id: crypto.randomUUID(), enabled: true, ...empty }] })
        }
      >
        新增自定义题
      </Button>
      <Button disabled={busy} onClick={() => void calculate()}>
        预览下次执行
      </Button>
      {preview && (
        <span>
          预计范围 {preview.targets} 个账号 · 下次计划 {time(preview.next)}（本机时间）
        </span>
      )}
      {error && <span role="alert">{error}</span>}
    </section>
  );
}

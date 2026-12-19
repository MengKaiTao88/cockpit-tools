import { useState } from 'react';
import { CODEX_PELICAN_DEFAULT_PROMPT, CODEX_PELICAN_MAX_CONCURRENCY, isPelicanRunning } from '../../../types/codexPelican';
import { getPelican } from '../../../services/codexPelicanService';
import { useCodexPelicanStore } from '../../../stores/useCodexPelicanStore';
import { pauseAnimation, runAnimation, scheduleAnimation, useAnimation } from './animationRunner';
import { animationBlock, animationScope, validPlan, type AnimationPlan } from './nativePlan';
import type { Pool } from './inspection';
import type { Directory } from './useDirectory';
import type { Draft } from './SettingsForm';
import { ModelPicker, type Presets } from './ModelPicker';
import { clock } from './WorkspaceUI';

export function AnimationForm({ people, pool, defaults, presets, close }: {
  people: Directory; pool: Pool; defaults: Draft; presets: Presets; close: () => void;
}) {
  const saved = useAnimation();
  const active = useCodexPelicanStore(s => s.active);
  const rows = animationScope(people, pool);
  const [plan, edit] = useState<AnimationPlan>(() => saved.plan ?? {
    model: defaults.model, effort: defaults.effort,
    concurrency: Math.min(defaults.concurrency, CODEX_PELICAN_MAX_CONCURRENCY),
    minutes: defaults.intervalMinutes || 60,
    keys: rows.filter(p => p.selected && !p.reason).map(p => p.key),
  });
  const [scheduled, repeat] = useState(!!saved.next);
  const [consent, confirm] = useState('');
  const [busy, submitting] = useState(false);
  const [error, report] = useState('');
  const change = (patch: Partial<AnimationPlan>) => {
    edit({ ...plan, ...patch });
    confirm('');
    report('');
  };
  const selected = new Set(plan.keys);
  const available = rows.filter(p => !p.reason);
  const count = available.filter(p => selected.has(p.key)).length;
  const block = animationBlock(pool) || (isPelicanRunning(active) ? '原生测智正在执行，可在原生结果页停止。' : '')
    || (count !== plan.keys.length ? '已选账号中有不可用或已移除的成员，请重新选择。' : '')
    || (!validPlan(plan) ? '请选择 1 至 200 个可用账号，并检查模型、间隔和并发。' : '');
  const review = JSON.stringify([plan, scheduled, saved.next, block]);
  const submit = async () => {
    if (busy || block || consent !== review) return;
    submitting(true);
    confirm('');
    if (scheduled) {
      if (scheduleAnimation(plan)) return close();
      report('计划未保存，请核对运行状态和本机存储。');
    } else {
      const reason = await runAnimation(plan, true);
      if (!reason) return close();
      report(reason);
    }
    submitting(false);
  };
  const results = async () => {
    if (!saved.batch) return;
    try {
      const batch = await getPelican(saved.batch);
      useCodexPelicanStore.getState().showBatch(batch);
      close();
    } catch { report('该批次已清理或暂时无法读取，请查看原生历史。'); }
  };
  return <div className="inspection-settings">
    <p>调用 Cockpit 原生账号测智，每个账号生成一份 HTML / SVG 动画。仅人工对比，不发送给视觉裁判，不自动处置。</p>
    <details><summary>查看原生题目</summary>{CODEX_PELICAN_DEFAULT_PROMPT}</details>
    <div className="inspection-line">
      <strong>{saved.next ? `下次 ${clock(saved.next)}` : '动画定时已关闭'}</strong>
      {saved.next && <button type="button" onClick={pauseAnimation}>暂停动画计划</button>}
      {saved.batch && <button type="button" onClick={() => void results()}>查看最近动画 · {clock(saved.at)}</button>}
    </div>
    {saved.message && <small>{saved.message}</small>}
    <fieldset disabled={busy}>
      <ModelPicker label="动画模型" presets={presets} model={plan.model} change={change} />
      <label>推理强度<select value={plan.effort} onChange={e => change({ effort: e.target.value })}>
        {['low','medium','high','xhigh','max'].map(v => <option key={v}>{v}</option>)}
      </select></label>
      <label>并发上限<input type="number" min={1} max={CODEX_PELICAN_MAX_CONCURRENCY}
        value={plan.concurrency || ''} onChange={e => change({ concurrency: Number(e.target.value) })} /></label>
      <label>执行方式<select value={scheduled ? 'timer' : 'once'} onChange={e => {
        repeat(e.target.value === 'timer'); confirm(''); report('');
      }}><option value="once">手动一次</option><option value="timer">桌面定时</option></select></label>
      {scheduled && <label>间隔（分钟）<input type="number" min={1} max={10080}
        value={plan.minutes || ''} onChange={e => change({ minutes: Number(e.target.value) })} /></label>}
    </fieldset>
    <div className="inspection-line">
      <strong>已选 {count} / {people.size} 个 OAuth 账号</strong>
      {(['全部可用','API 内','非 API 内','总览已选','清空'] as const).map(label =>
        <button type="button" key={label} disabled={busy} onClick={() => change({
          keys: available.filter(p => label === '全部可用' || (label === 'API 内' && p.inApi)
            || (label === '非 API 内' && !p.inApi) || (label === '总览已选' && p.selected)).map(p => p.key),
        })}>{label}</button>)}
    </div>
    <div className="inspection-animation-people">
      {rows.map(p => <label key={p.key} className="inspection-line">
        <input type="checkbox" checked={selected.has(p.key)} disabled={busy || (!!p.reason && !selected.has(p.key))}
          onChange={e => change({ keys: e.target.checked ? [...plan.keys,p.key] : plan.keys.filter(k => k !== p.key) })} />
        {p.label} · {p.inApi == null ? '分组未知' : p.inApi ? 'API 内' : '非 API 内'} · {p.reason || p.quota}
      </label>)}
    </div>
    <p>{plan.model} / {plan.effort} · 每轮最多 {count} 次动画生成，0 次视觉评分。动画通常比静态题更耗时，实际 Token 以返回为准。</p>
    <p>{scheduled ? `每 ${plan.minutes} 分钟一轮，保存后等待一个周期。仅检测确认的账号，忙碌或不可用时跳过。完全退出后暂停，重新打开不补跑。`
      : '只执行本次，不改变已有定时计划。'} 静态题配置保留。</p>
    {block && <p role="status">{block}</p>}
    <label><input type="checkbox" disabled={!!block || busy} checked={consent === review}
      onChange={e => confirm(e.target.checked ? review : '')} /> 我确认以上范围和用量，允许{scheduled ? '定期' : '本次'}消耗模型额度</label>
    {error && <span role="alert">{error}</span>}
    <button type="button" className="btn btn-primary" disabled={!!block || busy || consent !== review}
      onClick={() => void submit()}>{busy ? '提交中…' : scheduled ? '保存并启用动画计划' : '开始一次原生动画'}</button>
  </div>;
}

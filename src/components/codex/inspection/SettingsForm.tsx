import { PlanEditor } from './PlanEditor';
import type { Plan, PlanPreview, Policy } from './inspection';
import { mixed, nativeIds, questionLabel } from './benchmarks';
import { ModelPicker, type Presets } from './ModelPicker';
import { labelText } from './labels';
import { useState } from 'react';
import { request } from './service';
import { PolicyFields } from './PolicyFields';
import type { Pool } from './inspection';

export type Draft = Pick<Pool['quality']['settings'], 'model' | 'effort' | 'intervalMinutes' | 'concurrency'>;
export type Selections = {
  edit: Draft & { bankMode: string };
  policy?: Policy;
};
export function SettingsForm({
  animation,
  animationEnabled,
  quality,
  presets,
  done,
  draft,
  remember,
  toggle = false,
}: {
  animation: () => void;
  animationEnabled: boolean;
  presets: Presets;
  quality: Pool['quality'];
  done: () => void;
  draft?: Selections;
  remember: (next: Selections) => void;
  toggle?: boolean;
}) {
  // Freeze the snapshot used to open this form. An external edit must be reloaded explicitly.
  const [original] = useState(() => ({ enabled: quality.enabled, settings: quality.settings }));
  const s = original.settings;
  const [ext] = useState(quality.inspection);
  const available = nativeIds.filter((id) => ext?.benchmarks?.includes(id));
  const [draftPolicy, setPolicy] = useState(() => {
    if (draft?.policy && ext) return draft.policy;
    if (
      ext &&
      !ext.initialized &&
      !original.enabled &&
      !ext.policy.benchmark &&
      s.bankMode === 'builtin' &&
      ext.policy.mode !== 'drawing' &&
      available.includes(mixed)
    )
      return { ...ext.policy, benchmark: mixed, isolate: false, restore: false };
    return ext?.policy;
  });
  const stale =
    ext?.version !== quality.inspection?.version ||
    quality.enabled !== original.enabled ||
    JSON.stringify(quality.settings) !== JSON.stringify(original.settings);

  const preserve = original.enabled || s.hasHistory;
  const [edit, setEdit] = useState({
    model: s.model,
    effort: s.effort,
    bankMode: s.bankMode,
    intervalMinutes: s.intervalMinutes,
    concurrency: s.concurrency,
    ...draft?.edit,
  });
  const [plan, setPlan] = useState<Plan>();
  const [review, setReview] = useState<{ value: PlanPreview; plan: Plan; interval: number }>();
  const preview =
    review && review.plan === plan && review.interval === edit.intervalMinutes ? review.value : undefined;
  const customCount = plan ? plan.questions.filter((q) => q.enabled).length : s.customCount;
  const policy =
    draftPolicy && edit.bankMode === 'custom' && customCount <= 1
      ? { ...draftPolicy, isolate: false, restore: false }
      : draftPolicy;
  const unavailable = !!policy?.benchmark && !available.includes(policy.benchmark);
  const incomplete = !!plan && (!preview || (edit.bankMode !== 'builtin' && !customCount));
  const [enabled, setEnabled] = useState(toggle ? !original.enabled : original.enabled);
  const mustConfirm = !!ext || enabled;
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const change = (patch: Partial<typeof edit>, next = policy) => {
    const updated = { ...edit, ...patch };
    setEdit(updated);
    setPolicy(next);
    remember({ edit: updated, policy: next });
    setConfirmed(false);
  };
  const legacyRisk = !ext && enabled && edit.bankMode === 'custom' && customCount <= 1 && s.actionEnabled;
  const blocked =
    (enabled && animationEnabled) ||
    legacyRisk ||
    saving ||
    incomplete ||
    stale ||
    unavailable ||
    quality.running ||
    (mustConfirm && !confirmed);
  const save = async () => {
    if (blocked) return;
    setSaving(true);
    try {
      if (ext && policy) {
        await request<Pool>({
          kind: 'configure',
          plan: plan && { ...plan, targets: preview?.targets },
          version: ext.version,
          edit,
          enabled,
          confirmed,
          policy,
        });
      } else await request<Pool>({ kind: 'save', original, edit, enabled, confirmed });
      done();
    } catch (e) {
      setError(
        e === 'changed'
          ? '后台正在执行或设置已变更，请关闭设置后重新打开。'
          : e === 'invalid'
            ? '请检查模型、题库和时间范围。'
            : '保存结果未确认，请重新读取后台状态。',
      );
    } finally {
      setSaving(false);
    }
  };
  return (
    <form
      className="inspection-settings"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <fieldset disabled={saving}>
        <ModelPicker label="检测模型" presets={presets} model={edit.model} change={change} />
        <label>
          推理强度
          <select value={edit.effort} onChange={(e) => change({ effort: e.target.value })}>
            {['low', 'medium', 'high', 'xhigh', 'max'].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        {policy?.mode !== 'drawing' && (
          <label>
            测试题目
            <select
              aria-label="测试题目"
              value={policy?.benchmark ?? edit.bankMode}
              onChange={(e) => {
                const id = e.target.value;
                const benchmark = available.includes(id) ? id : undefined;
                change({ bankMode: benchmark ? 'builtin' : id },
                  policy && { ...policy, benchmark, isolate: false, restore: false });
              }}
            >
              {unavailable && (
                <option value={policy?.benchmark} disabled>
                  原题不可用，请重新选择
                </option>
              )}
              {available.length > 0 && (
                <optgroup label="Cockpit 账号测智">
                  {available.map((id) => (
                    <option key={id} value={id}>
                      {questionLabel(id)}
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="builtin">{questionLabel('builtin')}</option>
              <option value="custom" disabled={!customCount}>
                已有自定义题（{customCount}）
              </option>
              <option value="combined" disabled={!customCount}>
                内置与自定义
              </option>
            </select>
          </label>
        )}
        {policy?.mode !== 'drawing' && !available.length && (
          <small>当前助手未提供 Cockpit 题库，可继续使用助手题目。</small>
        )}
        {(plan?.scheduleType ?? s.scheduleType) === 'interval' ? (
          <label>
            周期（分钟）
            <input
              type="number"
              min={1}
              max={10080}
              required
              value={edit.intervalMinutes || ''}
              onChange={(e) => change({ intervalMinutes: Number(e.target.value) })}
            />
          </label>
        ) : (
          <span>{(plan?.scheduleType ?? s.scheduleType) === 'daily' ? '每日' : 'Cron'} 计划</span>
        )}
        <label>
          并发上限
          <input
            type="number"
            min={1}
            max={16}
            required
            value={edit.concurrency || ''}
            onChange={(e) => change({ concurrency: Number(e.target.value) })}
          />
        </label>
      </fieldset>
      {ext?.plan && !plan && (
        <button
          type="button"
          className="btn btn-secondary"
          disabled={saving}
          onClick={() => {
            setPlan(ext.plan);
            setConfirmed(false);
          }}
        >
          编辑计划和自定义题
        </button>
      )}
      {plan && ext && (
        <PlanEditor
          version={ext.version}
          interval={edit.intervalMinutes}
          plan={plan}
          update={(value) => {
            if (policy && edit.bankMode === 'custom' && value.questions.filter((q) => q.enabled).length <= 1)
              change({}, { ...policy, isolate: false, restore: false });
            setPlan(value);
            setConfirmed(false);
          }}
          preview={preview}
          review={(value) => {
            setReview({ value, plan, interval: edit.intervalMinutes });
            setConfirmed(false);
          }}
        />
      )}
      <label>
        <input
          type="checkbox"
          checked={enabled}
          disabled={saving}
          onChange={(e) => {
            setEnabled(e.target.checked);
            setConfirmed(false);
          }}
        />{' '}
        启用定时智力巡检
      </label>
      {enabled && animationEnabled && <p role="alert">请先暂停原生动画计划，避免重复检测。</p>}
      {ext && policy && (
        <PolicyFields
          animation={animation}
          ext={{ ...ext, targets: preview?.targets ?? ext.targets }}
          policy={policy}
          settings={{ ...s, customCount }}
          bank={edit.bankMode}
          change={(value) => change({}, value)}
        />
      )}
      {legacyRisk && <span role="alert">旧助手开启了自动处置，单题仅供观察。请切换组合题或更新助手。</span>}
      {stale && <span role="alert">后台设置或范围已变更，请关闭设置后重新核对。</span>}
      {incomplete && <p role="status">{!preview
        ? '请先点击「预览下次执行」，核对范围后即可勾选。预览不会发起测试。'
        : '请启用至少一道自定义题，或切换到内置题库。'}</p>}
      {mustConfirm && (
        <>
          {!ext && (
            <div>
              {preserve && s.actionEnabled
                ? '保留已有自动处置策略，连续异常阈值为 ' + s.degradeThreshold + '，可能改变账号池成员。'
                : '仅监测，不自动移出或恢复账号。'}
              {preserve && s.errorPolicy === 'fail' && ' 原有策略将请求异常计为未通过。'}
              更改模型或题库会重置后台统计基线。
            </div>
          )}
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              disabled={saving || incomplete}
              onChange={(e) => setConfirmed(e.target.checked)}
            />{' '}
            {labelText('consent', '我确认以上范围和策略，启用后可能立即检测并消耗模型额度')}
          </label>
        </>
      )}
      {error && <span role="alert">{error}</span>}
      <div>
        <button className="btn btn-primary" disabled={blocked}>
          {saving ? '保存中…' : quality.running ? '请等待当前轮次完成' : labelText('save', '保存设置')}
        </button>
      </div>
    </form>
  );
}

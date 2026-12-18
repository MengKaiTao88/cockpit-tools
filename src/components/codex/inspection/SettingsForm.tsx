import { labelText } from './labels';
import { useState } from 'react';
import { request } from './service';
import { PolicyFields } from './PolicyFields';
import type { Pool } from './inspection';

export type Draft = Pick<Pool['quality']['settings'], 'model' | 'effort' | 'intervalMinutes' | 'concurrency'>;
export function SettingsForm({
  quality,
  done,
  draft,
  toggle = false,
}: {
  quality: Pool['quality'];
  done: () => void;
  draft?: Draft;
  toggle?: boolean;
}) {
  // Freeze the snapshot used to open this form. An external edit must be reloaded explicitly.
  const [original] = useState(() => ({ enabled: quality.enabled, settings: quality.settings }));
  const s = original.settings;
  const [ext] = useState(quality.inspection);
  const [policy, setPolicy] = useState(ext?.policy);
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
    ...draft,
  });
  const [enabled, setEnabled] = useState(toggle ? !original.enabled : original.enabled);
  const mustConfirm = !!ext || enabled;
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const change = (patch: Partial<typeof edit>) => {
    setEdit({ ...edit, ...patch });
    setConfirmed(false);
  };
  const save = async () => {
    if (saving || stale || (mustConfirm && !confirmed)) return;
    setSaving(true);
    try {
      if (ext && policy) {
        await request<Pool>({ kind: 'configure', version: ext.version, edit, enabled, confirmed, policy });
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
        <label>
          检测模型
          <input
            required
            maxLength={101}
            pattern={'[a-zA-Z0-9][a-zA-Z0-9._\\-]*'}
            value={edit.model}
            onChange={(e) => change({ model: e.target.value })}
          />
        </label>
        <label>
          推理强度
          <select value={edit.effort} onChange={(e) => change({ effort: e.target.value })}>
            {['low', 'medium', 'high', 'xhigh', 'max'].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          题库
          <select value={edit.bankMode} onChange={(e) => change({ bankMode: e.target.value })}>
            <option value="builtin">内置客观题</option>
            <option value="custom" disabled={!s.customCount}>
              已有自定义题（{s.customCount}）
            </option>
            <option value="combined" disabled={!s.customCount}>
              内置与自定义
            </option>
          </select>
        </label>
        {s.scheduleType === 'interval' ? (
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
          <span>沿用后台的 {s.scheduleType === 'daily' ? '每日' : 'Cron'} 计划</span>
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
      {ext && policy && (
        <PolicyFields
          ext={ext}
          policy={policy}
          settings={s}
          bank={edit.bankMode}
          change={(value) => {
            setPolicy(value);
            setConfirmed(false);
          }}
        />
      )}
      {stale && <span role="alert">后台设置或范围已变更，请关闭设置后重新核对。</span>}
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
              disabled={saving}
              onChange={(e) => setConfirmed(e.target.checked)}
            />{' '}
            {labelText('consent', '我确认以上范围和策略，启用后可能立即检测并消耗模型额度')}
          </label>
        </>
      )}
      {error && <span role="alert">{error}</span>}
      <div>
        <button
          className="btn btn-primary"
          disabled={saving || stale || quality.running || (mustConfirm && !confirmed)}
        >
          {saving ? '保存中…' : quality.running ? '请等待当前轮次完成' : labelText('save', '保存设置')}
        </button>
      </div>
    </form>
  );
}

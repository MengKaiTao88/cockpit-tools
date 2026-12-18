import { useCodexPelicanStore } from '../../../stores/useCodexPelicanStore';
import { questionLabel } from './benchmarks';
import { ModelPicker, useInspectionPresets } from './ModelPicker';
import { useState, useRef } from 'react';
import { Brain, ChevronDown, ChevronUp, Eye, Play, Power, RefreshCw, Square, Trash2 } from 'lucide-react';
import type { Pool } from './inspection';
import { SettingsForm, type Draft } from './SettingsForm';
import { JudgeForm } from './JudgeForm';
import { Drawer } from './Drawer';
import { labelText } from './labels';
import { Button, Header, Tag, clock, type Tone, toneClass } from './WorkspaceUI';

type Props = {
  pool: Pool;
  running?: boolean;
  counts: [string, number | string, Tone][];
  refresh: () => void;
  check: () => void;
  stop: () => void;
  clear: () => void;
  busy: boolean;
  testing: number;
};

export function QualitySettings({
  pool,
  running,
  counts,
  refresh,
  check,
  stop,
  clear,
  busy,
  testing,
}: Props) {
  const presets = useInspectionPresets();
  const q = pool.quality,
    s = q.settings,
    ext = q.inspection;
  const initial: Draft = {
    model: s.model,
    effort: s.effort,
    intervalMinutes: s.intervalMinutes,
    concurrency: s.concurrency,
  };
  const [draft, edit] = useState<Draft>();
  const [expanded, expand] = useState(true);
  const [dialog, open] = useState<'save' | 'toggle' | 'judge'>();
  const original = useRef('');
  const version = JSON.stringify([s, ext?.version, q.enabled]);
  const stale = draft && version !== original.current;
  const current = draft ?? initial;
  const change = (patch: Partial<Draft>) => {
    if (!draft) original.current = version;
    edit({ ...current, ...patch });
  };
  const writer = pool.connected && !pool.readOnly;
  const [provider, model] = ext?.provider?.split(' / ') ?? [];
  const interval =
    s.scheduleType === 'interval'
      ? s.intervalMinutes + ' 分钟'
      : s.scheduleType === 'daily'
        ? '每日'
        : 'Cron';
  const schedule = (
    <Tag tone={q.enabled ? 'ok' : 'warn'} pill>
      <Power strokeWidth={1.85} />
      {s.scheduleType === 'interval' ? '独立 ' : ''}
      {interval}巡检 · {q.enabled ? '已开启' : '已暂停'}
    </Tag>
  );
  const admin = expanded ? <ChevronUp strokeWidth={1.85} /> : <ChevronDown strokeWidth={1.85} />;
  return (
    <section className="ci-card ci-panel ci-pad">
      <Header
        icon={Brain}
        title={labelText('patrolTitle', '鹈鹕智力自动巡检')}
        badge={
          writer ? (
            <button
              type="button"
              aria-label="定时巡检设置"
              disabled={busy || !!stale}
              onClick={() => open('toggle')}
            >
              {schedule}
            </button>
          ) : (
            schedule
          )
        }
      >
        <Button kind="flat" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          {admin}
          {expanded ? '收起配置' : '展开配置'}
        </Button>
      </Header>
      <p className="ci-desc">
        使用 {s.model}（{s.effort}）逐个检查有额度的账号。
        {ext?.initialized ? '低分先复测，网络失败不计入降智。' : '当前沿用原助手策略。'}
        {ext?.provider && (ext.policy.vision ? ' 视觉评分已开启。' : ' 已配置裁判，巡检尚未开启视觉评分。')}
      </p>
      <div className="ci-flex ci-commands">
        {!pool.readOnly && (
          <>
            <Button icon={Square} onClick={stop}>
              停止全部{testing ? ' (' + testing + ')' : ''}
            </Button>
            <Button
              icon={Play}
              kind="primary"
              disabled={!writer || busy || !!stale}
              onClick={() =>
                ext && (!ext.initialized || ext.needsReview || ext.scopeChanged) ? open('save') : check()
              }
            >
              立即测试全部有额度账号
            </Button>
          </>
        )}
        <Button icon={RefreshCw} onClick={refresh}>
          {labelText('refresh', '刷新')}
        </Button>
        {!pool.readOnly && (
          <Button icon={Trash2} disabled={busy} onClick={clear}>
            清空记录
          </Button>
        )}
      </div>
      <div className="ci-flex ci-numbers">
        {counts.map(([title, count, tone]) => (
          <span className="ci-count" key={title}>
            {title}
            <b className={toneClass(tone)}>{count}</b>
          </span>
        ))}
      </div>
      {expanded && (
        <>
          <hr />
          <fieldset className="ci-fields" disabled={!writer || busy}>
            <ModelPicker label="测试模型" presets={presets} model={current.model} change={change} />
            <label>
              推理强度
              <select value={current.effort} onChange={(e) => change({ effort: e.target.value })}>
                {['low', 'medium', 'high', 'xhigh', 'max'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              单账号间隔（分钟）
              {s.scheduleType === 'interval' ? (
                <input
                  type="number"
                  min={1}
                  max={10080}
                  value={current.intervalMinutes || ''}
                  onChange={(e) => change({ intervalMinutes: Number(e.target.value) })}
                />
              ) : (
                <span className="ci-read">{interval}</span>
              )}
            </label>
            <label>
              最大并发测试数
              <input
                type="number"
                min={1}
                max={16}
                value={current.concurrency || ''}
                onChange={(e) => change({ concurrency: Number(e.target.value) })}
              />
            </label>
            <label>
              视觉裁判来源
              <button type="button" className="ci-read" onClick={() => open('judge')}>
                {provider || '选择来源'} · 配置
              </button>
            </label>
            <label>
              本机 API 服务状态
              <span className="ci-read">
                <i className="ci-dot" style={running ? undefined : { color: 'var(--mut)' }} />
                {running === undefined ? '状态未知' : running ? '运行中' : '未运行'}
              </span>
            </label>
            <label>
              裁判视觉模型名
              <button type="button" className="ci-read" onClick={() => open('judge')}>
                {model || '选择模型'} · 修改
              </button>
            </label>
          </fieldset>
          <div className="ci-flex ci-editorfoot">
            <Button disabled={!writer || busy || !!stale} onClick={() => open('save')}>
              测试题目 ·{' '}
              {ext?.policy.mode === 'drawing'
                ? '静态绘图'
                : questionLabel(ext?.policy.benchmark || s.bankMode)}
            </Button>
            <Button kind="flat" onClick={() => useCodexPelicanStore.getState().open([])}>
              原生账号测智
            </Button>
            <small>动画、糖果推理和自由提问可在原生账号测智中手动对比。</small>
          </div>
          <div className="ci-flex ci-editorfoot">
            {!pool.readOnly && (
              <>
                <Button kind="primary" disabled={!writer || busy || !!stale} onClick={() => open('save')}>
                  保存配置
                </Button>
                <Button icon={Eye} disabled={busy} onClick={() => open('judge')}>
                  测试视觉裁判连通性
                </Button>
                {draft && (
                  <Button kind="flat" onClick={() => edit(undefined)}>
                    放弃修改
                  </Button>
                )}
              </>
            )}
            <small>
              上次巡检 {clock(q.lastCheckAt)} · 下次 {q.enabled ? clock(q.nextCheckAt) : '暂停'}
            </small>
          </div>
        </>
      )}
      {stale && (
        <div role="alert" className="ci-feedback">
          助手设置或成员范围已变化，请放弃修改后重新核对。
        </div>
      )}
      {!ext && <p className="ci-notice">旧版助手仅支持原有客观题，视觉评分和独立复测需要助手扩展。</p>}
      {!pool.readOnly && ext && (!ext.initialized || ext.needsReview || ext.scopeChanged) && (
        <p className="ci-notice">
          {ext.needsReview
            ? '策略或评分服务已变化，新增检测与处置暂停。'
            : ext.initialized
              ? '新成员尚未加入巡检。'
              : '首次使用请核对检测范围。手动检测无需开启定时巡检。'}
          请在「保存配置」中确认题库、绘图与处置策略。
        </p>
      )}
      {writer && (dialog === 'save' || dialog === 'toggle') && (
        <Drawer title={labelText('inspectionSettings', '巡检设置')} close={() => open(undefined)}>
          <SettingsForm
            presets={presets}
            quality={q}
            draft={draft}
            toggle={dialog === 'toggle'}
            done={() => {
              edit(undefined);
              open(undefined);
              refresh();
            }}
          />
        </Drawer>
      )}
      {dialog === 'judge' && (
        <Drawer title="视觉裁判连通性" close={() => open(undefined)}>
          {ext ? (
            <JudgeForm presets={presets} ext={ext} model={current.model} refresh={refresh} />
          ) : (
            <p>需要更新本机助手扩展。</p>
          )}
        </Drawer>
      )}
    </section>
  );
}

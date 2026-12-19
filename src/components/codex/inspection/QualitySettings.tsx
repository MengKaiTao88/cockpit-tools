import { useCodexPelicanStore } from '../../../stores/useCodexPelicanStore';
import { isPelicanRunning } from '../../../types/codexPelican';
import { questionLabel } from './benchmarks';
import { ModelPicker, useInspectionPresets } from './ModelPicker';
import { useState } from 'react';
import { Brain, ChevronDown, ChevronUp, Eye, Play, Power, RefreshCw, Square, Trash2 } from 'lucide-react';
import type { Pool } from './inspection';
import { SettingsForm, type Draft, type Selections } from './SettingsForm';
import { JudgeForm } from './JudgeForm';
import { AnimationForm } from './AnimationForm';
import { useAnimation, pauseAnimation } from './animationRunner';
import type { Directory } from './useDirectory';
import { Drawer } from './Drawer';
import { labelText } from './labels';
import { Button, Header, Tag, clock, type Tone, toneClass } from './WorkspaceUI';

// Session-only selections. Never cache custom prompts, credentials, scope or consent.
type Pending = Selections & { baseline: string; version?: string };
let pending: Pending | undefined;
type Props = {
  people: Directory;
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
  people,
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
  const [draft, edit] = useState<Pending | undefined>(() => pending);
  const [expanded, expand] = useState(true);
  const animation = useAnimation();
  const nativeRunning = useCodexPelicanStore(s => isPelicanRunning(s.active));
  const [dialog, open] = useState<'save' | 'toggle' | 'judge' | 'animation'>();
  const baseline = JSON.stringify([s, ext?.policy, q.enabled, ext?.initialized]);
  const stale = draft && baseline !== draft.baseline;
  const current = draft?.edit ?? initial;
  const selections = draft?.policy && draft.version !== ext?.version
    ? { ...draft, policy: { ...draft.policy, vision: false, isolate: false, restore: false } }
    : draft;
  const remember = (value: Selections) => {
    pending = { ...value, baseline: draft?.baseline ?? baseline, version: ext?.version };
    edit(pending);
  };
  const discard = () => {
    pending = undefined;
    edit(undefined);
  };
  const change = (patch: Partial<Draft>) => {
    remember({ edit: { bankMode: s.bankMode, ...current, ...patch }, policy: selections?.policy });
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
        后台巡检 · 请求 {s.model}（{s.effort}）逐个检查有额度的账号。
        {ext?.initialized ? '低分先复测，网络失败不计入降智。' : '当前沿用原助手策略。'}
        {ext?.provider && (ext.policy.vision ? ' 视觉评分已开启。' : ' 已配置裁判，巡检尚未开启视觉评分。')}
      </p>
      <div className="ci-flex ci-commands">
        {!pool.readOnly && (
          <>
            <Button icon={Square} onClick={stop}>
              停止后台检测{testing ? ' (' + testing + ')' : ''}
            </Button>
            <Button
              icon={Play}
              kind="primary"
              disabled={!writer || busy || !!stale || !!animation.next || nativeRunning}
              onClick={() =>
                draft || (ext && (!ext.initialized || ext.needsReview || ext.scopeChanged)) ? open('save') : check()
              }
            >
              立即测试全部有额度账号
            </Button>
          </>
        )}
        <Button onClick={() => open('animation')} disabled={busy}>
          原生鹈鹕动画
        </Button>
        <Button icon={RefreshCw} onClick={refresh}>
          {labelText('refresh', '刷新')}
        </Button>
        {!pool.readOnly && (
          <Button icon={Trash2} disabled={busy} onClick={clear}>
            清空记录
          </Button>
        )}
      </div>
      {animation.next && <div className="ci-flex ci-notice">
        原生动画 · {animation.plan?.keys.length} 个账号 · 下次 {clock(animation.next)}
        <Button onClick={pauseAnimation}>暂停动画计划</Button>
      </div>}
      {animation.message && <small role="status">原生动画 · {animation.message}</small>}
      {nativeRunning && <p className="ci-notice">原生测智执行中，请在原生结果页查看进度或停止。后台批量检测暂不可用。</p>}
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
              {(selections?.policy ?? ext?.policy)?.mode === 'drawing'
                ? '静态绘图'
                : questionLabel((selections?.policy ?? ext?.policy)?.benchmark || draft?.edit.bankMode || s.bankMode)}
            </Button>
            <Button kind="flat" onClick={() => useCodexPelicanStore.getState().open([])}>
              原生账号测智
            </Button>
            <small>原生动画独立运行，视觉裁判仅用于静态绘图。</small>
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
                  <Button kind="flat" onClick={discard}>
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
      {draft && !stale && <p className="ci-notice">选择已暂存，尚未生效。请在「保存配置」中核对并保存。关闭软件后仅保留已保存的设置。</p>}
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
            animation={() => open('animation')}
            animationEnabled={!!animation.next}
            presets={presets}
            quality={q}
            draft={selections}
            remember={remember}
            toggle={dialog === 'toggle'}
            done={() => {
              discard();
              open(undefined);
              refresh();
            }}
          />
        </Drawer>
      )}
      {dialog === 'animation' && (
        <Drawer title="原生鹈鹕动画" close={() => open(undefined)}>
          <AnimationForm pool={pool} people={people} defaults={current} presets={presets}
            close={() => open(undefined)} />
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

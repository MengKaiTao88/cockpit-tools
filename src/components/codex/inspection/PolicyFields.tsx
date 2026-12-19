import { mixed } from './benchmarks';
import { labelText } from './labels';
import type { Extension, Policy, Settings } from './inspection';

export function estimate(policy: Policy, bank: string, custom: number, count: number) {
  const questions = policy.benchmark ? (policy.benchmark === mixed ? 3 : 1) : (bank === 'custom' ? 0 : 3) + (bank === 'builtin' ? 0 : custom);
  const probes = (policy.mode === 'drawing' ? 0 : questions) + (policy.mode === 'objective' ? 0 : 1);
  return labelText('cost', '{{targets}} 个账号 · 每轮最多 {{probes}} 次检测、{{scores}} 次视觉评分。每个异常账号最多追加 {{retests}} 轮复测。实际费用取决于模型和用量。', {
    targets: count, probes: count * probes, scores: policy.vision ? count : 0, retests: policy.maxRetests,
  });
}

const limits = [
  ['questionTimeoutSeconds', '单题超时（秒）', 10, 1800], ['threshold', '视觉低于（分）', 1, 10],
  ['degradeThreshold', '连续异常次数', 2, 20], ['confirmMinutes', '复测间隔（分）', 1, 1440],
  ['maxRetests', '复测上限（次）', 1, 10], ['recoverThreshold', '连续通过次数', 2, 20],
  ['recoveryMinutes', '恢复观察间隔（分）', 1, 1440],
] as const;

export function PolicyFields({ ext, policy, change, settings, bank, animation }: {
  animation: () => void;
  ext: Extension; policy: Policy; change: (p: Policy) => void; settings: Settings; bank: string;
}) {
  const drawing = policy.mode !== 'objective';
  const single = (policy.benchmark && policy.benchmark !== mixed) || (bank === 'custom' && settings.customCount <= 1);
  const canAct = !single && (policy.mode === 'objective' || (policy.mode === 'both' && policy.vision));
  const update = (patch: Partial<Policy>) => change({ ...policy, ...patch });
  return <>
    <fieldset>
      <label>{labelText('mode', '检测内容')}<select value={policy.mode} onChange={e => e.target.value === 'animation' ? animation() : update({
        benchmark: e.target.value === 'drawing' ? undefined : policy.benchmark,
        mode: e.target.value as Policy['mode'], vision: false, isolate: false, restore: false,
      })}>
        <option value="objective">{labelText('objective', '客观题')}</option><option value="drawing">静态鹈鹕绘图</option>
        <option value="animation">原生鹈鹕动画（独立设置）</option>
        <option value="both">{labelText('both', '客观题 + 绘图')}</option>
      </select></label>
      {limits.map(([key, label, min, max]) => <label key={key}>{labelText(key, label)}
        <input type="number" required min={min} max={max} value={policy[key] || ''}
          onChange={e => update({ [key]: Number(e.target.value) })} />
      </label>)}
    </fieldset>
    {drawing && <label><input type="checkbox" disabled={!ext.provider} checked={policy.vision}
      onChange={e => update({ vision: e.target.checked, isolate: false, restore: false })} />
      {ext.provider ? labelText('send', '发送本轮合成题图、轮次标识及评分要求到 {{recipient}}，可能产生费用', { recipient: ext.provider })
        : '未配置视觉模型。请先在主页的「视觉裁判来源」中配置。'}</label>}
    {drawing && <small>{policy.vision ? '已开启视觉评分。' : '仅生成图片，不调用视觉裁判，不会自动评分。'}</small>}
    {single && <small>单题仅供观察，不能自动隔离或恢复账号。</small>}
    <div className="inspection-line">
      <label><input type="checkbox" checked={policy.isolate} disabled={!canAct}
        onChange={e => update({ isolate: e.target.checked })} /> {labelText('isolate', '自动隔离')}</label>
      <label><input type="checkbox" checked={policy.restore} disabled={!canAct}
        onChange={e => update({ restore: e.target.checked })} /> {labelText('restore', '自动恢复本策略隔离的账号')}</label>
    </div>
    <div>{labelText('scope', '计划范围沿用助手分组，跳过暂停、保护和授权异常的账号。「仅看已选」只筛选显示。')}
      {estimate(policy, bank, settings.customCount, ext.targets)}</div>
    <div>{!ext.initialized && settings.actionEnabled && '旧助手允许自动处置，保存将改用下方确认的策略。'}
      {settings.errorPolicy === 'fail' && '旧策略把请求失败计为异常，保存后改为仅记录。'}
      {policy.isolate || policy.restore ? '将按确认的策略改变账号池成员。' : '仅监测，不改变账号池成员。'}
      保存会将助手改为有限并发、请求失败仅记录，恢复间隔上限为 {Math.max(settings.recoveryMaxMinutes || 0, policy.recoveryMinutes)} 分钟。
      仅视觉异常不隔离。更换模型、题库或量表后重新累计。</div>
  </>;
}

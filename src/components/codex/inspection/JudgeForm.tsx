import { ModelPicker, type Presets } from './ModelPicker';
import { useRef, useState } from 'react';
import type { Extension, JudgeSource, Visual, Pool } from './inspection';
import { Button } from './WorkspaceUI';
import { request } from './service';
import { usageText } from './Evidence';

export function JudgeForm({
  ext,
  model,
  refresh,
  presets,
}: {
  presets: Presets;
  ext: Extension;
  model: string;
  refresh: () => void;
}) {
  const [source, pick] = useState<JudgeSource>(ext.judge?.source ?? 'local');
  const [local, edit] = useState(
    ext.judge?.source === 'local' ? ext.provider?.split(' / ')[1] || model : model,
  );
  const preset = ext.judge?.preset;
  const selected = source === 'local' ? local.trim() : preset?.split(' / ')[1] || '';
  const [busy, wait] = useState(false),
    [message, report] = useState('');
  const lock = useRef(false);
  const invalid = !/^[a-zA-Z0-9][\w.-]{0,95}$/.test(selected);
  async function submit(test: boolean) {
    if (lock.current || invalid) return;
    lock.current = true;
    wait(true);
    report('');
    try {
      const query = {
        kind: 'judge',
        source,
        model: selected,
        confirmed: true,
        version: ext.version,
        test,
      } as const;
      if (test) {
        const result = await request<Visual>(query);
        report(
          (result.reason === 'scored'
            ? '测试成功 · ' + result.source + ' · ' + result.score + '/10'
            : result.reason === 'unsafe_image'
              ? '测试图生成失败，请检查助手绘图组件。'
              : result.reason === 'invalid_score'
                ? '已收到响应，评分格式不正确。'
                        : '未得到有效评分，请核对视觉能力、API 连接和模型额度。') +
            (result.durationMs != null ? ' · ' + usageText(result.tokens, result.durationMs) : ''),
        );
      } else {
        const saved = await request<Pool>(query);
        report(
          '已保存裁判 · ' +
            saved.quality.inspection?.provider +
            '。请在「保存配置」中选择绘图并确认视觉评分。',
        );
        refresh();
      }
    } catch (e) {
      report(
        e === 'changed'
          ? '无法使用该来源，请确认本机 API 已启用、巡检空闲且配置未变化。'
          : '未确认结果，请核对助手连接。不会自动重试。',
      );
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  if (!ext.judge) return <p>助手尚未支持独立测试，请更新本机助手扩展。</p>;
  return (
    <div className="ci-app">
      <fieldset className="ci-fields" disabled={busy}>
        <label>
          视觉裁判来源
          <select
            value={source}
            onChange={(e) => {
              pick(e.target.value as JudgeSource);
              report('');
            }}
          >
            <option value="local">Cockpit 本机 API</option>
            {preset && <option value="preset">助手预设 · {preset}</option>}
          </select>
        </label>
        {source === 'local' ? (
          <ModelPicker
            label="裁判视觉模型名"
            model={local}
            presets={presets}
            judge
            change={(p) => {
              edit(p.model);
              report('');
            }}
          />
        ) : (
          <label>
            裁判视觉模型名<span>{selected}</span>
          </label>
        )}
      </fieldset>
      <p>
        {source === 'local'
          ? '可输入本机 API 支持的视觉模型。预设来自账号测智，视觉能力以实际测试为准。测试将经过本机网关，可能使用账号池额度。'
          : '测试将发往所选助手预设。'}
      </p>
      <p>测试仅发送一张合成图片和评分要求，调用一次模型，可能产生费用。不会启动账号巡检或保存修改。</p>
      <p>保存只更改裁判。更换已启用的裁判后，需要重新确认巡检策略。</p>
      {invalid && <p role="alert">请填写模型名称，仅限字母、数字、点、下划线和短横线。</p>}
      <div className="ci-flex">
        <Button disabled={busy || invalid} onClick={() => void submit(true)}>
          确认测试一次
        </Button>
        <Button kind="primary" disabled={busy || invalid} onClick={() => void submit(false)}>
          保存裁判
        </Button>
      </div>
      <p role="status">{busy ? '处理中，请稍候…' : message}</p>
    </div>
  );
}

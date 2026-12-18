import { useEffect, useState } from 'react';
import type { CodexWakeupModelPreset } from '../../../types/codexWakeup';
import { getCodexWakeupState } from '../../../services/codexWakeupService';

export type Presets = CodexWakeupModelPreset[] | undefined;
export function useInspectionPresets() {
  const [presets, set] = useState<Presets>();
  useEffect(() => {
    let active = true;
    void getCodexWakeupState()
      .then((state) => {
        if (active) set(state.model_presets);
      })
      .catch(() => {
        if (active) set([]);
      });
    return () => {
      active = false;
    };
  }, []);
  return presets;
}
const supported = ['low', 'medium', 'high', 'xhigh', 'max'];
export function ModelPicker({
  label,
  model,
  presets,
  change,
  judge = false,
}: {
  label: string;
  model: string;
  presets: Presets;
  judge?: boolean;
  change: (patch: { model: string; effort?: string }) => void;
}) {
  const max = judge ? 96 : 101;
  const choices =
    presets?.filter((p) => p.model?.length <= max && /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(p.model)) ?? [];
  return (
    <div className="ci-model-picker">
      <label>
        {label}
        <input
          required
          maxLength={max}
          pattern={'[a-zA-Z0-9][a-zA-Z0-9._\\-]*'}
          value={model}
          onChange={(e) => change({ model: e.target.value })}
        />
      </label>
      <select
        aria-label={label + '预设'}
        disabled={!choices.length}
        value={choices.some((p) => p.model === model) ? model : ''}
        onChange={(e) => {
          const preset = choices.find((p) => p.model === e.target.value);
          if (!preset) return;
          const effort = [preset.default_reasoning_effort, ...preset.allowed_reasoning_efforts].find((v) =>
            supported.includes(v),
          );
          change(judge || !effort ? { model: preset.model } : { model: preset.model, effort });
        }}
      >
        <option value="" disabled>
          {!presets ? '读取模型中…' : choices.length ? '选择现有模型' : '暂无预设，可手填'}
        </option>
        {choices.map((p) => (
          <option key={p.id} value={p.model}>
            {p.name || p.model}
          </option>
        ))}
      </select>
    </div>
  );
}

import i18n from 'i18next';
import { SELECTABLE_SCORED_BENCHMARKS } from '../pelican/benchmarks/benchmarkCases';
import { pelicanBenchmarkLabel } from '../pelican/pelicanBenchmarks';

export const mixed = 'cockpitMixed';
export const nativeIds = [mixed, ...SELECTABLE_SCORED_BENCHMARKS.map((q) => q.id)];

export function questionLabel(id: string) {
  switch (id) {
    case mixed:
      return '推荐组合 · SimpleBench 两题 + Cockpit 精确计算';
    case 'builtin':
      return '助手内置 · 每轮 3 题';
    case 'custom':
      return '已有自定义题';
    case 'combined':
      return '助手内置与自定义';
    default:
      return nativeIds.includes(id)
        ? pelicanBenchmarkLabel(id, (key, opts) =>
            i18n.isInitialized ? i18n.t(key, { ...opts, defaultValue: id }) : id,
          )
        : '题目不可用';
  }
}

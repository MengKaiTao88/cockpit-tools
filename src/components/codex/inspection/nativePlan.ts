import { CODEX_PELICAN_MAX_CONCURRENCY } from '../../../types/codexPelican';
import { checkScope, type Pool } from './inspection';
import type { Directory } from './useDirectory';

export type AnimationPlan = {
  model: string;
  effort: string;
  concurrency: number;
  minutes: number;
  keys: string[];
};

export function validPlan(p: AnimationPlan) {
  return !!p && typeof p.model === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}$/.test(p.model)
    && ['low', 'medium', 'high', 'xhigh', 'max'].includes(p.effort)
    && Number.isInteger(p.concurrency) && p.concurrency >= 1 && p.concurrency <= CODEX_PELICAN_MAX_CONCURRENCY
    && Number.isInteger(p.minutes) && p.minutes >= 1 && p.minutes <= 10080
    && Array.isArray(p.keys) && p.keys.length > 0 && p.keys.length <= 200
    && p.keys.every(k => typeof k === 'string' && /^[0-9a-f]{64}$/.test(k))
    && new Set(p.keys).size === p.keys.length;
}

export function animationScope(people: Directory, pool: Pool) {
  const { skipped, targets } = checkScope(pool.quality.records, new Map([...people].map(([k,p]) => [k,p.hasQuota])));
  const accepted = new Set(targets.map(row => row.id));
  return [...people.values()].map(p => {
    const reason = p.requiresAuth ? '需重新授权'
      : p.hasQuota === undefined ? '额度未知' : !p.hasQuota ? '额度不足'
      : p.inApi === undefined ? '成员状态未知'
      : skipped.get(p.key) || (p.inApi && !accepted.has(p.key) ? '成员尚未同步' : '');
    return { ...p, reason };
  });
}

export function animationBlock(pool: Pool) {
  const q = pool.quality;
  if (!pool.connected || pool.readOnly) return '后台断连或只读';
  if (q.enabled) return '请先暂停后台定时智力巡检，避免重复用量';
  if (q.running || q.records.some(r => r.queued || r.checking)) return '后台检测正在执行或排队';
  return '';
}

// Reserve the next slot before any asynchronous work. Never replay an elapsed slot.
export function nextSlot(now: number, due: number, minutes: number, startup: boolean) {
  if (now < due) return;
  return { run: !startup && now - due < 60_000, next: now + minutes * 60_000 };
}

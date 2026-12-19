import { useSyncExternalStore } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { activePelican, startPelican } from '../../../services/codexPelicanService';
import { useCodexPelicanStore } from '../../../stores/useCodexPelicanStore';
import { CODEX_PELICAN_DEFAULT_PROMPT, isPelicanRunning } from '../../../types/codexPelican';
import type { CodexAccount } from '../../../types/codex';
import type { CodexLocalAccessState } from '../../../types/codexLocalAccess';
import { accountKey, request } from './service';
import { directory } from './useDirectory';
import { animationBlock, animationScope, validPlan, nextSlot, type AnimationPlan } from './nativePlan';
import type { Pool } from './inspection';

type Snapshot = { plan?: AnimationPlan; next?: number; batch?: string; at?: number; message?: string };
const storageKey = 'inspection.pelican.animation.v1';
function restore(): Snapshot {
  try {
    const s = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (s && validPlan(s.plan)) {
      return { plan: s.plan, next: Number.isSafeInteger(s.next) && s.next > 0 ? s.next : undefined,
        batch: typeof s.batch === 'string' ? s.batch : undefined,
        at: Number.isSafeInteger(s.at) ? s.at : undefined,
        message: typeof s.message === 'string' ? s.message : undefined };
    }
  } catch { /* Disabled unless a complete plan can be read. */ }
  return {};
}
let state = restore();
let pending = false;
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export const useAnimation = () => useSyncExternalStore(subscribe, () => state);
function save(next: Snapshot) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
    state = next;
  } catch {
    state = { ...next, next: undefined, message: '无法保存，请检查本机存储。已暂停本次会话的计划。' };
    try { localStorage.removeItem(storageKey); } catch { /* Keep the in-memory stop. */ }
  }
  listeners.forEach(f => f());
  return state === next;
}

export const pauseAnimation = () => save({ ...state, next: undefined, message: '计划已暂停，不影响已提交的批次。' });
export function scheduleAnimation(plan: AnimationPlan) {
  if (pending || !validPlan(plan)) return false;
  return save({ ...state, plan, next: Date.now() + plan.minutes * 60_000, message: '计划已保存，首次执行在一个周期后。' });
}

export async function runAnimation(plan: AnimationPlan, manual: boolean) {
  if (pending || !validPlan(plan)) return '正在提交或配置无效';
  const snapshot = state;
  if (!manual && (!snapshot.next || snapshot.plan !== plan)) return '计划已变更';
  pending = true;
  let submitted = false;
  try {
    const [accounts, access] = await Promise.all([
      invoke<CodexAccount[]>('list_codex_accounts'),
      invoke<CodexLocalAccessState>('codex_local_access_get_state'),
    ]);
    const people = await directory({ accounts, apiIds: access.collection?.accountIds, privacy: true });
    const ids = new Map(await Promise.all(accounts.map(async a => [await accountKey(a.id), a.id] as const)));
    const [pool, active] = await Promise.all([request<Pool>({ kind: 'pool' }), activePelican()]);
    const blocked = animationBlock(pool);
    if (blocked) return blocked;
    const store = useCodexPelicanStore.getState();
    if (isPelicanRunning(active) || store.starting || (!manual && store.visible)) return '原生测智正在使用';
    const scope = new Map(animationScope(people,pool).map(p => [p.key,p]));
    const eligible = plan.keys.filter(k => scope.has(k) && !scope.get(k)?.reason && ids.has(k));
    if (!eligible.length || (manual && eligible.length !== plan.keys.length))
      return '账号或额度已变化，请刷新并重新核对范围';
    if (state !== snapshot) return '计划已变更';
    submitted = true;
    const batch = await startPelican({
      accountIds: eligible.map(k => ids.get(k)!),
      prompt: CODEX_PELICAN_DEFAULT_PROMPT, model: plan.model, effort: plan.effort, concurrency: plan.concurrency,
    });
    if (manual) store.resumeBatch(batch);
    else {
      // A completed manual batch may still own activation. Transfer only
      // progress tracking, preserving the user's current view and visibility.
      useCodexPelicanStore.setState(s => ({
        activatedBatchId: batch.id,
        active: s.active?.id === batch.id && s.active.revision > batch.revision ? s.active : batch,
      }));
    }
    save({ ...state, plan: state.next ? state.plan : plan, batch: batch.id, at: Date.now(),
      message: `已提交 ${eligible.length} / ${plan.keys.length} 个账号` +
        (eligible.length < plan.keys.length ? '，其余账号不可用，未补跑。' : '。') });
    return '';
  } catch {
    return submitted ? '提交结果未确认，请查看原生历史，不会自动重试' : '无法核对后台或账号状态';
  } finally { pending = false; }
}

export async function tickAnimation(startup = false) {
  const { plan, next } = state;
  if (!plan || !next) return;
  const slot = nextSlot(Date.now(), next, plan.minutes, startup);
  if (!slot) return;
  const reserved = { ...state, next: slot.next, message: slot.run ? '核对本轮范围中' : '已跳过错过的轮次。' };
  if (!save(reserved) || !slot.run) return;
  const reason = await runAnimation(plan, false);
  if (reason && state === reserved) save({ ...state, message: `本轮跳过 · ${reason}` });
}

export function startAnimationTimer() {
  void tickAnimation(true);
  const timer = window.setInterval(() => void tickAnimation(), 15_000);
  return () => window.clearInterval(timer);
}

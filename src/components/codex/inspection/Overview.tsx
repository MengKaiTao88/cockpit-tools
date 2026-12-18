import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { filterAndSortCodexOverviewAccounts } from '../../../utils/codexAccountOverview';
import { accountKey, request } from './service';
import { authState } from './Patrol';
import { qualityState, type Pool } from './inspection';
import { labelText } from './labels';

type Badge = {
  key: string; text: string; at: number | null; attention: boolean; checking: boolean; mode: 'quality' | 'auth';
};
const Context = createContext<{ items: Map<string, Badge>; open: (badge: Badge) => void } | null>(null);
export const SummaryProvider = Context.Provider;

export function inspectedAccounts(options: Parameters<typeof filterAndSortCodexOverviewAccounts>[0], matches: ReadonlySet<string> | null) {
  if (!matches) return filterAndSortCodexOverviewAccounts(options);
  return filterAndSortCodexOverviewAccounts({ ...options, accounts: options.accounts.filter(a => matches.has(a.id)) });
}

async function summaries(ids: string[]) {
  const pool = await request<Pool>({ kind: 'pool' });
  if (!pool.connected) throw Error('offline');
  const quality = new Map(pool.quality.records.map(r => [r.id, r]));
  const auth = new Map(pool.auth.records.map(r => [r.id, r]));
  const items = new Map<string, Badge>();
  await Promise.all(ids.map(async id => {
    const key = await accountKey(id);
    const q = quality.get(key);
    const a = auth.get(key);
    const checking = !!(q?.checking || q?.queued);
    const needsAuth = a && !['healthy', 'recovered'].includes(a.stage);
    const attention = !!(needsAuth || q?.failStreak || q?.canReconcile ||
      (q && q.phase !== 'active') || ['review', 'suggested', 'retest', 'isolated'].includes(q?.inspectionStatus ?? ''));
    if (q || a) {
      const useAuth = needsAuth || !q;
      const state = q && qualityState(q);
      items.set(id, { key, checking, attention, mode: useAuth ? 'auth' : 'quality',
        at: useAuth ? a?.recoveredAt ?? a?.observedAt ?? null : q?.lastCheckedAt ?? null,
        text: useAuth && a ? authState(a) : state || '未知' });
    }
  }));
  return items;
}

// One read for the visible overview, never a timer or a per-row request.
export function useInspectionOverview(accounts: readonly { id: string }[], active: boolean) {
  const [items, setItems] = useState(new Map<string, Badge>());
  const [filter, select] = useState<'all' | 'attention' | 'checking'>('all');
  const [revision, bump] = useState(0);
  const ids = useMemo(() => JSON.stringify(accounts.map(a => a.id)), [accounts]);
  useEffect(() => {
    if (!active) return;
    if (ids === '[]') { setItems(new Map()); select('all'); return; }
    let disposed = false;
    void summaries(JSON.parse(ids)).then(values => {
      if (!disposed) setItems(values);
    }).catch(() => {
      if (!disposed) { setItems(new Map()); select('all'); }
    });
    return () => { disposed = true; };
  }, [active, ids, revision]);
  const matching = useMemo(() => filter === 'all' ? null :
    new Set([...items].filter(([, item]) => item[filter]).map(([id]) => id)), [filter, items]);
  return { items, matching, select, filter, refresh: () => bump(n => n + 1) };
}
export type Overview = ReturnType<typeof useInspectionOverview>;
export function SummaryFilters({ overview }: { overview: Overview }) {
  if (!overview.items.size && !overview.matching) return null;
  return <div className="inspection-tabs inspection-line inspection-filters">
    {(['all', 'attention', 'checking'] as const).map(key =>
      <button type="button" key={key} aria-pressed={overview.filter === key} onClick={() => overview.select(key)}>
        {labelText(key, { all: '全部', attention: '需处理', checking: '检测中' }[key])}
      </button>)}
  </div>;
}
export function InspectionBadge({ id }: { id: string }) {
  const context = useContext(Context);
  const item = context?.items.get(id);
  if (!context) return null;
  if (!item) return <span className="inspection-unknown">{labelText('unknown', '巡检未知')}</span>;
  const stamp = item.at ? new Date(item.at) : null;
  return <button type="button" className="inspection-badge" data-alert={item.attention}
    title={item.text + ' · ' + (stamp?.toLocaleString() ?? '时间未知')} aria-label={labelText('showHistory', '查看账号历史')}
    onClick={e => { e.stopPropagation(); context.open(item); }}>
    {item.text} {stamp && <time>{stamp.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}</time>}
  </button>;
}

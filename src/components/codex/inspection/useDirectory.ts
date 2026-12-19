import { confirmedOrders } from './orders';
import { useEffect, useState } from 'react';
import {
  getCodexQuotaWindows,
  isCodexApiKeyAccount,
  isCodexWebSessionAccount,
  type CodexAccount,
} from '../../../types/codex';
import { accountKey } from './service';
import { labelText } from './labels';

export type DirectorySource = {
  accounts: readonly CodexAccount[];
  groups?: readonly { accountIds: readonly string[]; name: string }[];
  apiIds?: readonly string[];
  privacy?: boolean;
  selected?: ReadonlySet<string>;
};
export type Person = {
  orders?: string[];
  key: string;
  label: string;
  group: string;
  plan: string;
  quota: string;
  hasQuota?: boolean;
  requiresAuth?: boolean;
  selected?: boolean;
  inApi?: boolean;
};
export type Directory = Map<string, Person>;
export function unknownPerson(key: string): Person {
  return {
    key,
    label: labelText('account', '账号') + ' · ' + key.slice(0, 6),
    group: '',
    plan: '',
    quota: '',
  };
}
export async function directory({
  accounts,
  groups,
  apiIds,
  privacy,
  selected,
}: DirectorySource): Promise<Directory> {
  const api = apiIds && new Set(apiIds);
  const names = new Map<string, string>();
  groups?.forEach((group, i) => {
    // Only local, non-identifying folder labels may be displayed on a card.
    const safe = !privacy && /^[\p{Script=Han}A-Za-z _-]{1,20}$/u.test(group.name);
    for (const id of group.accountIds)
      if (!names.has(id)) names.set(id, safe ? group.name : '分组 ' + (i + 1));
  });
  const rows = await Promise.all(
    accounts
      .filter((a) => !isCodexApiKeyAccount(a) && !isCodexWebSessionAccount(a))
      .map(async (a) => {
        const key = await accountKey(a.id);
        const prefix = !privacy && a.email && /^[a-z0-9]/i.test(a.email) ? a.email[0] : '';
        const wins = a.quota && !a.quota_error ? getCodexQuotaWindows(a.quota) : [];
        const plan = (a.plan_type || a.auth_file_plan_type || '').toUpperCase();
        const card: Person = {
          orders: confirmedOrders(a.account_note ?? ''),
          key,
          label: (prefix ? prefix + '***' : '账号') + ' · ' + key.slice(0, 6),
          group: names.get(a.id) ?? '',
          plan: ['PLUS', 'TEAM', 'PRO', 'FREE', 'BUSINESS', 'ENTERPRISE', 'GO', 'EDU'].includes(plan)
            ? plan
            : '',
          inApi: api?.has(a.id),
          selected: selected?.has(a.id),
          quota: wins
            .map((w) => (w.label === 'Weekly' ? '周' : w.label) + ' ' + w.percentage + '%')
            .join(' · '),
          hasQuota: wins.length ? wins.every((w) => w.percentage > 0) : undefined,
          requiresAuth: !!a.requires_reauth,
        };
        return [key, card] as const;
      }),
  );
  return new Map(rows);
}

// The view receives the projection only. No raw account, credential or email is cached here.
export function useDirectory({ accounts, groups, apiIds, privacy, selected }: DirectorySource) {
  const [snapshot, set] = useState<{ privacy?: boolean; people: Directory }>();
  useEffect(() => {
    let stale = false;
    void directory({ accounts, groups, apiIds, privacy, selected })
      .then((people) => {
        if (!stale) set({ people, privacy });
      })
      .catch(() => {
        if (!stale) set({ people: new Map(), privacy });
      });
    return () => {
      stale = true;
    };
  }, [accounts, groups, apiIds, privacy, selected]);
  return snapshot?.privacy === privacy ? snapshot?.people : undefined;
}

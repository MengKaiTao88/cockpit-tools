import { accountKey } from './service';
import { orderText } from './orders';
import type { Order } from './inspection';

// This is a reconciliation marker only. It contains no payload that could replay a write.
const prefix = 'inspection.order.v1.';
export async function beginOrder(account: string, order: Order) {
  const section = await accountKey(orderText(order));
  const key = prefix + account + '.' + section;
  localStorage.setItem(key, 'linked');
  return () => localStorage.removeItem(key);
}
export async function pendingOrders(accounts: readonly { id: string; account_note?: string }[]) {
  const markers = Object.keys(localStorage).filter(
    (key) => key.startsWith(prefix) && localStorage.getItem(key) === 'linked',
  );
  if (!markers.length) return 0;
  const byId = new Map(
    await Promise.all(accounts.map(async (a) => [await accountKey(a.id), a.account_note ?? ''] as const)),
  );
  let count = 0;
  for (const marker of markers) {
    const [id, digest] = marker.slice(prefix.length).split('.');
    const note = byId.get(id);
    const sections =
      note
        ?.replace(/\r\n/g, '\n')
        .split('\n\n')
        .map((part) => part.trimStart())
        .filter((part) => part.startsWith('【订单信息】\n')) ?? [];
    let found = false;
    for (const section of sections)
      if ((await accountKey(section)) === digest) {
        found = true;
        break;
      }
    if (!found) count++;
  }
  return count;
}

import type { Order } from './inspection';
export type PreviewRow = { email?: string; order?: Order; error?: string };
const tags: Record<string, keyof Order> = {
  订单号: 'id',
  订单编号: 'id',
  店铺: 'shop',
  店铺名称: 'shop',
  联系邮箱: 'contact',
  下单时间: 'ordered',
  付款时间: 'paid',
  发货时间: 'shipped',
};
export function validAddress(value: string) {
  return value.length <= 254 && /^[a-z0-9._+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value);
}
function validDate(value: string) {
  if (!/^\d{4}-\d\d-\d\d[ T](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)) return false;
  const d = new Date(value.slice(0, 10) + 'T00:00:00Z');
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === value.slice(0, 10);
}
export function parseOrders(text: string): PreviewRow[] {
  if (!text.trim()) return [];
  if (text.length > 131072) return [{ error: '输入过长，请分批处理' }];
  const out: PreviewRow[] = [];
  let order: Order | undefined,
    invalid = false,
    privateSection = false;
  const emails = new Set<string>();
  function finish() {
    if (!order) return;
    if (invalid || !order.id) out.push({ error: '订单字段无效或缺少编号，请重新粘贴' });
    else if (!emails.size) out.push({ order });
    else for (const email of emails) out.push({ order, email });
    order = undefined;
    invalid = false;
    emails.clear();
  }
  for (const line of text
    .split(/\r?\n/)
    .map((v) => v.trim())
    .filter(Boolean)) {
    const field = line.match(
      /^(订单编号|订单号|店铺名称|店铺|联系邮箱|下单时间|付款时间|发货时间|账号邮箱|账号|邮箱)(?:[：:]|\s)\s*(.*)$/,
    );
    const key = field && tags[field[1]];
    if (key === 'id') {
      finish();
      privateSection = false;
    }
    if (/^(卡密|密钥|密码|验证码|2fa|token|secret|password)/i.test(line)) {
      privateSection = true;
      continue;
    }
    if (privateSection) continue;
    const value = field ? field[2] : line;
    if (key) {
      order ??= { id: '' };
      if (
        order[key] ||
        !(key === 'id'
          ? /^[A-Za-z0-9_-]{3,100}$/.test(value)
          : key === 'contact'
            ? validAddress(value)
            : key === 'shop'
              ? /^[\p{L}\p{N} ._()（）·-]{1,100}$/u.test(value)
              : validDate(value))
      )
        invalid = true;
      else order[key] = value;
    } else if (validAddress(value)) {
      if (order) emails.add(value);
      else out.push({ email: value });
    } else if (!order || field) out.push({ error: '无法识别此行，已忽略原文' });
  }
  finish();
  return out.length > 200 ? [...out.slice(0, 200), { error: '已保留前 200 条，剩余请分批处理' }] : out;
}
export function orderText(o: Order, masked = false) {
  return [
    '【订单信息】',
    '订单编号：' + o.id,
    o.shop && '店铺：' + o.shop,
    o.contact && '联系邮箱：' + (masked ? o.contact[0] + '***' : o.contact),
    o.ordered && '下单时间：' + o.ordered,
    o.paid && '付款时间：' + o.paid,
    o.shipped && '发货时间：' + o.shipped,
  ]
    .filter(Boolean)
    .join('\n');
}

export function confirmedOrders(note: string) {
  return note
    .replace(/\r\n/g, '\n')
    .split('\n\n')
    .flatMap((section) => {
      const match = section.match(/^\n*【订单信息】\n订单编号：([A-Za-z0-9_-]{3,100})(?:\n|$)/);
      return match ? [match[1]] : [];
    });
}

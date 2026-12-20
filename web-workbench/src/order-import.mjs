
const fields = [
  ["订单编号", "orderId"], ["订单号", "orderId"], ["联系邮箱", "contactEmail"],
  ["店铺名称", "shopName"], ["下单时间", "orderedAt"], ["付款时间", "paidAt"], ["发货时间", "shippedAt"],
];
const labels = new Map(fields);
const ignored = /^(?:复制(?:全部)?|导出(?:全部)?|卡密信息|卡密|已发货\s*\d+\s*\/\s*\d+)$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeOrderMetadata(value) {
  const order = {};
  for (const [, key] of fields) {
    if (typeof value?.[key] === "string" && value[key].trim()) {
      if (value[key].length > 500) throw new Error("订单字段过长");
      order[key] = value[key].trim();
    }
  }
  if (!/^[A-Za-z0-9_-]{3,100}$/.test(order.orderId || "")) throw new Error("订单编号格式不正确");
  if (order.contactEmail && !emailPattern.test(order.contactEmail)) throw new Error("订单联系邮箱格式不正确");
  for (const key of ["orderedAt", "paidAt", "shippedAt"]) {
    if (order[key] && !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?$/.test(order[key])) throw new Error("订单时间格式不正确");
  }
  return order;
}

export function parseOrderImport(value) {
  const text = String(value || "").replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const isOrder = lines.some((line) => /^(?:订单编号|订单号|卡密信息)(?:[：:\s]|$)/.test(line));
  if (!isOrder) return { isOrder: false, accountText: text, records: [] };
  const records = [];
  let order = {};
  let cardSection = false;
  const labelExpression = /^(订单编号|订单号|联系邮箱|店铺名称|下单时间|付款时间|发货时间)(?:[：:]\s*|\s+)?(.*)$/;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (/^(?:卡密信息|卡密)$/.test(line)) { cardSection = true; continue; }
    if (ignored.test(line)) continue;
    const match = labelExpression.exec(line);
    if (match) {
      if (["订单编号", "订单号"].includes(match[1])) { order = {}; cardSection = false; }
      const key = labels.get(match[1]);
      let content = match[2].trim();
      if (!content) {
        let next = index + 1;
        while (next < lines.length && /^(?:复制|复制全部|导出全部)$/.test(lines[next])) next++;
        if (next < lines.length && !labelExpression.test(lines[next]) && !ignored.test(lines[next])) {
          content = lines[next]; index = next;
        }
      }
      if (!content) throw new Error("订单中的" + match[1] + "为空，请检查复制内容");
      if (key === "orderId" && !/^[A-Za-z0-9_-]{3,100}$/.test(content)) throw new Error("订单编号格式不正确");
      if (key === "contactEmail" && !emailPattern.test(content)) throw new Error("订单联系邮箱格式不正确");
      if (key.endsWith("At") && !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?$/.test(content)) throw new Error("订单时间格式不正确");
      if (content.length > 500) throw new Error("订单字段内容过长，请检查复制内容");
      order[key] = content;
      continue;
    }
    const credential = /^([^\s@]+?@[^\s@]+?\.[^\s@]+?)(?:----|\|+|::)/.exec(line);
    if (credential && (cardSection || order.orderId)) {
      if (!order.orderId) throw new Error("卡密缺少对应订单编号，请一并复制订单信息");
      records.push({ email: credential[1].toLowerCase(), text: line, order: { ...order } });
    }
  }
  if (!records.length) throw new Error("已识别订单信息，但没有找到账号卡密，请一并粘贴邮箱、密码和 2FA 所在行");
  if (records.length > 500) throw new Error("一次最多解析 500 个账号");
  return { isOrder: true, accountText: records.map((item) => item.text).join("\n"), records };
}

export function formatOrderNote(orders = []) {
  return orders.map((order) => {
    const rows = ["订单编号　" + order.orderId];
    for (const [label, key] of fields.slice(2)) if (order[key]) rows.push(label + "　" + order[key]);
    return rows.join("\n");
  }).join("\n\n");
}

export function mergeOrderNotes(existing, addition) {
  if (!addition) return existing || "";
  if (String(existing || "").includes(addition)) return existing;
  return [String(existing || "").trim(), addition].filter(Boolean).join("\n\n");
}

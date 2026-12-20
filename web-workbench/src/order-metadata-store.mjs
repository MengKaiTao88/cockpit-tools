import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const fields = ["orderId", "contactEmail", "shopName", "orderedAt", "paidAt", "shippedAt"];
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
import {formatOrderNote} from "./order-import.mjs";

export function createOrderStore(file) {
  const entries = new Map();
  let write = Promise.resolve();
  return {
    async load() {
      try {
        const data = JSON.parse(await fs.readFile(file, "utf8"));
        for (const [email, orders] of Object.entries(data.accounts || {})) {
          if (!emailPattern.test(email) || !Array.isArray(orders)) continue;
          entries.set(email.toLowerCase(), orders.filter((order) => typeof order.orderId === "string").map((order) =>
            Object.fromEntries(fields.filter((key) => typeof order[key] === "string").map((key) => [key, order[key].slice(0, 500)]))));
        }
      } catch (error) { if (error.code !== "ENOENT") throw new Error("订单备注记录读取失败，已停止导入以免丢失订单关联"); }
    },
    get(email) { return entries.get(email.toLowerCase()) || []; },
    note(email) { return formatOrderNote(entries.get(email.toLowerCase()) || []); },
    async put(records) {
      for (const { email, order } of records) {
        const key = email.toLowerCase();
        const orders = [...entries.get(key) || []];
        const current = orders.findIndex((item) => item.orderId === order.orderId);
        if (current >= 0) orders[current] = { ...orders[current], ...order };
        else orders.push(order);
        entries.set(key, orders);
      }
      const data = JSON.stringify({ version: 1, accounts: Object.fromEntries(entries) }, null, 2);
      const save = async () => {
        await fs.mkdir(path.dirname(file), { recursive: true });
        const temporary = file + "." + crypto.randomUUID() + ".tmp";
        try { await fs.writeFile(temporary, data, { mode: 0o600 }); await fs.rename(temporary, file); }
        finally { await fs.rm(temporary, { force: true }).catch(() => {}); }
      };
      write = write.catch(() => {}).then(save);
      await write;
    },
  };
}

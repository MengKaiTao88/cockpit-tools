import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parseOrderImport, formatOrderNote, mergeOrderNotes } from "../src/order-import.mjs";
import { createOrderStore } from "../src/order-metadata-store.mjs";
const sample = (id = "TEST261214123", email = "owner@example.invalid") => [
  "订单编号", id, "复制", "联系邮箱", "contact@example.invalid", "复制", "店铺名称", "测试店铺",
  "下单时间", "2026-12-14 13:49:19", "付款时间", "2026-12-14 13:49:35", "发货时间", "2026-12-14 13:49:35",
  "卡密信息", "已发货 1/1", "复制全部", "导出全部", "卡密", "复制",
  email + "----local-test-password----JBSWY3DPEHPK3PXP",
].join("\n");
test("whole order page extracts the account while preserving metadata without including credentials in notes", () => {
  const result = parseOrderImport(sample());
  assert.equal(result.isOrder, true);
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].email, "owner@example.invalid");
  assert.equal(result.records[0].order.contactEmail, "contact@example.invalid");
  assert.equal(result.accountText.includes("contact@example.invalid"), false);
  const note = formatOrderNote(result.records.map((item) => item.order));
  assert.match(note, /TEST261214123/);
  assert.match(note, /联系邮箱　contact@example.invalid/);
  assert.equal(note.includes("local-test-password"), false);
  assert.equal(note.includes("JBSWY3DPEHPK3PXP"), false);
});
test("multiple order blocks keep their own accounts and order numbers", () => {
  const data = parseOrderImport(sample("ORDER1", "first@example.invalid") + "\n" + sample("ORDER2", "second@example.invalid"));
  assert.deepEqual(data.records.map((item) => [item.email, item.order.orderId]), [["first@example.invalid", "ORDER1"], ["second@example.invalid", "ORDER2"]]);
});
test("ordinary account input stays compatible and order-only input never creates a task from the contact email", () => {
  assert.equal(parseOrderImport("owner@example.invalid----password").isOrder, false);
  assert.throws(() => parseOrderImport("订单编号\nORDER1\n联系邮箱\ncontact@example.invalid"), /没有找到账号卡密/);
});
test("metadata persists and duplicate orders update without duplicating notes", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "tosub2-order-test-"));
  try {
    const store = createOrderStore(path.join(root, "orders.json"));
    await store.load();
    await store.put(parseOrderImport(sample()).records);
    await store.put(parseOrderImport(sample()).records);
    assert.equal(store.get("owner@example.invalid").length, 1);
    const note = store.note("owner@example.invalid");
    assert.equal(mergeOrderNotes(note, note), note);
    assert.match(mergeOrderNotes("已有备注", note), /^已有备注/);
    const restored = createOrderStore(path.join(root, "orders.json"));
    await restored.load();
    assert.equal(restored.note("owner@example.invalid"), note);
    const saved = await fs.readFile(path.join(root, "orders.json"), "utf8");
    assert.equal(saved.includes("local-test-password"), false);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

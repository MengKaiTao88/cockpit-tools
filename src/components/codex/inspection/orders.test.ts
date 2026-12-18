import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmedOrders, orderText, parseOrders } from './orders';

test('keep good rows and ignore contact addresses and the rest of private sections', () => {
  const rows = parseOrders(
    '订单编号：T-123\n联系邮箱：contact@example.invalid\n账号：one@example.invalid\n账号：two@example.invalid\n卡密：FAKE\n店铺：SECRET\nhidden@example.invalid\n订单编号：B-123\n付款时间：2026-02-30 01:23',
  );
  assert.deepEqual(
    rows.map((r) => r.email),
    ['one@example.invalid', 'two@example.invalid', undefined],
  );
  assert.ok(rows[2].error);
  assert.doesNotMatch(JSON.stringify(rows), /FAKE|SECRET|hidden/);
});
test('batch overflow preserves valid rows and warns', () => {
  const rows = parseOrders(Array.from({ length: 202 }, (_, i) => 'test' + i + '@example.invalid').join('\n'));
  assert.equal(rows.length, 201);
  assert.equal(rows[199].email, 'test199@example.invalid');
  assert.ok(rows[200].error);
});
test('only explicit order sections match after a reload', () => {
  const a = orderText({ id: 'ABC-123', shop: 'demo' });
  const b = orderText({ id: 'XYZ-000' });
  assert.deepEqual(confirmedOrders('订单编号：UNRELATED\n\n' + a + '\n\n' + b), ['ABC-123', 'XYZ-000']);
});

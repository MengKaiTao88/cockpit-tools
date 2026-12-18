import { useEffect, useRef, useState } from 'react';
import { isCodexApiKeyAccount, isCodexWebSessionAccount } from '../../../types/codex';
import type { DirectorySource } from './useDirectory';
import { Button } from './WorkspaceUI';
import { Drawer } from './Drawer';
import { accountKey, request } from './service';
import type { OrderResult } from './inspection';
import { beginOrder, pendingOrders } from './orderReceipts';
import { parseOrders, orderText, type PreviewRow } from './orders';

const labels = {
  saved: '已追加',
  existing: '已有相同订单',
  changed: '备注已变更，请重新核对',
  conflict: '订单内容冲突，请核对原备注',
  invalid: '内容不符合要求或过长',
  unknown: '结果未知，请刷新核对',
};
type Outcome = keyof typeof labels;
type Row = PreviewRow & { target: string; note: string; result?: Outcome };
type Authorization = { index: number; before: Set<string>; opened: boolean; success: boolean };
type Props = {
  adding?: boolean;
  oauthAdded?: boolean;
  source: DirectorySource;
  addAccount?: () => void;
  reload?: () => Promise<unknown>;
};
export function OrderImport({ adding, oauthAdded, source, addAccount, reload }: Props) {
  const [open, show] = useState(false);
  const [rows, set] = useState<Row[]>([]);
  const [draft, edit] = useState('');
  const [reveal, display] = useState(false);
  const [busy, wait] = useState(false);
  const [pendingCount, count] = useState<number>();
  useEffect(() => {
    if (!open || busy) return;
    let stale = false;
    pendingOrders(source.accounts)
      .then((n) => {
        if (!stale) count(n);
      })
      .catch(() => {
        if (!stale) count(-1);
      });
    return () => {
      stale = true;
    };
  }, [open, busy, source.accounts]);
  const [correction, correct] = useState<number>();
  const pending = useRef<Authorization | undefined>(undefined);
  const lock = useRef(false);
  const accounts = source.accounts.filter(
    (a) => a.authorization_status !== 'pending' && !isCodexApiKeyAccount(a) && !isCodexWebSessionAccount(a),
  );
  function select(row: PreviewRow, target: string): Row {
    const a = accounts.find((a) => a.id === target);
    const note = a?.account_note ?? '';
    const existing =
      row.order &&
      note
        .replace(/\r\n/g, '\n')
        .split('\n\n')
        .some((p) => p.trimStart() === orderText(row.order!));
    return { ...row, target, note, result: existing ? 'existing' : undefined };
  }
  function preview(text: string) {
    edit('');
    display(false);
    const parsed = parseOrders(text).map((row) => {
      const matches = accounts.filter(
        (a) => a.email?.toLowerCase() === row.email?.toLowerCase() && !!row.email,
      );
      return select(row, matches.length === 1 ? matches[0].id : '');
    });
    if (correction !== undefined) set(rows.flatMap((r, i) => (i === correction ? parsed : [r])));
    else set(parsed);
    correct(undefined);
  }
  function close() {
    if (lock.current) return;
    pending.current = undefined;
    correct(undefined);
    show(false);
    set([]);
    edit('');
    display(false);
  }
  const done = (r: Row) => r.result === 'saved' || r.result === 'existing';
  const ready = (r: Row) => r.target && r.order && !done(r) && !r.error && !r.result;
  // A cancelled or ambiguous OAuth flow always returns to review without writing.
  useEffect(() => {
    const intent = pending.current;
    if (!intent) return;
    if (adding) {
      intent.opened = true;
      if (oauthAdded) intent.success = true;
      return;
    }
    if (!intent.opened) return;
    pending.current = undefined;
    show(true);
    const row = rows[intent.index];
    const added = accounts.filter((a) => !intent.before.has(a.id));
    if (
      !intent.success ||
      !row?.email ||
      added.length !== 1 ||
      added[0].account_note ||
      added[0].email?.toLowerCase() !== row.email.toLowerCase() ||
      accounts.filter((a) => a.email?.toLowerCase() === row.email?.toLowerCase()).length !== 1
    )
      return;
    const next = rows.map((r, i) => (i === intent.index ? select(r, added[0].id) : r));
    set(next);
    void save(next, intent.index);
  }, [adding, oauthAdded, source.accounts]);
  async function save(batch = rows, only?: number) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    const versions = new Map<string, string>();
    const updated = [...batch];
    try {
      for (const [i, r] of batch.entries()) {
        if (only !== undefined && only !== i) continue;
        if (!ready(r) || !r.order) continue;
        let result: Outcome;
        try {
          const version = versions.get(r.target) ?? (await accountKey(r.note));
          const account = await accountKey(r.target);
          const finish = await beginOrder(account, r.order);
          const response = await request<OrderResult>({
            kind: 'appendOrder',
            account,
            version,
            order: r.order,
            confirmed: true,
          });
          finish();
          if (response.result === 'saved') versions.set(r.target, response.version);
          result = response.result;
        } catch (error) {
          result = error === 'changed' || error === 'conflict' || error === 'invalid' ? error : 'unknown';
        }
        updated[i] = { ...r, result };
        set([...updated]);
      }
      await reload?.().catch(() => undefined);
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  const mask = (s: string) => (reveal ? s : s.slice(0, 1) + '***');
  return (
    <>
      <Button disabled={busy || !!adding} onClick={() => show(true)}>
        多账号与订单{!open && rows.length ? ' · 继续核对' : ''}
      </Button>
      {open && (
        <Drawer title="多账号与订单" close={close}>
          <div className="ci-app ci-management">
            <p>逐行填写本人邮箱，或粘贴完整订单。只读取订单资料，卡密段落会丢弃。联系邮箱不用于匹配账号。</p>
            {pendingCount === -1 && <p role="alert">无法核对本机关联记录，已暂停写入。</p>}
            {!!pendingCount && pendingCount > 0 && (
              <p role="status">{pendingCount} 条已确认关联尚未核实备注。请重新粘贴核对，系统不会自行重试。</p>
            )}
            <fieldset className="inspection-settings" disabled={busy || pendingCount === -1}>
              {correction !== undefined && (
                <p>
                  正在纠正第 {correction + 1} 行，粘贴或填写后重新预览。
                  <Button
                    onClick={() => {
                      edit('');
                      correct(undefined);
                    }}
                  >
                    取消纠错
                  </Button>
                </p>
              )}
              <textarea
                aria-label="账号与订单"
                rows={3}
                maxLength={131072}
                autoComplete="off"
                placeholder="粘贴后直接预览，原文不会保存"
                value={draft}
                onChange={(e) => edit(e.target.value)}
                onPaste={(e) => {
                  e.preventDefault();
                  preview(e.clipboardData.getData('text/plain'));
                }}
              />
              <div className="ci-flex">
                <Button disabled={!draft.trim()} onClick={() => preview(draft)}>
                  预览输入
                </Button>
                <Button onClick={() => display(!reveal)}>{reveal ? '隐藏详情' : '核对完整内容'}</Button>
                {addAccount && (
                  <Button
                    onClick={() => {
                      correct(undefined);
                      edit('');
                      display(false);
                      show(false);
                      addAccount();
                    }}
                  >
                    官方添加账号
                  </Button>
                )}
              </div>
              <strong>
                预览 {rows.length} 条 · 可追加 {rows.filter(ready).length} 条
              </strong>
              {rows.map((r, i) => (
                <section key={i} className="ci-card ci-pad">
                  {r.email && <p>{mask(r.email)}</p>}
                  {r.error ? (
                    <p role="alert">{r.error}</p>
                  ) : (
                    <>
                      {r.order && <div style={{ whiteSpace: 'pre-wrap' }}>{orderText(r.order, !reveal)}</div>}
                      <label>
                        关联账号
                        <select
                          aria-label="关联账号"
                          value={r.target}
                          disabled={done(r)}
                          onChange={(e) => set(rows.map((x, j) => (j === i ? select(r, e.target.value) : x)))}
                        >
                          <option value="">待关联</option>
                          {accounts.map((a, n) => (
                            <option key={a.id} value={a.id}>
                              {n + 1} · {mask(a.email || '账号')}
                            </option>
                          ))}
                        </select>
                      </label>
                      {r.target && r.order && <p>原备注 {r.note.length} 字，保留并在末尾追加</p>}
                      <strong>
                        {r.result
                          ? labels[r.result]
                          : r.target
                            ? r.order
                              ? '待确认'
                              : '已匹配，不写备注'
                            : '待关联'}
                      </strong>
                      {r.result && !done(r) && (
                        <Button onClick={() => set(rows.map((x, j) => (j === i ? select(r, r.target) : x)))}>
                          重新核对本行
                        </Button>
                      )}
                      {addAccount &&
                        r.order &&
                        r.email &&
                        !r.target &&
                        reveal &&
                        !accounts.some((a) => a.email?.toLowerCase() === r.email?.toLowerCase()) && (
                          <Button
                            onClick={() => {
                              pending.current = {
                                index: i,
                                before: new Set(source.accounts.map((a) => a.id)),
                                opened: false,
                                success: false,
                              };
                              correct(undefined);
                              edit('');
                              display(false);
                              show(false);
                              addAccount();
                            }}
                          >
                            确认本行，官方添加成功后追加备注
                          </Button>
                        )}
                      {r.order && <Button onClick={() => set([...rows, select(r, '')])}>关联另一账号</Button>}
                    </>
                  )}
                  {!done(r) && (
                    <Button
                      onClick={() => {
                        edit('');
                        correct(i);
                      }}
                    >
                      纠正本行
                    </Button>
                  )}
                  <Button
                    onClick={() => {
                      correct(undefined);
                      edit('');
                      set(rows.filter((_, j) => j !== i));
                    }}
                  >
                    移除此行
                  </Button>
                </section>
              ))}
              <small>
                确认后将把所选订单和联系邮箱追加到本机备注。未关联的行跳过。点「核对完整内容」可为新邮箱单独确认添加。取消授权、账号不匹配或有原备注时需返回核对。
              </small>
              <Button
                kind="primary"
                disabled={correction !== undefined || !rows.some(ready)}
                onClick={() => void save()}
              >
                确认追加备注
              </Button>
            </fieldset>
          </div>
        </Drawer>
      )}
    </>
  );
}

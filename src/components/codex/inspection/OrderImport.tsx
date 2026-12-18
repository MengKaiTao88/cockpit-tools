import { useRef, useState } from 'react';
import { isCodexApiKeyAccount, isCodexWebSessionAccount } from '../../../types/codex';
import type { DirectorySource } from './useDirectory';
import { Button } from './WorkspaceUI';
import { Drawer } from './Drawer';
import { accountKey, request } from './service';
import type { OrderResult } from './inspection';
import { parseOrders, orderText, type PreviewRow } from './orders';

type Row = PreviewRow & { target: string; note: string; result?: string };
type Props = { source: DirectorySource; addAccount?: () => void; reload?: () => Promise<unknown> };
export function OrderImport({ source, addAccount, reload }: Props) {
  const [open, show] = useState(false);
  const [rows, set] = useState<Row[]>([]);
  const [draft, edit] = useState('');
  const [reveal, display] = useState(false);
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  const accounts = source.accounts.filter((a) => !isCodexApiKeyAccount(a) && !isCodexWebSessionAccount(a));
  function select(row: PreviewRow, target: string): Row {
    const a = accounts.find((a) => a.id === target);
    return { ...row, target, note: a?.account_note ?? '', result: undefined };
  }
  function preview(text: string) {
    edit('');
    display(false);
    set(
      parseOrders(text).map((row) => {
        const matches = accounts.filter(
          (a) => a.email?.toLowerCase() === row.email?.toLowerCase() && !!row.email,
        );
        return select(row, matches.length === 1 ? matches[0].id : '');
      }),
    );
  }
  function close() {
    if (lock.current) return;
    show(false);
    set([]);
    edit('');
    display(false);
  }
  const done = (r: Row) => r.result === '已追加' || r.result === '已有相同订单';
  const ready = (r: Row) => r.target && r.order && !done(r) && !r.error && !r.result;
  async function save() {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    const versions = new Map<string, string>();
    const updated = [...rows];
    try {
      for (const [i, r] of rows.entries()) {
        if (!ready(r) || !r.order) continue;
        let result;
        try {
          const version = versions.get(r.target) ?? (await accountKey(r.note));
          const response = await request<OrderResult>({
            kind: 'appendOrder',
            account: await accountKey(r.target),
            version,
            order: r.order,
            confirmed: true,
          });
          versions.set(r.target, response.version);
          result = response.result === 'saved' ? '已追加' : '已有相同订单';
        } catch (error) {
          result =
            error === 'changed'
              ? '备注已变更，请重新核对'
              : error === 'conflict'
                ? '订单内容冲突，请核对原备注'
                : error === 'invalid'
                  ? '内容不符合要求或过长'
                  : '结果未知，请刷新核对';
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
      <Button onClick={() => show(true)}>多账号与订单{!open && rows.length ? ' · 继续核对' : ''}</Button>
      {open && (
        <Drawer title="多账号与订单" close={close}>
          <div className="ci-app ci-management">
            <p>逐行填写本人邮箱，或粘贴完整订单。只读取订单资料，卡密段落会丢弃。联系邮箱不用于匹配账号。</p>
            <fieldset className="inspection-settings" disabled={busy}>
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
                      {r.target && r.order && (
                        <p>
                          {reveal
                            ? '保留原备注：' + (r.note || '空')
                            : '原备注 ' + r.note.length + ' 字，保留并在末尾追加'}
                        </p>
                      )}
                      <strong>
                        {r.result || (r.target ? (r.order ? '待确认' : '已匹配，不写备注') : '待关联')}
                      </strong>
                      {r.result && !done(r) && (
                        <Button onClick={() => set(rows.map((x, j) => (j === i ? select(r, r.target) : x)))}>
                          重新核对本行
                        </Button>
                      )}
                      {r.order && <Button onClick={() => set([...rows, select(r, '')])}>关联另一账号</Button>}
                    </>
                  )}
                  <Button onClick={() => set(rows.filter((_, j) => j !== i))}>移除此行</Button>
                </section>
              ))}
              <small>
                确认后将把所选订单和联系邮箱追加到本机备注。未关联的行跳过。添加账号后请返回核对关联。
              </small>
              <Button kind="primary" disabled={!rows.some(ready)} onClick={() => void save()}>
                确认追加备注
              </Button>
            </fieldset>
          </div>
        </Drawer>
      )}
    </>
  );
}

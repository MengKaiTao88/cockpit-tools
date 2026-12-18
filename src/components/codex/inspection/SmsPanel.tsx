import { labelText } from './labels';
import { useEffect, useRef, useState } from 'react';
import { RefreshCw, Square } from 'lucide-react';
import type { SmsLimits, SmsSettings } from './inspection';
import { request } from './service';

const priceText = (cents: number) => (cents / 100).toFixed(2);
const summary = (limits: SmsLimits) => '单号 ¥' + priceText(limits.cents) +
  ' 以内 · ' + (limits.attempts == null ? '数量不限' : '最多 ' + limits.attempts + ' 个号码');

export function SmsPanel() {
  const [usage, showUsage] = useState(false);
  const [revision, reload] = useState(0);
  const [settings, setSettings] = useState<SmsSettings>();
  const [failed, setFailed] = useState(false);
  function refresh() {
    // Discard the stale draft before requesting the new limits, even on an immediate reply.
    setFailed(false);
    setSettings(undefined);
    reload(n => n + 1);
  }
  useEffect(() => {
    let closed = false;
    void request<SmsSettings>({ kind: 'smsSettings' })
      .then(data => { if (!closed) setSettings(data); })
      .catch(() => { if (!closed) setFailed(true); });
    return () => { closed = true; };
  }, [revision]);
  return <section className="inspection-sms" aria-label="接码平台配置">
    <div className="inspection-line inspection-tabs">
      <button type="button" aria-pressed={!usage} onClick={() => showUsage(false)}>{labelText('providerSettings', '平台设置')}</button>
      <button type="button" aria-pressed={usage} onClick={() => showUsage(true)}>{labelText('usage', '使用记录')}</button>
    </div>
    {usage && <p>助手暂不提供汇总记录。请返回单个任务，打开「接码记录」核对平台与订单状态。</p>}
    <div hidden={usage}>
    <h3>接码平台配置</h3>
    {failed ? <div role="alert">无法读取接码设置，登录任务仍可查看。
      <button type="button" onClick={refresh}>重新读取</button>
    </div> : settings ? <SmsControls initial={settings} refresh={refresh} />
      : <p role="status">正在读取平台和限额…</p>}
    </div>
  </section>;
}

function SmsControls({ initial, refresh }: { initial: SmsSettings; refresh: () => void }) {
  const [original, setOriginal] = useState(initial.limits);
  const [price, setPrice] = useState(priceText(original.cents));
  const [count, setCount] = useState(original.attempts?.toString() ?? '');
  const [confirm, setConfirm] = useState<'save' | 'stop'>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const sent = useRef(false);
  const cents = Math.round(Number(price) * 100);
  const attempts = count === '' ? null : Number(count);
  const valid = /^\d+(\.\d{1,2})?$/.test(price) && cents >= 1 && cents <= original.cents &&
    (attempts === null ? original.attempts === null
      : Number.isInteger(attempts) && attempts >= 1 && attempts <= (original.attempts ?? 10000));
  const changed = cents !== original.cents || attempts !== original.attempts;
  const locked = busy || !!confirm || !!error;
  async function submit() {
    if (!confirm || sent.current || (confirm === 'save' && !(valid && changed))) return;
    sent.current = true;
    setBusy(true);
    setNotice('');
    try {
      if (confirm === 'stop') {
        await request<{ stopped: true }>({ kind: 'stopSms', confirmed: true });
        setNotice('助手已确认停止。订单取消结果请在任务详情核对，任务状态将在下次刷新时更新。');
      } else {
        const result = await request<SmsSettings>({ kind: 'restrictSms', original, limits: { cents, attempts }, confirmed: true });
        setOriginal(result.limits);
        setNotice('助手已保存限额。');
      }
    } catch (reason) {
      setError(reason === 'changed' ? '设置已变化，请重新读取并核对。' : '操作结果未知，请先核对，避免重复提交。');
    } finally {
      sent.current = false;
      setBusy(false);
      setConfirm(undefined);
    }
  }
  return <>
    <div className="inspection-line">
      <span>助手支持</span>
      {initial.providers.length ? initial.providers.map(name => <span className="inspection-provider" key={name}>{name}</span>)
        : <span>未返回已知平台</span>}
      <span className="inspection-spacer" />
      <button type="button" disabled={busy || !!confirm} onClick={refresh}><RefreshCw size={14} />重新读取</button>
    </div>
    <p>支持列表不代表已配置或连接成功。平台密钥由原工作台管理。助手未提供全局开关、默认平台、连接测试和等待时间设置，请在备用工作台核对。</p>
    <strong>自动接码限额 · {summary(original)}</strong>
    <div className="inspection-settings">
      <fieldset disabled={locked}>
        <label>单号价格上限（元）
          <input type="number" min="0.01" max={priceText(original.cents)} step="0.01" value={price}
            onChange={e => setPrice(e.target.value)} />
        </label>
        <label>每个任务最多取号数
          <input type="number" min="1" max={original.attempts ?? 10000} step="1" value={count}
            placeholder={original.attempts == null ? '当前不限' : undefined} onChange={e => setCount(e.target.value)} />
        </label>
      </fieldset>
    </div>
    <p>此处只能调低上限。单价最低 0.01 元，数量为 1 至 10000 的整数。限额不撤销已有订单。</p>
    {error ? <div role="alert">{error}</div> : confirm ? <div className="inspection-line">
      <strong>{confirm === 'stop'
        ? '停止所有任务的自动接码并尝试释放号码？重新打开原工作台可能再次启用。'
        : '将助手的自动接码限额改为「' + summary({ cents, attempts }) + '」？'}</strong>
      <button type="button" disabled={busy} onClick={() => void submit()}>{busy ? '提交中…' : '确认执行'}</button>
      <button type="button" disabled={busy} onClick={() => setConfirm(undefined)}>取消</button>
    </div> : <div className="inspection-line">
      <button type="button" disabled={!valid || !changed} onClick={() => setConfirm('save')}>保存限额</button>
      <span className="inspection-spacer" />
      <button type="button" onClick={() => setConfirm('stop')}><Square size={13} />停止全部自动接码</button>
    </div>}
    {notice && !confirm && <p role="status">{notice}</p>}
  </>;
}

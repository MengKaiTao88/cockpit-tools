import { labelText } from './labels';
import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CircleStop,
  Layers,
  MessageSquareText,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import type { ProviderResult, SmsPolicy, Job, SmsLimits, SmsSettings } from './inspection';
import { request } from './service';

const priceText = (cents: number) => (cents / 100).toFixed(2);
const summary = (limits: SmsLimits) =>
  '单号 ¥' +
  priceText(limits.cents) +
  ' 以内 · ' +
  (limits.attempts == null ? '数量不限' : '最多 ' + limits.attempts + ' 个号码');

import { Button, Connected, Header, Identity, Options, Pair, Tag } from './WorkspaceUI';

type Props = { jobs: Job[]; back: () => void; detail: (id: string) => void };
export function SmsPanel({ jobs, back, detail }: Props) {
  const [confirm, setConfirm] = useState<'save' | 'stop'>();
  const [busy, setBusy] = useState(false);
  const [usage, showUsage] = useState(false);
  const [revision, reload] = useState(0);
  const [settings, setSettings] = useState<SmsSettings>();
  const [failed, setFailed] = useState(false);
  function refresh() {
    // Discard the stale draft before requesting the new limits, even on an immediate reply.
    setFailed(false);
    setSettings(undefined);
    reload((n) => n + 1);
  }
  useEffect(() => {
    let closed = false;
    void request<SmsSettings>({ kind: 'smsSettings' })
      .then((data) => {
        if (!closed) setSettings(data);
      })
      .catch(() => {
        if (!closed) setFailed(true);
      });
    return () => {
      closed = true;
    };
  }, [revision]);
  return (
    <section className="inspection-sms" aria-label="接码平台配置">
      <div className="ci-flex ci-jump">
        <Button icon={ChevronLeft} aria-label="返回登录任务" aria-expanded={true} onClick={back}>
          登录任务
        </Button>
        <ChevronRight />
        <b>接码平台</b>
      </div>
      <section className="ci-card ci-pad ci-panel">
        <Header
          icon={MessageSquareText}
          title={labelText('smsPlatform', '接码平台')}
          badge={
            settings ? (
              <Connected />
            ) : (
              <Tag tone="warn" pill>
                {failed ? '设置不可用' : '正在连接'}
              </Tag>
            )
          }
        >
          <Button
            kind="danger"
            icon={CircleStop}
            disabled={!settings || !!confirm || busy}
            onClick={() => {
              showUsage(false);
              setConfirm('stop');
            }}
          >
            停止全部自动接码
          </Button>
        </Header>
        <p className="ci-desc">平台支持、连接状态和单个任务的启用状态分别显示。限额下调只影响新订单。</p>
      </section>
      <div className="ci-filter">
        <Options
          label="接码平台"
          options={[
            ['settings', labelText('providerSettings', '平台设置')],
            ['usage', labelText('usage', '使用记录')],
          ]}
          value={usage ? 'usage' : 'settings'}
          change={(v) => {
            if (!busy) {
              setConfirm(undefined);
              showUsage(v === 'usage');
            }
          }}
        />
      </div>
      {usage && (
        <section className="ci-card ci-pad">
          <h3 className="ci-sectionTitle">按任务核对</h3>
          <p className="ci-desc">后台暂不提供跨任务汇总。打开单个任务查看接码记录和订单取消状态。</p>
          {jobs.map((job) => (
            <div key={job.id}>
              <hr />
              <div className="ci-spread">
                <Identity title={job.label} subtitle={'任务 ' + job.id.slice(0, 8)} />
                <Button onClick={() => detail(job.id)}>
                  查看接码记录
                  <ChevronRight />
                </Button>
              </div>
            </div>
          ))}
          {!jobs.length && <p>暂无登录任务</p>}
        </section>
      )}
      <div hidden={usage}>
        {failed ? (
          <div className="ci-feedback" role="alert">
            无法读取接码设置，登录任务仍可查看。
            <Button icon={RefreshCw} onClick={refresh}>
              重新读取
            </Button>
          </div>
        ) : settings ? (
          <div className="ci-providers">
            <section className="ci-card">
              <h3 className="ci-sectionTitle">
                <Layers />
                平台配置
              </h3>
              <hr />
              <Pair name="助手支持">{settings.providers.join('、') || '未返回已知平台'}</Pair>
              <ProviderEditor />
            </section>
            <SmsControls
              initial={settings}
              confirm={confirm}
              setConfirm={setConfirm}
              busy={busy}
              setBusy={setBusy}
              refresh={refresh}
            />
          </div>
        ) : (
          <p role="status" className="ci-empty">
            正在读取平台和限额…
          </p>
        )}
      </div>
    </section>
  );
}

type Action = 'save' | 'stop' | undefined;
function SmsControls({
  initial,
  confirm,
  setConfirm,
  busy,
  setBusy,
  refresh,
}: {
  refresh: () => void;
  initial: SmsSettings;
  confirm: Action;
  setConfirm: (v: Action) => void;
  busy: boolean;
  setBusy: (v: boolean) => void;
}) {
  const [original, setOriginal] = useState(initial.limits);
  const [price, setPrice] = useState(priceText(original.cents));
  const [count, setCount] = useState(original.attempts?.toString() ?? '');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const sent = useRef(false);
  const cents = Math.round(Number(price) * 100);
  const attempts = count === '' ? null : Number(count);
  const valid =
    /^\d+(\.\d{1,2})?$/.test(price) &&
    cents >= 1 &&
    cents <= original.cents &&
    (attempts === null
      ? original.attempts === null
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
        const result = await request<SmsSettings>({
          kind: 'restrictSms',
          original,
          limits: { cents, attempts },
          confirmed: true,
        });
        setOriginal(result.limits);
        setNotice('助手已保存限额。');
      }
    } catch (reason) {
      setError(
        reason === 'changed' ? '设置已变化，请重新读取并核对。' : '操作结果未知，请先核对，避免重复提交。',
      );
    } finally {
      sent.current = false;
      setBusy(false);
      setConfirm(undefined);
    }
  }
  return (
    <section className="ci-card">
      <h3 className="ci-sectionTitle">
        <Wallet />
        费用与数量
      </h3>
      <hr />
      <fieldset className="ci-fields" disabled={locked}>
        <label>
          单号上限（元）
          <input
            type="number"
            min="0.01"
            max={priceText(original.cents)}
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
        <label>
          每任务取号上限
          <input
            type="number"
            min="1"
            max={original.attempts ?? 10000}
            step="1"
            value={count}
            placeholder={original.attempts == null ? '当前不限' : undefined}
            onChange={(e) => setCount(e.target.value)}
          />
        </label>
      </fieldset>
      <p className="ci-desc">只允许调低限额。已有订单不会自动撤销，请另行核对账单。</p>
      {!valid && (
        <p role="alert" className="ci-notice">
          请输入不高于当前上限的正数。单价最多保留两位小数，数量为整数。
        </p>
      )}
      {error ? (
        <div role="alert" className="ci-feedback">
          {error}
          <Button icon={RefreshCw} onClick={refresh}>
            重新读取
          </Button>
        </div>
      ) : confirm ? (
        <div className="ci-feedback">
          <strong>
            {confirm === 'stop'
              ? '停止所有任务的自动接码并尝试释放号码？已产生的费用不会退回。'
              : '将助手的自动接码限额改为「' + summary({ cents, attempts }) + '」？'}
          </strong>
          <div className="ci-flex ci-commands">
            <Button kind="primary" disabled={busy} onClick={() => void submit()}>
              {busy ? '提交中…' : '确认执行'}
            </Button>
            <Button disabled={busy} onClick={() => setConfirm(undefined)}>
              取消
            </Button>
          </div>
        </div>
      ) : (
        <div className="ci-flex ci-commands">
          <Button
            icon={Check}
            kind="primary"
            disabled={!valid || !changed}
            onClick={() => setConfirm('save')}
          >
            保存限额
          </Button>
          {original.attempts === null && <small>{summary(original)}</small>}
        </div>
      )}
      {initial.policy && <PolicyEditor initial={initial.policy} locked={locked} setBusy={setBusy} />}
      {notice && !confirm && (
        <p role="status" className="ci-notice">
          {notice}
        </p>
      )}
    </section>
  );
}

function ProviderEditor() {
  const [provider, select] = useState('smsbower');
  return (
    <>
      <label>
        比价渠道
        <select value={provider} onChange={(e) => select(e.target.value)}>
          <option value="smsbower">SMSBower</option>
          <option value="hero-sms">Hero SMS</option>
          <option value="grizzlysms">Grizzly SMS</option>
        </select>
      </label>
      <ProviderKey key={provider} provider={provider} />
    </>
  );
}
function ProviderKey({ provider }: { provider: string }) {
  const [key, edit] = useState(''),
    [saved, update] = useState<boolean>(),
    [message, report] = useState('');
  const [confirm, review] = useState<'save' | 'delete'>();
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    let closed = false;
    request<ProviderResult>({ kind: 'smsProvider', provider, action: 'status', confirmed: false })
      .then((r) => {
        if (!closed) update(r.saved);
      })
      .catch(() => {
        if (!closed) report('无法读取本机凭据状态。');
      });
    return () => {
      closed = true;
    };
  }, [provider]);
  async function run(action: 'save' | 'delete' | 'test') {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    report('');
    try {
      const result = await request<ProviderResult>({
        kind: 'smsProvider',
        provider,
        action,
        confirmed: true,
        key: action === 'save' ? key.trim() : undefined,
      });
      update(result.saved);
      report(
        action === 'save'
          ? '已保存在系统凭据管理器。'
          : action === 'delete'
            ? '已移除本机密钥。'
            : result.connected
              ? '已连接，未购买号码。'
              : '平台未通过验证，请核对密钥和网络。',
      );
    } catch {
      report('操作未确认，请核对本机凭据和任务服务。');
    } finally {
      edit('');
      review(undefined);
      wait(false);
      lock.current = false;
    }
  }
  return (
    <>
      <Pair name="本机密钥">{saved == null ? '未核实' : saved ? '已保存' : '未配置'}</Pair>
      <fieldset className="ci-fields" disabled={busy || !!confirm}>
        <label>
          平台 API Key
          <input
            type="password"
            autoComplete="new-password"
            spellCheck={false}
            value={key}
            maxLength={256}
            onChange={(e) => {
              edit(e.target.value);
              report('');
            }}
            placeholder={saved ? '输入新密钥以替换' : '请输入该渠道密钥'}
          />
        </label>
      </fieldset>
      <p className="ci-desc">
        密钥仅保存在本机。检查连接会向所选平台验证已保存的密钥，不购买号码，也不改变正在运行的任务。
      </p>
      {confirm ? (
        <div className="ci-feedback">
          <p>
            {confirm === 'save'
              ? '确认保存此渠道的密钥？已有本机密钥将被替换。'
              : '确认移除此渠道的本机密钥？'}
          </p>
          <Button disabled={busy} onClick={() => void run(confirm)}>
            确认{confirm === 'save' ? '保存密钥' : '移除密钥'}
          </Button>
          <Button disabled={busy} onClick={() => review(undefined)}>
            返回修改
          </Button>
        </div>
      ) : (
        <div className="ci-flex">
          <Button
            kind="primary"
            disabled={busy || saved == null || !/^[a-zA-Z0-9._-]{8,256}$/.test(key.trim())}
            onClick={() => review('save')}
          >
            保存密钥
          </Button>
          <Button disabled={busy || !!key || !saved} onClick={() => void run('test')}>
            检查连接
          </Button>
          {saved && (
            <Button disabled={busy} onClick={() => review('delete')}>
              移除密钥
            </Button>
          )}
        </div>
      )}
      <p role="status">{busy ? '处理中…' : message}</p>
    </>
  );
}

function PolicyEditor({
  initial,
  locked,
  setBusy,
}: {
  initial: SmsPolicy;
  locked: boolean;
  setBusy: (v: boolean) => void;
}) {
  const [draft, set] = useState(initial),
    [original, update] = useState(initial),
    [confirm, review] = useState(false);
  const [message, report] = useState('');
  const sent = useRef(false);
  const valid =
    Number.isInteger(draft.balanceRetrySeconds) &&
    draft.balanceRetrySeconds >= 1 &&
    draft.balanceRetrySeconds <= 3600 &&
    Number.isInteger(draft.memoryFailureLimit) &&
    draft.memoryFailureLimit >= 1 &&
    draft.memoryFailureLimit <= 1000;
  async function save() {
    if (sent.current || locked || !valid) return;
    sent.current = true;
    setBusy(true);
    try {
      const result = await request<SmsSettings>({
        kind: 'smsPolicy',
        confirmed: true,
        policy: draft,
        original,
      });
      if (!result.policy) throw Error();
      update(result.policy);
      report('已保存渠道策略。');
    } catch {
      report('结果未确认，请重新进入平台设置核对。');
    } finally {
      review(false);
      setBusy(false);
      sent.current = false;
    }
  }
  return (
    <>
      <hr />
      <h3 className="ci-sectionTitle">渠道策略</h3>
      <fieldset className="ci-fields" disabled={locked || confirm} onChange={() => report('')}>
        <label>
          报价重试间隔（秒）
          <input
            type="number"
            min={1}
            max={3600}
            value={draft.balanceRetrySeconds || ''}
            onChange={(e) => set({ ...draft, balanceRetrySeconds: Number(e.target.value) })}
          />
        </label>
        <label>
          渠道移出阈值（次）
          <input
            type="number"
            min={1}
            max={1000}
            value={draft.memoryFailureLimit || ''}
            onChange={(e) => set({ ...draft, memoryFailureLimit: Number(e.target.value) })}
          />
        </label>
        <label>
          价格顺序
          <select
            value={draft.priceOrder}
            onChange={(e) => set({ ...draft, priceOrder: e.target.value === 'asc' ? 'asc' : 'desc' })}
          >
            <option value="asc">低价优先</option>
            <option value="desc">高价优先</option>
          </select>
        </label>
      </fieldset>
      {confirm ? (
        <>
          <p>新策略会影响后续订单的渠道选择和费用，保留现有限额。</p>
          <Button disabled={locked} onClick={() => void save()}>
            确认保存策略
          </Button>
          <Button disabled={locked} onClick={() => review(false)}>
            返回修改
          </Button>
        </>
      ) : (
        <Button
          disabled={locked || !valid || JSON.stringify(draft) === JSON.stringify(original)}
          onClick={() => review(true)}
        >
          保存渠道策略
        </Button>
      )}
      <p role="status">{message}</p>
    </>
  );
}

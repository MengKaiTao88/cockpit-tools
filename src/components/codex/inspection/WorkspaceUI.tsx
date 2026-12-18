import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { ArrowUpRight, ChevronRight, RefreshCw, Search, type LucideIcon } from 'lucide-react';
import { labelText } from './labels';
import { openWorkbench } from './service';

export type Tone = 'ok' | 'warn' | 'bad' | 'blue' | '';
export const toneClass = (tone: Tone) => (tone ? ' ci-' + tone : '');
export function Button({
  icon: Icon,
  kind,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: LucideIcon;
  kind?: 'primary' | 'flat' | 'danger';
}) {
  return (
    <button type="button" className={'ci-btn' + (kind ? ' ci-' + kind : '')} {...rest}>
      {Icon && <Icon strokeWidth={1.85} />}
      {children}
    </button>
  );
}
export function Tag({
  children,
  tone = '',
  pill = false,
}: {
  children: ReactNode;
  tone?: Tone;
  pill?: boolean;
}) {
  return <span className={'ci-tag' + toneClass(tone) + (pill ? ' ci-pill' : '')}>{children}</span>;
}

export function Header({
  icon: Icon,
  title,
  badge,
  children,
}: {
  icon: LucideIcon;
  title: string;
  badge: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="ci-spread">
      <div className="ci-flex">
        <h2>
          <Icon strokeWidth={1.85} />
          {title}
        </h2>
        {badge}
      </div>
      <div className="ci-flex">{children}</div>
    </div>
  );
}

export function Connected({ online = true, workbench = false }: { online?: boolean; workbench?: boolean }) {
  return (
    <Tag tone={online ? 'ok' : 'warn'} pill>
      <i className="ci-dot" />
      {online
        ? workbench
          ? labelText('jobsOnline', '工作台已连接')
          : labelText('helperOnline', '助手已连接')
        : labelText('disconnected', '账号池未连接')}
    </Tag>
  );
}

export function Metrics({ stats }: { stats: [string, number | string, LucideIcon, Tone][] }) {
  return (
    <div className="ci-stats">
      {stats.map(([name, count, Icon, tone]) => (
        <div key={name} className="ci-stat">
          <div className={'ci-avatar' + toneClass(tone)}>
            <Icon strokeWidth={1.85} />
          </div>
          <div>
            <small>{name}</small>
            <b>{count}</b>
          </div>
        </div>
      ))}
    </div>
  );
}

export function Options<T extends string>({
  label,
  options,
  value,
  change,
  chips = false,
}: {
  label: string;
  options: readonly (readonly [T, ReactNode])[];
  value: T;
  change: (value: T) => void;
  chips?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className={chips ? 'ci-filters' : 'ci-segment'}>
      {options.map(([k, v]) => (
        <button
          type="button"
          key={k}
          aria-pressed={value === k}
          className={value === k ? 'ci-active' : ''}
          onClick={() => change(k)}
        >
          {v}
        </button>
      ))}
    </div>
  );
}

export function QueryField({
  value,
  change,
  title,
}: {
  value: string;
  change: (value: string) => void;
  title: string;
}) {
  return (
    <label className="ci-search">
      <Search strokeWidth={1.85} />
      <input
        type="search"
        aria-label={title}
        placeholder={title}
        value={value}
        onChange={(e) => change(e.currentTarget.value)}
      />
    </label>
  );
}

export function Refresh({ refresh }: { refresh: () => void }) {
  const title = labelText('refresh', '刷新');
  return (
    <button type="button" className="ci-ico" title={title} aria-label={title} onClick={refresh}>
      <RefreshCw />
    </button>
  );
}

export function Workbench({
  title = labelText('fallback', '备用工作台'),
  primary = false,
  icon = ArrowUpRight,
}: {
  title?: string;
  primary?: boolean;
  icon?: LucideIcon;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <>
      <Button
        icon={icon}
        kind={primary ? 'primary' : undefined}
        onClick={() => void openWorkbench().catch(() => setFailed(true))}
      >
        {title}
      </Button>
      {failed && <span role="alert">请在浏览器中打开 http://127.0.0.1:4399/#login</span>}
    </>
  );
}

export function Identity({ title, subtitle, tone = 'blue' }: { title: string; subtitle: string; tone?: Tone }) {
  return (
    <span className="ci-name">
      <span aria-hidden className={'ci-avatar' + toneClass(tone)}>
        {title.slice(0, 1).toUpperCase()}
      </span>
      <span>
        <b>{title}</b>
        <small>{subtitle}</small>
      </span>
    </span>
  );
}

export function Row({
  active,
  select,
  name,
  title,
  step,
  status,
  at,
}: {
  active: boolean;
  select: () => void;
  name: ReactNode;
  title?: string;
  step: ReactNode;
  status: ReactNode;
  at: string;
}) {
  return (
    <button
      type="button"
      className={'ci-row' + (active ? ' ci-active' : '')}
      onClick={(e) => {
        select();
        const area = e.currentTarget.closest('.ci-split');
        if (area && area.clientWidth < 650)
          requestAnimationFrame(() => area.querySelector('aside')?.scrollIntoView({ block: 'nearest' }));
      }}
      aria-pressed={active}
      aria-label={title}
    >
      {name}
      <span>{step}</span>
      {status}
      <small className="ci-when">{at}</small>
      <ChevronRight />
    </button>
  );
}

export function ListHeader({ step, status }: { step: string; status: string }) {
  return (
    <div className="ci-head">
      <span>{labelText('account', '账号')}</span>
      <span>{step}</span>
      <span>{status}</span>
      <span className="ci-when">{labelText('updated', '更新')}</span>
      <span />
    </div>
  );
}

export function Event({
  icon: Icon,
  title,
  at,
  children,
  tone = '',
}: {
  icon: LucideIcon;
  title: string;
  at?: string;
  children?: ReactNode;
  tone?: Tone;
}) {
  return (
    <div className="ci-event">
      <span className={'ci-point' + toneClass(tone)}>
        <Icon />
      </span>
      <div>
        <div className="ci-spread">
          <b>{title}</b>
          <small>{at}</small>
        </div>
        {children && <p>{children}</p>}
      </div>
    </div>
  );
}

export function Pair({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="ci-kv">
      <span>{name}</span>
      <b>{children}</b>
    </div>
  );
}

export const clock = (at?: number | null) =>
  at ? new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : '—';
export const labelFor = (key: string) => labelText('account', '账号') + ' · ' + key.slice(0, 6);
export function Loading({ error, refresh }: { error?: string; refresh: () => void }) {
  return error ? (
    <div role="alert" className="ci-feedback">
      {error}
      <div className="ci-flex ci-commands">
        <Button icon={RefreshCw} onClick={refresh}>
          {labelText('reconnect', '重新连接')}
        </Button>
        <Workbench />
      </div>
    </div>
  ) : (
    <p role="status" className="ci-empty">
      {labelText('loading', '正在读取本机状态…')}
    </p>
  );
}

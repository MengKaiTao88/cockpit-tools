import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Drawer } from './Drawer';
import { AuthRecords, QualityDetail, SearchBox, reasons, stages, time } from './Records';
import { latestResult, phaseLabel, type Pool } from './inspection';
import { labelText } from './labels';
import { score } from './Evidence';

type Quality = Pool['quality']['records'][number];
type Auth = Pool['auth']['records'][number];
type Mode = 'quality' | 'auth';
export function qualityState(row: Quality) {
  if (row.checking || row.queued) return latestResult(row);
  const state = row.inspectionStatus;
  const names = { suggested: '建议隔离', review: '待人工核对', recovered: '已恢复', retest: '待复测',
    ungraded: '证据不足', observing: '恢复观察', isolated: '已隔离', unknown: '状态未知' };
  return state && names[state] || phaseLabel(row.phase, row.failStreak, row.history[row.history.length - 1]);
}
export const authState = (row: Auth) => stages[row.stage] ?? '状态待确认';

type HistoryProps = {
  pool: Pool; id: string; mode: Mode; label: (id: string) => string; close: () => void;
  detail: (id: string) => void; refresh: () => void; authorize: (id: string) => void;
};
export function AccountHistory({ pool, id, mode, label, close, ...actions }: HistoryProps) {
  const [tab, select] = useState(mode);
  const quality = pool.quality.records.find(r => r.id === id);
  const auth = pool.auth.records.find(r => r.id === id);
  return <Drawer title={labelText('accountHistory','账号历史')} close={close}>
    <strong>{label(id)}</strong>
    <div className="inspection-tabs inspection-line">
      <button type="button" aria-pressed={tab === 'quality'} onClick={() => select('quality')}>智力记录</button>
      <button type="button" aria-pressed={tab === 'auth'} onClick={() => select('auth')}>掉线记录</button>
    </div>
    {tab === 'quality' ? quality
      ? <QualityDetail row={quality} quality={pool.quality} label={label} refresh={actions.refresh}
          writable={!pool.readOnly && pool.connected && !pool.quality.inspection?.needsReview} />
      : <p>暂无智力记录</p>
      : auth ? <AuthRecords rows={[auth]} label={label} pool={pool} {...actions} /> : <p>暂无掉线记录</p>}
  </Drawer>;
}

type ListProps = {
  pool: Pool; mode: Mode; match: (row: {id: string}) => boolean; label: (id: string) => string;
  open: (id: string) => void; search: string; update: (s: string) => void;
};
export function PatrolList({ pool, mode, match, label, open, search, update }: ListProps) {
  const rows = pool[mode].records.filter(r => match(r) && label(r.id).toLowerCase().includes(search.trim().toLowerCase()));
  return <>
    <div className="inspection-line inspection-head">
      <strong>{mode === 'quality' ? '检测结果' : '恢复状态'} · {rows.length}</strong>
      <SearchBox title="搜索脱敏账号" value={search} change={update} />
    </div>
    {!rows.length && <p>暂无匹配的巡检记录</p>}
    {rows.map(r => {
      const q = 'history' in r ? r : undefined;
      const last = q?.history[q.history.length - 1];
      const fresh = last && (!q?.lastCheckedAt || q.lastCheckedAt <= last.at);
      return <article className="inspection-row inspection-click" key={r.id}>
        <strong>{label(r.id)}</strong>
        {'history' in r ? <>
          <span>{qualityState(r)} · {latestResult(r)}
            {r.failStreak > 0 && ' · 连续异常 ' + r.failStreak}
            {fresh && last.visual && ' · 视觉 ' + score(last.visual)}</span>
          <span className="inspection-muted">{time(r.lastCheckedAt)}{r.scheduled && ' · 计划 ' + time(r.nextDueAt)}</span>
        </> : <>
          <span>{authState(r)}{r.jobId && ' · 已关联任务'}</span>
          <span className="inspection-muted">{reasons[r.reason] || '上次检查'} · {time(r.observedAt)}</span>
        </>}
        <button type="button" onClick={() => open(r.id)} aria-label={labelText('accountHistory','账号历史')}>
          {labelText('history','记录')} <ChevronRight size={15} />
        </button>
      </article>;
    })}
  </>;
}

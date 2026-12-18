import { Drawer } from './Drawer';
import { AuthRecords, QualityDetail, stages } from './Records';
import { type Pool } from './inspection';
import { labelText } from './labels';

type Auth = Pool['auth']['records'][number];
type Mode = 'quality' | 'auth';
export const authState = (row: Auth) => stages[row.stage] ?? '状态待确认';

type HistoryProps = {
  select: (mode: Mode) => void;
  pool: Pool;
  id: string;
  mode: Mode;
  label: (id: string) => string;
  close: () => void;
  detail: (id: string) => void;
  refresh: () => void;
  authorize?: (id: string) => void;
};
export function AccountHistory({ pool, id, mode: tab, select, label, close, ...actions }: HistoryProps) {
  const quality = pool.quality.records.find((r) => r.id === id);
  const auth = pool.auth.records.find((r) => r.id === id);
  return (
    <Drawer title={labelText('accountHistory', '账号历史')} close={close}>
      <strong>{label(id)}</strong>
      <div className="inspection-tabs inspection-line">
        <button type="button" aria-pressed={tab === 'quality'} onClick={() => select('quality')}>
          {labelText('qualityRecords', '智力记录')}
        </button>
        <button type="button" aria-pressed={tab === 'auth'} onClick={() => select('auth')}>
          {labelText('authRecords', '掉线记录')}
        </button>
      </div>
      {tab === 'quality' ? (
        quality ? (
          <QualityDetail
            row={quality}
            quality={pool.quality}
            label={label}
            refresh={actions.refresh}
            writable={!pool.readOnly && pool.connected && !pool.quality.inspection?.needsReview}
          />
        ) : (
          <p>暂无智力记录</p>
        )
      ) : auth ? (
        <AuthRecords rows={[auth]} label={label} pool={pool} {...actions} />
      ) : (
        <p>暂无掉线记录</p>
      )}
    </Drawer>
  );
}

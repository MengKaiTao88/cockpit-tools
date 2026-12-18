import { useEffect, useMemo, useState } from 'react';
import { watch, type Job, type Jobs, type Pool, type Query } from './inspection';
import { request } from './service';

type Data = { pool: Pool; jobs: Jobs; detail: Job };
type ReadQuery = Extract<Query, { kind: keyof Data }>;

// A new query never displays the previous member's data. Periodic reads are
// serialized. A failed read stops the timer and can be retried explicitly.
export function useSnapshot<K extends keyof Data>(input: (ReadQuery & { kind: K }) | null) {
  const [revision, bump] = useState(0);
  const key = JSON.stringify(input);
  const query = useMemo(() => JSON.parse(key) as ReadQuery | null, [key]);
  const [state, set] = useState<{ query: ReadQuery; data?: Data[K]; error?: string }>();
  useEffect(() => {
    if (!query) return;
    return watch(
      () => request<Data[K]>(query),
      (data) => set({ query, data }),
      (reason) =>
        set({
          query,
          error:
            reason === 'incompatible'
              ? '本机服务接口不兼容，请核对助手版本或任务是否仍存在。'
              : '本机服务暂时无法连接，请检查助手是否已启动。',
        }),
    );
  }, [query, revision]);
  return { ...(state?.query === query ? state : {}), refresh: () => bump((n) => n + 1) };
}

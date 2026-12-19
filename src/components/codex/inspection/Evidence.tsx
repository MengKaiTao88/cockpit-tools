import { labelText } from './labels';
import { useEffect, useRef, useState } from 'react';
import type { Round, Visual } from './inspection';
import { request } from './service';

export const evidence: Record<string, string> = {
  subject_clear: '鹈鹕特征清楚',
  subject_unclear: '主体不清',
  wheels_correct: '双轮完整',
  wheel_missing: '缺少车轮',
  frame_wrong: '车架异常',
  posture_wrong: '骑姿异常',
  posture_natural: '骑姿自然',
  cropped: '画面裁切',
  complete: '画面完整',
};
const missing: Record<string, string> = {
  missing_image: '缺图',
  unsafe_image: '图形不完整、空白或超限',
  vision_off: '未启用视觉评分',
  invalid_score: '评分格式或轮次不符',
  vision_error: '视觉服务异常',
  timeout: '绘图超时',
  auth_required: '授权异常',
  quota: '额度不足',
  rate_limit: '限流',
  network_error: '网络异常',
  incomplete: '响应不完整',
  model_capacity: '模型繁忙',
  upstream_error: '上游异常',
};
export function score(visual?: Visual) {
  if (!visual) return '';
  return visual.score == null ? '未判分 · ' + (missing[visual.reason] ?? '无有效评分') : visual.score + '/10';
}
export function usageText(tokens?: number | null, duration?: number | null) {
  const time = duration != null ? (duration / 1000).toFixed(1) + ' 秒 · ' : '';
  return time + (tokens == null ? 'Token 未上报' : tokens.toLocaleString() + ' Token');
}
export function RunMetrics({ round }: { round: Round }) {
  const v = round.visual;
  const judged = v && (v.durationMs != null || v.tokens != null ||
    ['scored', 'invalid_score', 'vision_error'].includes(v.reason));
  return (
    <small className="ci-run-metrics">
      <span>请求 {round.model || '未知模型'} · {round.effort}</span>
      <span>检测 {usageText(round.tokens, round.probeMs)}</span>
      {judged && <span>裁判 {v.source?.split(' / ')[1]} · {usageText(v.tokens, v.durationMs)}</span>}
      {v && !judged && <span>视觉裁判 · 未调用</span>}
    </small>
  );
}
// Each image passes through the native account/run allow-list. Bound those
// relatively expensive reads and share them between the card and its drawer.
type PictureRead = { account: string; runId: string; started: boolean; listeners: Set<(url: string) => void> };
const pictures = new Map<string, PictureRead>();
let reading = 0;
function loadNext() {
  for (const [key, task] of pictures) {
    if (reading >= 2) return;
    if (task.started) continue;
    reading++;
    task.started = true;
    void request<{ png: string }>({ kind: 'image', account: task.account, runId: task.runId })
      .then(
        ({ png }) => 'data:image/png;base64,' + png,
        () => '',
      )
      .then((url) => {
        for (const listener of task.listeners) listener(url);
      })
      .finally(() => {
        pictures.delete(key);
        reading--;
        loadNext();
      });
  }
}
function subscribe(account: string, runId: string, listener: (url: string) => void) {
  const key = account + '/' + runId;
  const task = pictures.get(key) ?? {
    account,
    runId,
    started: false,
    listeners: new Set<(url: string) => void>(),
  };
  task.listeners.add(listener);
  pictures.set(key, task);
  loadNext();
  return () => {
    task.listeners.delete(listener);
    if (!task.started && !task.listeners.size) pictures.delete(key);
  };
}
export function Preview({ id, round, card = false }: { id: string; round: Round; card?: boolean }) {
  const [url, show] = useState<string>();
  const host = useRef<HTMLDivElement>(null);
  const runId = round.runId;
  useEffect(() => {
    if (!runId || !round.visual?.hasImage) return;
    let closed = false;
    let cancel: (() => void) | undefined;
    const read = () => {
      if (!closed && !cancel) cancel = subscribe(id, runId, show);
    };
    let observer: IntersectionObserver | undefined;
    if (card && host.current && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting) && !closed) {
            observer?.disconnect();
            read();
          }
        },
        { rootMargin: '100px' },
      );
      observer.observe(host.current);
    } else read();
    return () => {
      closed = true;
      cancel?.();
      observer?.disconnect();
    };
  }, [id, runId, round.visual?.hasImage, card]);
  if (!round.visual?.hasImage) return <p>{labelText('noImage', '本轮无可用图片')}</p>;
  const text = url === '' ? '图片已过期或暂时无法加载' : '加载中…';
  return url ? (
    <img
      className={card ? 'ci-picture' : undefined}
      src={url}
      alt={card ? '巡检题图缩略图' : '自动巡检鹈鹕静态题图'}
    />
  ) : (
    <div ref={host} className={card ? 'ci-picture ci-missing' : undefined}>
      {text}
    </div>
  );
}
export function Evidence({ id, history }: { id: string; history: Round[] }) {
  const current = history[0];
  if (!current?.basis || !current.runId) return null;
  if (current.mode === 'objective') return <p>本轮只测客观题，未生成图片。</p>;
  const previous = history
    .slice(1)
    .find(
      (r) =>
        r.runId &&
        r.runId !== current.runId &&
        r.basis === current.basis &&
        r.visual?.hasImage &&
        r.visual.rubric === current.visual?.rubric,
    );
  return (
    <section>
      <strong>{labelText('autoDrawing', '自动巡检 · 静态画面评分')}</strong>
      <div className="inspection-drawings">
        {[current, previous].map((round, i) => {
          if (!round) return <p key="none">{labelText('noCompare', '尚无上一轮可比图')}</p>;
          const v = round.visual;
          return (
            <figure key={round.runId}>
              <figcaption>
                {i ? labelText('previous', '上一轮可比图') : labelText('current', '本轮')} ·{' '}
                {round.runId?.slice(0, 8)} · {new Date(round.at).toLocaleString()}
              </figcaption>
              <Preview id={id} round={round} />
              <strong>{v ? score(v) : '未生成题图，未判分'}</strong>
              {v?.parts && (
                <p>
                  主体 {v.parts[0]}/3 · 自行车 {v.parts[1]}/3 · 骑姿 {v.parts[2]}/2 · 完整度 {v.parts[3]}/2
                </p>
              )}
              <p>{v?.findings?.map((code) => evidence[code]).join('、')}</p>
              <figcaption>
                {v?.source} {v?.at && new Date(v.at).toLocaleString()} {v?.rubric}
              </figcaption>
            </figure>
          );
        })}
      </div>
      {history.slice(1).some((r) => r.visual && r.visual.rubric !== current.visual?.rubric) && (
        <p>评分标准已变化，不同标准的题图不作对比。</p>
      )}
      <p>{labelText('notice', '静态评分无法判断动画流畅度。单次低分只供观察。')}</p>
    </section>
  );
}

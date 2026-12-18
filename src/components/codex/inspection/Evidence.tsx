import { labelText } from './labels';
import { useEffect, useState } from 'react';
import type { Round, Visual } from './inspection';
import { request } from './service';

const evidence: Record<string, string> = {
  subject_clear: '鹈鹕特征清楚', subject_unclear: '主体不清', wheels_correct: '双轮完整',
  wheel_missing: '缺少车轮', frame_wrong: '车架异常', posture_wrong: '骑姿异常',
  posture_natural: '骑姿自然', cropped: '画面裁切', complete: '画面完整',
};
const missing: Record<string, string> = {
  missing_image: '缺图', unsafe_image: '图形不完整、空白或超限', vision_off: '未启用视觉评分',
  invalid_score: '评分格式或轮次不符', vision_error: '视觉服务异常', timeout: '绘图超时',
  auth_required: '授权异常', quota: '额度不足', rate_limit: '限流', network_error: '网络异常',
  incomplete: '响应不完整', model_capacity: '模型繁忙', upstream_error: '上游异常',
};
export function score(visual?: Visual) {
  if (!visual) return '';
  return visual.score == null ? '未判分 · ' + (missing[visual.reason] ?? '无有效评分') : visual.score + '/10';
}
function Preview({ id, round }: { id: string; round: Round }) {
  const [url, show] = useState<string>();
  const runId = round.runId;
  useEffect(() => {
    if (!runId || !round.visual?.hasImage) return;
    let closed = false;
    void request<{ png: string }>({ kind: 'image', account: id, runId })
      .then(({ png }) => { if (!closed) show('data:image/png;base64,' + png); })
      .catch(() => { if (!closed) show(''); });
    return () => { closed = true; };
  }, [id, runId, round.visual?.hasImage]);
  return !round.visual?.hasImage ? <p>{labelText('noImage', '本轮无可用图片')}</p> : url
    ? <img src={url} alt="自动巡检鹈鹕静态题图" /> : <p>{url === '' ? '图片已过期或暂时无法加载' : '加载中…'}</p>;
}
export function Evidence({ id, history }: { id: string; history: Round[] }) {
  const current = history[0];
  if (!current?.basis || !current.runId) return null;
  if (current.mode === 'objective') return <p>本轮只测客观题，未生成图片。</p>;
  const previous = history.slice(1).find(r => r.runId && r.runId !== current.runId &&
    r.basis === current.basis && r.visual?.hasImage && r.visual.rubric === current.visual?.rubric);
  return <section>
    <strong>{labelText('autoDrawing', '自动巡检 · 静态画面评分')}</strong>
    <div className="inspection-drawings">{[current, previous].map((round, i) => {
      if (!round) return <p key="none">{labelText('noCompare', '尚无上一轮可比图')}</p>;
      const v = round.visual;
      return <figure key={round.runId}>
        <figcaption>{i ? labelText('previous', '上一轮可比图') : labelText('current', '本轮')} · {round.runId?.slice(0, 8)} · {new Date(round.at).toLocaleString()}</figcaption>
        <Preview id={id} round={round} />
        <strong>{v ? score(v) : '未生成题图，未判分'}</strong>
        {v?.parts && <p>主体 {v.parts[0]}/3 · 自行车 {v.parts[1]}/3 · 骑姿 {v.parts[2]}/2 · 完整度 {v.parts[3]}/2</p>}
        <p>{v?.findings?.map(code => evidence[code]).join('、')}</p>
        <figcaption>{v?.source} {v?.at && new Date(v.at).toLocaleString()} {v?.rubric}</figcaption>
      </figure>;
    })}</div>
    {history.slice(1).some(r => r.visual && r.visual.rubric !== current.visual?.rubric) &&
      <p>评分标准已变化，不同标准的题图不作对比。</p>}
    <p>{labelText('notice', '静态评分无法判断动画流畅度。单次低分只供观察。')}</p>
  </section>;
}

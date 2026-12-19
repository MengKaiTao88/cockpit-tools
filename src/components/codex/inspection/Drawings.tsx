import { useEffect, useState } from 'react';
import { artifactPelican, historyPelican } from '../../../services/codexPelicanService';
import { CODEX_PELICAN_DEFAULT_PROMPT } from '../../../types/codexPelican';
import { accountKey } from './service';
import { usageText } from './Evidence';

// Parse XML in a detached document. Only inert vector geometry can reach an
// image decoder. Never attach model-generated HTML or a live SVG to the webview.
const elements = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'polygon', 'polyline', 'line', 'rect']);
const attributes = new Set(('xmlns viewBox width height x y x1 x2 y1 y2 cx cy r rx ry d points ' +
  'stroke fill stroke-width stroke-linecap stroke-linejoin fill-rule fill-opacity stroke-opacity transform opacity').split(' '));

export function staticDrawing(html: string | null) {
  if (!html || html.length > 512000) return null;
  const source = html.match(/<svg\b[^]*?<\/svg\s*>/i)?.[0];
  if (!source || source.includes('<!')) return null;
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  const svg = doc.documentElement;
  if (svg.localName !== 'svg' || doc.getElementsByTagName('*').length > 4000) return null;
  let geometry = false;
  function copy(node: Element, depth: number): SVGElement | null {
    if (depth > 32 || !elements.has(node.localName)) return null;
    const next = document.createElementNS('http://www.w3.org/2000/svg', node.localName);
    for (const a of Array.from(node.attributes)) {
      if (attributes.has(a.name) && a.name !== 'xmlns' && !/url|[\\:;@&]/i.test(a.value)) {
        next.setAttribute(a.name, a.value);
      }
    }
    if (node.localName !== 'svg' && node.localName !== 'g') geometry = true;
    for (const child of Array.from(node.children)) {
      const clean = copy(child, depth + 1);
      if (clean) next.append(clean);
    }
    return next;
  }
  const clean = copy(svg, 0);
  if (!clean || !geometry) return null;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clean));
}

type Drawing = { at: number; model: string; returned?: string; effort: string; src: string | null; metrics: string };
function nativeTokens(usage: unknown) {
  if (!usage || typeof usage !== 'object') return;
  const record = usage as Record<string, unknown>;
  const read = (snake: string, camel: string) => {
    const value = record[snake] ?? record[camel];
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
  };
  const input = read('input_tokens', 'inputTokens'), output = read('output_tokens', 'outputTokens');
  return read('total_tokens', 'totalTokens') ?? (input != null && output != null ? input + output : undefined);
}
export function Drawings({ id }: { id: string }) {
  const [rows, setRows] = useState<Drawing[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let closed = false;
    async function load() {
      const records: Drawing[] = [];
      const page = await historyPelican(0, 20);
      for (const batch of page.items) {
        if (batch.prompt !== CODEX_PELICAN_DEFAULT_PROMPT) continue;
        for (const item of batch.items) {
          if (closed) return;
          if (item.provider || await accountKey(item.accountId) !== id) continue;
          const artifact = item.status === 'completed' && item.hasHtml ? await artifactPelican(batch.id, item.id) : null;
          records.push({ at: item.finishedAt ?? batch.createdAt, model: batch.model, returned: item.responseModel,
            metrics: usageText(nativeTokens(item.usage), item.startedAt != null && item.finishedAt != null &&
              item.finishedAt >= item.startedAt ? item.finishedAt - item.startedAt : undefined),
            effort: batch.effort, src: staticDrawing(artifact?.html ?? null) });
          break;
        }
        if (records.length >= 2) break;
      }
      if (!closed) setRows(records);
    }
    void load().catch(() => { if (!closed) setError(true); });
    return () => { closed = true; };
  }, [id]);
  return <section>
    <strong>鹈鹕绘图 · 原生账号测智</strong>
    <p>仅展示静态图形。原生历史图不参与本轮自动评分或处置。</p>
    {error ? '绘图记录读取失败，未判分' : !rows ? '读取中…' : !rows.length
      ? '最近 20 批测智中没有该账号的默认鹈鹕题。'
      : <div className="inspection-drawings">{rows.map((row, i) =>
        <figure key={i}>
          <figcaption>{i ? '上一轮' : '最近一轮'} · {new Date(row.at).toLocaleString()} · 请求 {row.model} / {row.effort} · 返回 {row.returned || '未上报'} · {row.metrics}</figcaption>
          {row.src ? <img src={row.src} alt="鹈鹕绘图静态预览" /> : <p>缺图或无法安全预览，未判分</p>}
        </figure>)}</div>}
  </section>;
}

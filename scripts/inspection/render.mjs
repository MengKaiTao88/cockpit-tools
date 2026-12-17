// Isolated child. Only static geometry reaches the renderer. No system fonts,
// style blocks, entities, foreign namespaces, external images or references.
import { Resvg } from '@resvg/resvg-js';
const attrs = new Set(
  (
    'viewBox width height x y x1 x2 y1 y2 cx cy rx ry r d points ' +
    'fill stroke fill-opacity fill-rule stroke-linecap stroke-linejoin stroke-opacity stroke-width transform opacity'
  ).split(' '),
);
function rasterize(raw) {
  let source = raw
    .trim()
    .replace(/^```(?:svg|xml)?\s*\n([\s\S]+)\n```$/i, '$1')
    .trim();
  if (!source.startsWith('<svg ') || !source.endsWith('</svg>') || /[&\\]|url\s*\(/i.test(source)) return;
  let depth = 0,
    count = 0,
    size = 0;
  const tag = /<(\/?)(svg|g|path|rect|circle|ellipse|polygon|polyline|line)\b([^<>]*?)(\/?)>\s*/gy;
  const attr = /\s+([\w-]+)\s*=\s*(["'])([^"']*)\2/gy;
  while (size < source.length) {
    const part = tag.exec(source);
    if (!part || ++count > 800 || (count > 1 && depth < 1)) return;
    size = tag.lastIndex;
    const [, end, name, data, single] = part;
    if (name === 'svg' && !end && count > 1) return;
    depth += end ? -1 : single ? 0 : 1;
    if (depth > 24 || depth < 0) return;
    let cursor = 0;
    const fields = data.trimEnd();
    while (cursor < fields.length) {
      attr.lastIndex = cursor;
      const match = attr.exec(fields);
      if (!match) return;
      const [, key, , value] = match;
      if (key === 'xmlns' && value === 'http://www.w3.org/2000/svg') {
        if (name !== 'svg') return;
      } else if (!attrs.has(key) || !/^[\w\s.,#%()+-]{1,16000}$/.test(value)) return;
      cursor = attr.lastIndex;
    }
  }
  if (depth !== 0 || !/\sxmlns=["']http:\/\/www.w3.org\/2000\/svg["']/.test(source)) return;
  const svg = new Resvg(source, {
    font: { loadSystemFonts: false },
    fitTo: { mode: 'width', value: 480 },
    background: 'white',
  });
  if (!(svg.width > 0 && svg.height > 0 && svg.height / svg.width <= 2 && svg.height / svg.width >= 0.2)) return;
  const image = svg.render();
  const pixels = image.pixels;
  let ink = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] !== pixels[0] || pixels[i + 1] !== pixels[1] || pixels[i + 2] !== pixels[2]) ink++;
  }
  if (ink < 32) return;
  const png = image.asPng();
  if (png.byteLength <= 256 * 1024) return png.toString('base64');
}
let input = '';
for await (const part of process.stdin) input += part;
try {
  process.stdout.write(rasterize(input) || '');
} catch {
  process.exitCode = 1;
}

import assert from 'node:assert/strict';
import test from 'node:test';
import { assess } from './visual.mjs';

const drawing =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><circle cx="25" cy="40" r="14" fill="none" stroke="black"/><circle cx="75" cy="40" r="14"/><path d="M20 40 L60 10 L80 40 Z" fill="orange"/></svg>';
const runId = 'mock-round';
test('a new drawing is rasterized before opt-in vision, with reasons bound to this round', async () => {
  let requests = 0;
  const score = async ({ image, round, signal }) => {
    requests++;
    assert.equal(round, runId);
    assert.match(image, /^iVBOR/);
    assert.equal(signal.aborted, false);
    return {
      round,
      subject: 1,
      bicycle: 2,
      posture: 0,
      integrity: 1,
      findings: ['subject_unclear', 'posture_wrong'],
    };
  };
  const unconfigured = await assess(drawing, { runId });
  assert.equal(unconfigured.reason, 'vision_off');
  assert.ok(unconfigured.image);
  assert.equal(requests, 0);
  const actual = await assess(drawing, { runId, score });
  assert.equal(requests, 1);
  assert.equal(actual.score, 4);
  assert.deepEqual(actual.findings, ['subject_unclear', 'posture_wrong']);
  assert.equal(
    (await assess(drawing, { runId, score: async () => ({ round: 'stale', score: 0 }) })).reason,
    'invalid_score',
  );
});

test('invalid drawings stay ungraded and never reach the provider', async () => {
  let calls = 0;
  for (const text of [
    '',
    '<svg/>',
    drawing.replace(/<circle.*<\/svg>/, '</svg>'),
    ...[
      '<script/>',
      '<image href="https://example.invalid"/>',
      '<rect fill="url(a)"/>',
      '<path onload="run()"/>',
      '<foreignObject/>',
      '<!ENTITY x "a">',
    ].map((x) => drawing.replace('</svg>', x + '</svg>')),
  ]) {
    const reply = await assess(text, { runId, score: () => calls++ });
    assert.equal(reply.score, undefined);
  }
  assert.equal(calls, 0);
});

test('configured vision uses the chosen protocol and never forwards account metadata', async () => {
  const { visionProvider } = await import('./visual.mjs');
  const config = { url: 'https://example.invalid/v1/responses', model: 'vision-demo', key: 'mock' };
  const provider = visionProvider(config, async (url, request) => {
    assert.equal(request.redirect, 'error');
    assert.equal(String(url), config.url);
    const body = JSON.parse(request.body);
    assert.equal(body.input[0].content[1].type, 'input_image');
    assert.doesNotMatch(request.body, /PRIVATE_FIXTURE/);
    return Response.json({
      status: 'completed',
      usage: { total_tokens: 123 },
      output: [
        {
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({
                round: runId,
                tokens: 99999,
                subject: 3,
                bicycle: 3,
                posture: 2,
                integrity: 2,
                findings: ['subject_clear', 'complete'],
              }),
            },
          ],
        },
      ],
    });
  });
  assert.equal(provider.label, 'example.invalid / vision-demo');
  const scored = await assess(drawing, { runId, score: provider.score, account: 'PRIVATE_FIXTURE' });
  assert.equal(scored.score, 10);
  assert.equal(scored.tokens, 123);
  assert.ok(scored.durationMs >= 0);
  assert.equal(visionProvider({ ...config, url: 'https://user:pass@example.invalid/v1/responses' }), null);
  assert.equal(visionProvider({ ...config, url: 'https://example.invalid/v1/responses?token=secret' }), null);
});

test('annotated synthetic image pairs preserve relative dimensions and matching evidence (mock scoring only)', async () => {
  const subject = '<ellipse cx="44" cy="17" rx="15" ry="9" fill="orange"/><path d="M50 15L89 16L52 21Z"/>';
  const pose = '<path d="M41 21L48 29L53 38M51 22L64 24" stroke="black" fill="none"/>';
  const wheel = '<circle cx="78" cy="42" r="13" fill="none" stroke="black"/>';
  const base =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><circle cx="25" cy="42" r="13" fill="none" stroke="black"/><path d="M25 42L40 25L52 42L68 25L78 42" stroke="blue" fill="none"/>' +
    subject +
    pose +
    wheel +
    '</svg>';
  const images = new Set();
  for (const [omitted, dimension, reason] of [
    [subject, 'subject', 'subject_unclear'],
    [pose, 'posture', 'posture_wrong'],
    [wheel, 'bicycle', 'wheel_missing'],
  ]) {
    const pair = [];
    for (const full of [true, false]) {
      const result = await assess(full ? base : base.replace(omitted, ''), {
        runId,
        score: async ({ round, image }) => {
          images.add(image);
          const response = {
            round,
            subject: 3,
            bicycle: 3,
            posture: 2,
            integrity: 2,
            findings: full ? ['complete'] : [reason],
          };
          if (!full) response[dimension] = 0;
          return response;
        },
      });
      pair.push(result.score);
      if (!full) assert.deepEqual(result.findings, [reason]);
    }
    assert.ok(pair[0] > pair[1]);
  }
  assert.equal(images.size, 4);
});

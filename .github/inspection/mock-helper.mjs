// Disposable service used only by the native adapter tests. No filesystem
// access to the user's assistant and no connections to a model or login server.
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { attach } from '../../scripts/inspection/monitor.mjs';

const accountId = 'CANARY_MOCK';
const member = { sourceAccountId: accountId, accountId, mode: 'codex' };
const row = {
  accountId,
  memberId: accountId,
  phase: 'active',
  history: [],
  sequence: 0,
  passStreak: 0,
  failStreak: 0,
};
const settings = {
  model: 'mock',
  effort: 'high',
  bankMode: 'builtin',
  questions: [],
  errorPolicy: 'record',
  scheduleType: 'interval',
  intervalMinutes: 60,
  concurrency: 1,
  historyLimit: 10,
  actionEnabled: false,
  confirmMinutes: 5,
  questionTimeoutSeconds: 45,
  recoveryMinutes: 10,
  recoverThreshold: 2,
  degradeThreshold: 2,
};
const standalone = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
let probes = 0, scores = 0;
const monitor = {
  state: { revision: 1, enabled: false, settings, records: { [accountId]: row } },
  pool: { connected: true, members: [member] },
  manualQueue: new Set(),
  activeChecks: new Map(),
  now: Date.now,
  inScheduleScope: () => true,
  async configure(body) {
    Object.assign(settings, body.settings);
    this.state.revision++;
    this.state.enabled = body.enabled;
  },
  async save() {},
  async runAccount() {
    throw Error('Unexpected legacy check');
  },
  async checkNow(id) {
    await this.runAccount(this.state.records[id], new AbortController().signal, true);
  },
  adapter: {
    async inspect() {
      return { available: true, eligible: true, generation: 'demo', principal: 'mock', policy: 'mock' };
    },
    async probe() {
      probes++;
      return {
        kind: 'complete',
        answer:
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50"><circle cx="${scores ? 35 : 10}" cy="10" r="7"/></svg>`,
      };
    },
  },
};
const api = attach({
  judge: {
    info: {source:'preset',preset:'mock.invalid / demo'},
    async run(body){
      if(body.model!=='demo'||body.source!=='preset')throw Error('invalid');
      return {reason:'scored',score:7,parts:[3,2,1,1],findings:['complete'],source:'mock.invalid / demo',secret:'CANARY'};
    },
  },
  monitor,
  auth: { state: { records: {} } },
  makeChallenge: () => ({}),
  gradeChallenge: () => !standalone && probes === 1
    ? { result: 'failed', reason: 'wrong_answer' }
    : { result: 'passed', reason: 'correct' },
  nextScheduledAt: (_, now) => now + 3600000,
  provider: {
    identity: 'mock',
    label: 'mock.invalid / demo',
    score: async ({ round }) => {
      scores++;
      return !standalone && scores === 1
        ? { round, subject: 1, bicycle: 1, posture: 0, integrity: 1, findings: ['wheel_missing'] }
        : { round, subject: 3, bicycle: 2, posture: 1, integrity: 2, findings: ['frame_wrong'] };
    },
  },
});
const status = () =>
  api.project({
    connected: true,
    qualityMonitor: { running: false, enabled: monitor.state.enabled, settings, records: [structuredClone(row)] },
    authMonitor: { enabled: false, running: false, records: [], settings: {
      intervalSeconds:30,cooldownSeconds:300,maxAttempts:3,requestTimeoutSeconds:20,loginTimeoutSeconds:180
    } },
  });
export const results = () => ({ probes, scores, row, settings, enabled: monitor.state.enabled });
const limits = { maxPriceCny: 0.45, maxAttempts: null, unrelated: 'CANARY' };
let stopCount = 0;
export const server = http.createServer(async (req, res) => {
  function reply(code, value) {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(value));
  }
  if (req.url === '/api/bootstrap') return reply(200, { token: 'mock',
    features: { smsProviders: [{ id: 'custom', name: 'CANARY', fields: ['CANARY'] }] } });
  if (req.headers['x-console-token'] === 'mock') {
    if (req.url === '/api/sms-policy' && req.method === 'GET') return reply(200, limits);
    if (req.method !== 'POST') return reply(405, {});
    let raw = '';
    for await (const chunk of req) raw += chunk;
    if(req.url==='/api/jobs'&&raw==='{"email":"demo@example.invalid"}')return reply(201,{job:{
      id:'12345678-0000-4000-8000-000000000001',email:'demo@example.invalid',status:'queued',secret:'CANARY'
    }});
    if (req.url === '/api/sms-policy' && raw === '{"maxAttempts":2}' && limits.maxAttempts === null) {
      limits.maxAttempts = 2;
      return reply(200, limits);
    }
    if (req.url === '/api/sms-automation' && raw === '{"enabled":false}' && ++stopCount === 1) {
      return reply(200, { enabled: false, key: 'CANARY' });
    }
    return reply(400, {});
  }
  if (req.headers['x-assistant-token'] !== 'mock') return reply(403, {});
  if (req.url === '/api/pool') return reply(200, status());
  if (req.url !== '/api/inspection' || req.method !== 'POST') return reply(404, {});
  try {
    let data = '';
    for await (const chunk of req) data += chunk;
    const command = JSON.parse(data);
    if (command.type === 'image') return reply(200, { png: await api.image(command.accountId, command.runId) });
    const result=await api.command(command);
    if(command.type==='testJudge') return reply(200,result);
    reply(200, status());
  } catch {
    reply(409, {});
  }
});
if (standalone) {
  server.listen(0, '127.0.0.1', () => console.log(server.address().port));
  process.stdin.resume();
  process.stdin.on('end', () => {
    server.close();
    server.closeAllConnections();
    process.exitCode = probes === 4 && scores === 1 ? 0 : 1;
  });
  setTimeout(() => process.exit(1), 45000).unref();
}

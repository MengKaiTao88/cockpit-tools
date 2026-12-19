import '../../src/App.css';
import { codexPageRegistry } from '../../src/components/codex/codexPageRegistry';
import {
  inspectedAccounts,
  useInspectionOverview,
  InspectionBadge,
} from '../../src/components/codex/inspection/Overview';
import {
  createDefaultCodexTopLayout,
  normalizeCodexTopLayout,
  moveCodexTopLayoutTab,
} from '../../src/utils/codexTopLayoutPreferences';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CodexOverviewTabsHeader } from '../../src/components/CodexOverviewTabsHeader';
import { InspectionPanel, InspectionWorkspace } from '../../src/components/codex/inspection/InspectionPanel';
import { CODEX_PELICAN_DEFAULT_PROMPT } from '../../src/types/codexPelican';
import { accountKey } from '../../src/components/codex/inspection/service';
import { tickAnimation, pauseAnimation } from '../../src/components/codex/inspection/animationRunner';
import { useCodexPelicanStore } from '../../src/stores/useCodexPelicanStore';

const accounts = [
  { id: 'sample', email: 'sample@example.invalid', name: '模拟成员一' },
  { id: 'second', email: 'other@example.invalid', name: '模拟成员二' },
  { id: 'other', email: 'other2@example.invalid', name: '其他分组' },
];
const apiIds = ['sample'];
const selected = new Set(['sample']);
const job = {
  smsAcquired: 2,
  pendingCancellations: 1,
  id: 'mock',
  label: 's***',
  status: 'phone_otp',
  started: 614000,
  updated: 789000,
};
const round = {
  result: 'failed',
  reason: 'wrong_answer',
  at: 2000,
  model: 'test',
  effort: 'high',
  plannedCount: 3,
  completedCount: 3,
  passedCount: 2,
};
const monitor = { enabled: false, running: false, lastCheckAt: 1000 };
const pool = {
  connected: true,
  quality: {
    ...monitor,
    settings: {
      model: 'test',
      bankMode: 'builtin',
      effort: 'high',
      intervalMinutes: 60,
      concurrency: 2,
      scheduleType: 'interval',
    },
    records: [{ id: 'sample', phase: 'active', failStreak: 1, history: [round], lastCheckedAt: 2000 }],
  },
  auth: {
    checkedMembers: 10,
    ...monitor,
    enabled: true,
    nextCheckAt: 1800000000000,
    settings: {
      intervalSeconds: 30,
      cooldownSeconds: 300,
      maxAttempts: 3,
      requestTimeoutSeconds: 20,
      loginTimeoutSeconds: 180,
    },
    records: [
      {
        id: 'sample',
        stage: 'import_error',
        lastLoginAt: 1740000000000,
        reason: 'upstream_unauthorized',
        jobId: 'mock',
      },
    ],
  },
};
const authWrites = [],
  judges = [],
  jobWrites = [],
  providerActions = [];
let poolOffline = false,
  jobsOffline = false,
  offline = false,
  malformed = false,
  reads = 0,
  writes = 0,
  opened = '',
  native = 0,
  added = 0;
let smsReads = 0,
  smsOffline = false,
  readOnly = false;
const smsWrites = [],
  checks = [];
let finishCheck,
  holdCheck = false,
  badJob = false,
  detailError = false,
  smsRead = false;
const transitions = [];
let backendMock = { state: 'original', desktop: '104', number: '24' };
const maskedExports = [];
const orders = [];
const configurations = [];
const cardImages = [];
const animations = [];
let nativeBusy = false;
const safePixel =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==';
const sms = {
  providers: ['示例平台'],
  policy: { balanceRetrySeconds: 15, memoryFailureLimit: 10, priceOrder: 'desc' },
  limits: { cents: 45, attempts: null },
};
window.__TAURI_INTERNALS__ = {
  invoke: async (cmd, args) => {
    if (cmd === 'list_codex_accounts') return accounts;
    if (cmd === 'codex_local_access_get_state') return { collection: { accountIds: apiIds } };
    if (cmd === 'codex_pelican_active') return nativeBusy ? { status: 'running' } : null;
    if (cmd === 'codex_pelican_start') {
      animations.push(args.request);
      return { id: 'mock-' + animations.length, revision: 1, status: 'completed', items: [] };
    }
    if (cmd === 'plugin:dialog|save') return 'mock.json';
    if (cmd === 'save_text_file') {
      maskedExports.push(args.content);
      return;
    }
    if (cmd === 'codex_wakeup_get_state')
      return {
        modelPresets: [
          {
            id: 'one',
            name: 'Demo Vision',
            model: 'demo-vision',
            allowedReasoningEfforts: ['medium', 'high'],
            defaultReasoningEffort: 'medium',
          },
        ],
      };
    if (cmd === 'inspection_update_status' && args.check === false) return 'current';
    if (cmd === 'plugin:opener|open_url') {
      opened = args.url;
      return;
    }
    if (cmd === 'codex_pelican_history')
      return {
        items: [true, false].map((hasHtml) => ({
          prompt: CODEX_PELICAN_DEFAULT_PROMPT,
          model: 'demo-animation', effort: 'medium',
          items: [{ accountId: 'sample', status: 'completed', hasHtml, startedAt: 1000, finishedAt: 5200,
            ...(hasHtml && { responseModel: 'demo-returned', usage: { input_tokens: 10, output_tokens: 5 } }) }],
        })),
      };
    if (cmd === 'codex_pelican_artifact')
      return {
        html: '<svg onload="alert(1)"><script>CANARY_SECRET</script><image href="https://example.invalid"/><circle r="4" fill="url(https://example.invalid)"/></svg>',
      };
    if (cmd !== 'codex_inspection') throw Error('unexpected command');
    if (['save', 'configure', 'check', 'retryImport'].includes(args.query.kind)) writes++;
    if (offline || (args.query.kind === 'pool' ? poolOffline : jobsOffline)) throw 'offline';
    reads++;
    const q = args.query;
    if (q.kind === 'previewPlan') return { targets: 1, next: 2400000 };
    if (q.kind === 'backend') {
      if (q.action !== 'status') transitions.push(q);
      return q.action === 'status' ? backendMock : { state: 'complete' };
    }
    if (q.kind === 'appendOrder') {
      orders.push(q);
      if (q.order.id === 'ERR-2') throw 'changed';
      return { version: 'a'.repeat(64), result: orders.length === 1 ? 'saved' : 'existing' };
    }
    if (q.kind === 'transfers')
      return { rows: [{ job: 'other', account: pool.auth.records[0].id, status: 'imported' }] };
    if (q.kind === 'smsProvider') {
      if (q.action !== 'status') providerActions.push(q);
      return { saved: true, connected: true };
    }
    if (q.kind === 'createJob' || q.kind === 'jobAction') {
      jobWrites.push(q);
      return job;
    }
    if (q.kind === 'judge') {
      judges.push(q);
      if (q.test) return { reason: 'scored', score: 8, source: '127.0.0.1 / sample' };
      return pool;
    }
    if (q.kind === 'recovery') {
      authWrites.push(q);
      return pool;
    }
    if (q.kind === 'configure') configurations.push(q);
    if (q.kind === 'check') {
      if (!q.confirmed || !q.version) throw Error('missing consent');
      checks.push(q);
      if (holdCheck)
        await new Promise((resolve) => {
          finishCheck = resolve;
        });
    }
    if (q.kind === 'image') {
      cardImages.push(q);
      return { png: safePixel };
    }
    if (q.kind === 'detail' && badJob) return { ...job, id: 'wrong', label: 'CANARY_ERROR' };
    if (q.kind === 'detail' && detailError) throw 'incompatible';
    if (q.kind === 'detail' && smsRead)
      return {
        ...job,
        delivery: '助手已读取',
        sms: '已提交',
        provider: '模拟任务平台',
        pendingCancellations: 2,
      };
    if (malformed) return { ...pool, quality: { ...pool.quality, records: null } };
    if (args.query.kind === 'jobs')
      return {
        page: args.query.page,
        pages: 2,
        total: 22,
        readOnly,
        jobs: args.query.page === 2 ? [{ ...job, id: 'other', label: 'z***', status: 'completed' }] : [job],
      };
    if (args.query.kind === 'detail' && args.query.id === 'other')
      return { ...job, id: 'other', label: 'z***', status: 'completed', readOnly };
    if (args.query.kind === 'detail')
      return {
        ...job,
        accepted: true,
        sms: '等待短信超时',
        delivery: '送达情况未知',
        provider: '模拟任务平台',
        automation: false,
        failedCancellations: 1,
        readOnly,
      };
    if (args.query.kind === 'smsSettings') {
      smsReads++;
      if (smsOffline) throw 'incompatible';
      return structuredClone(sms);
    }
    if (args.query.kind === 'stopSms' || args.query.kind === 'restrictSms') {
      if (!args.query.confirmed) throw 'invalid';
      if (args.query.kind === 'restrictSms' && args.query.original.cents !== sms.limits.cents)
        throw 'changed';
      smsWrites.push(args.query);
      if (args.query.kind === 'stopSms') return { stopped: true };
      sms.limits = args.query.limits;
      return sms;
    }
    return structuredClone({ ...pool, readOnly });
  },
};
function Fixture() {
  const [view, change] = useState('overview');
  const [adding, modal] = useState('');
  const [directory, updateDirectory] = useState(accounts);
  const overview = useInspectionOverview(accounts, view === 'overview');
  const visible = inspectedAccounts(
    {
      accounts,
      groups: [],
      searchQuery: '模拟',
      tagFilter: [],
      filterTypes: [],
      groupFilter: [],
      resolveDisplayName: (a) => a.name,
      compareAccounts: () => 0,
    },
    overview.matching,
  );
  const layout = createDefaultCodexTopLayout();
  const pageRegistry = codexPageRegistry(
    (key) =>
      ({
        'overview.title': '账号总览',
        'codex.modelProviders.tab': '模型供应商',
        'codex.wakeup.tab': '唤醒任务',
        'codex.sessionManager.title': '会话管理',
        'codex.quotaHistory.title': '额度趋势',
      })[key] ?? key,
  );
  return (
    <div className="codex-accounts-page">
      {adding && (
        <>
          <button onClick={() => modal('')}>结束模拟授权</button>
          <button
            onClick={() => {
              updateDirectory([...accounts, { id: 'new', email: 'new@example.invalid', name: '新账号' }]);
              modal('ok');
            }}
          >
            模拟授权成功
          </button>
        </>
      )}
      <CodexOverviewTabsHeader
        tabs={layout.order}
        tabPlacement={layout.placement}
        pageRegistry={pageRegistry}
        active={view}
        onTabChange={change}
      />
      {view === 'overview' && (
        <>
          <input value="保留筛选" readOnly />
          <button onClick={() => added++}>添加账号</button>
          <button onClick={() => native++}>账号测智</button>
          <InspectionPanel overview={overview} authorize={() => {}} accounts={accounts}>
            <div>
              原始列表
              {visible.map((a) => (
                <div key={a.id}>
                  {a.name}
                  <InspectionBadge id={a.id} />
                </div>
              ))}
            </div>
          </InspectionPanel>
        </>
      )}
      {['quality', 'auth', 'jobs'].includes(view) && (
        <InspectionWorkspace
          view={view}
          adding={!!adding}
          oauthAdded={adding === 'ok'}
          addAccount={() => modal('open')}
          accounts={directory}
          apiIds={apiIds}
          authorize={() => {}}
          selected={selected}
          change={change}
        />
      )}
    </div>
  );
}
const wait = () => new Promise((resolve) => setTimeout(resolve, 32));
const check = (ok, why) => {
  if (!ok) throw new Error(why);
};
const buttons = () =>
  [...document.querySelectorAll('button,[role=button]')].filter((b) => b.getClientRects().length);
const find = (text) =>
  (text === '关闭抽屉' ? buttons().reverse() : buttons()).find(
    (b) =>
      (b.ariaLabel || b.innerText).trim() === text ||
      (text === '账号历史' && b.ariaLabel?.startsWith('账号历史 · ')),
  );
const click = async (text) => {
  check(find(text), 'missing ' + text);
  find(text).click();
  await wait();
};
const has = (text) => document.body.innerText.includes(text);
async function inspectFirst() {
  const row = document.querySelector('.ci-split .ci-row');
  row.focus();
  row.click();
  await wait();
  check(document.querySelector('dialog[open] .ci-detail'), 'details only on click');
}
async function compareLayout(platform = false) {
  const root = document.getElementById('root');
  for (const [width, left, right] of [
    [1310, 763.4, 492.6],
    [728, 392.3, 301.8],
    [390, 374, 374],
  ]) {
    root.style.width = width + 'px';
    await wait();
    const [a, b] = [
      ...document.querySelectorAll(platform ? '.ci-providers>.ci-card' : '.ci-split>.ci-card'),
    ].map((el) => el.getBoundingClientRect());
    if (!platform) {
      check(!b && !document.querySelector('.ci-detail') && a.width >= width - 48, 'full list ' + width);
      check(document.querySelectorAll('.ci-stat').length === 4, 'metrics');
      continue;
    }
    const cardWidth = width === 1310 ? 629 : width === 728 ? 346 : 374;
    check(
      a &&
        b &&
        Math.abs(a.width - (platform ? cardWidth : left)) < 1 &&
        Math.abs(b.width - (platform ? cardWidth : right)) < 1,
      'preview detail width ' + width,
    );
    check(
      width === 390 ? b.top > a.bottom : Math.abs(a.top - b.top) < 1,
      'preview detail placement ' + width,
    );
  }
  root.style.width = '';
  await wait();
}
async function exercise() {
  pool.auth.records[0].id = pool.quality.records[0].id = await accountKey('sample');
  pool.auth.records[0].stage = 'healthy';
  createRoot(document.getElementById('root')).render(<Fixture />);
  await wait();
  const legacy = normalizeCodexTopLayout({
    order: ['overview', 'wakeup', 'sessions', 'quota-history', 'proxy'],
  });
  check(
    legacy.order.slice(0, 5).join() === 'overview,wakeup,sessions,quota-history,proxy' &&
      legacy.placement.quality === 'more',
    'preserve saved five',
  );
  const moved = moveCodexTopLayoutTab(legacy, legacy.order.indexOf('jobs'), 0);
  const reloaded = normalizeCodexTopLayout(JSON.parse(JSON.stringify({ order: moved.order })));
  check(
    reloaded.placement.jobs === 'top' && reloaded.placement.proxy === 'more' && reloaded.order[0] === 'jobs',
    'pin jobs in place of proxy',
  );
  const order = [...document.querySelectorAll('.filter-tab')].map((b) => b.ariaLabel);
  check(order.length === 5, 'five tabs total');
  await click('更多');
  check(document.querySelectorAll('.page-more-menu-item').length === 6, 'all six other tabs in More');
  await click('更多');
  check(order.join('|').includes('额度趋势|智力巡检|掉线恢复|登录任务'), 'Codex tab order');
  check(!find('自动巡检') && find('账号测智') && find('添加账号'), 'original controls only');
  for (let i = 0; i < 20 && !find('查看账号历史'); i++) await wait();
  check(has('初次异常') && reads === 1, 'single overview read across accounts');
  check(has('巡检未知') && has('模拟成员二'), 'unmatched overview member');
  await click('需处理');
  check(has('模拟成员一') && !has('模拟成员二'), 'overview intersection');
  await click('检测中');
  check(!has('模拟成员一') && !has('模拟成员二'), 'no checks in progress');
  await click('全部');
  check(has('模拟成员一') && has('模拟成员二') && !has('其他分组'), 'show all members');
  await click('查看账号历史');
  check(
    has('原始列表') && has('2/3') && document.querySelector('dialog[open]'),
    'direct history keeps overview',
  );
  document.querySelector('dialog[open]').dispatchEvent(new Event('cancel', { cancelable: true }));
  await wait();
  check(!document.querySelector('dialog[open]') && has('原始列表'), 'cancel returns to overview');
  pool.auth.records[0].stage = 'import_error';
  await click('账号测智');
  await click('智力巡检');
  check(!has('原始列表') && has('鹈鹕智力自动巡检'), 'quality page replaces overview');
  check(
    has('单账号间隔') && has('裁判视觉模型名') && has('最近一次') && has('上一次'),
    'inline settings and paired evidence',
  );
  check(
    has('API 内账号 (1)') && has('非 API 内 (2)') && !has('@example.invalid'),
    'masked OAuth members by local pool',
  );
  await click('非 API 内 (2)');
  check(has('未测试') && !has('答错'), 'missing records never inherit the previous account');
  await click('API 内账号 (1)');

  check(has('待复测') && has('答错'), 'incorrect answer');
  check(!find('自动巡检') && !find('查看账号历史'), 'no stacked accounts');
  // Measured from the approved standalone preview. Compare the content column,
  // independent of the WebView sidebar, Windows scale setting and monitor size.
  for (const [width, columns, inset, cardWidth] of [
    [1310, 5, 20, 244.4],
    [728, 3, 12, 228.7],
    [390, 2, 8, 184],
  ]) {
    document.getElementById('root').style.width = width + 'px';
    await wait();
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    const card = box('.ci-account');
    check(
      Math.abs(card.width - cardWidth) < 1 &&
        Math.abs(box('.ci-panel').left - box('.ci-workspace').left - inset) < 1,
      'preview card geometry ' + width,
    );
    check(
      getComputedStyle(document.querySelector('.ci-accounts')).gridTemplateColumns.split(' ').length ===
        columns,
      'preview columns ' + width,
    );
    const picture = box('.ci-picture');
    check(Math.abs(picture.width / picture.height - 1.48) < 0.01, 'preview image ratio');
    check(document.querySelectorAll('.ci-account .ci-evidence').length === 2, 'paired picture slots');
    check(
      document.querySelector('.filter-tab.active .ci-nav-start') &&
        getComputedStyle(document.querySelector('.filter-tab.active'), '::after').height === '3px',
      'native tab highlight',
    );
    check(
      getComputedStyle(document.querySelector('.ci-panel')).borderRadius === '14px',
      'preview panel radius',
    );
  }
  document.getElementById('root').style.width = '';
  await wait();
  await click('收起配置');
  check(!has('单账号间隔') && find('展开配置'), 'collapse inline settings');
  await click('展开配置');
  await click('降智');
  check(find('账号历史'), 'low score filter');
  await click('正常');
  check(!find('账号历史') && has('没有匹配的账号'), 'filter hides incorrect answers');
  await click('全部');
  const trigger = find('账号历史');
  check(trigger, 'focusable account history');
  trigger.focus();
  await click('账号历史');
  check(document.querySelector('dialog[open]') && has('2/3'), 'history drawer');
  const drawer = document.querySelector('dialog[open]');
  check(
    Math.abs(drawer.getBoundingClientRect().right - document.documentElement.clientWidth) <= 1 &&
      drawer.clientWidth <= 540,
    'right drawer ' +
      [
        drawer.getBoundingClientRect().right,
        drawer.clientWidth,
        innerWidth,
        document.documentElement.clientWidth,
      ].join(','),
  );
  await click('掉线记录');
  check(has('导入未确认'), 'same account authorization');
  await click('查看任务');
  await click('‹ 返回掉线恢复');
  check(find('掉线记录').ariaPressed === 'true', 'remember drawer tab');
  await click('智力记录');
  check(!document.querySelector('img'), 'native history loads only on demand');
  document.querySelector('dialog summary').click();
  for (let i = 0; i < 20 && !document.querySelector('img'); i++) await wait();
  const img = document.querySelector('img');
  check(
    img && !/script|onload|example.invalid|CANARY|url\(/.test(decodeURIComponent(img.src)) && has('缺图'),
    'static image',
  );
  await click('关闭抽屉');
  check(document.activeElement?.ariaLabel?.startsWith('账号历史 · '), 'restore focus');
  const pickModel = async (name) => {
    const select = document.querySelector('select[aria-label="' + name + '"]');
    check(select?.options[1]?.text === 'Demo Vision', 'live presets ' + name);
    select.value = 'demo-vision';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await wait();
  };
  await pickModel('测试模型预设');
  check(document.querySelector('.ci-fields input').value === 'demo-vision', 'inline preset');
  await click('保存配置');
  check(
    !document.querySelector('option[value="cockpitMixed"]'),
    'legacy assistant offers no unsupported bank',
  );
  await pickModel('检测模型预设');
  check(document.querySelector('.inspection-settings input').value === 'demo-vision', 'drawer preset');
  document.querySelector('.inspection-settings input[type=checkbox]').click();
  await wait();
  check(find('保存设置').disabled && has('消耗模型额度'), 'cost consent');
  await click('关闭抽屉');
  await click('放弃修改');
  await click('掉线恢复');
  await click('API 成员 (1)');
  check(has('按账号 ID') && has('上次检查 10 个成员'), 'separate API directory and checked count');
  await click('返回掉线记录');
  check(
    has('上次自动重登') && has('下次检查') && has('导入失败') && !has('恢复记录') && !has('接码管理'),
    'auth',
  );
  await compareLayout();
  check(has('上次检查 10 个成员') && has('掉线记录 1 条'), 'scope vs records');
  await click('恢复设置');
  check(has('人工暂停') && has('重试上限'), 'policy viewer');
  await click('保存恢复设置');
  check(!authWrites.length && has('可能触发'), 'recovery warning');
  await click('确认执行');
  check(authWrites[0]?.confirmed && authWrites[0]?.settings?.intervalSeconds === 30, 'save settings');
  await click('立即检查');
  check(has('可能触发') && !writes, 'check is explicit');
  await click('确认执行');
  check(authWrites.length === 2 && authWrites[1].check, 'active check');
  await inspectFirst();
  check(document.querySelectorAll('.ci-event').length >= 3, 'timeline');
  await click('查看登录任务');
  check(find('任务进度') && !has('模拟任务平台'), 'separate task progress');
  await click('接码记录');
  check(has('短信事件') && has('送达情况未知') && has('短信请求已受理'), 'detail');
  await click('查看详情');
  check(has('最后活动') && has('发起时间'), 'exact timestamps');
  await click('关闭抽屉');
  await click('返回掉线恢复');
  check(has('导入失败') && find('查看登录任务'), 'return to source account');
  await click('关闭抽屉');
  await click('账号总览');
  await click('添加账号');
  await click('登录任务');
  check(!has('短信事件') && !has('模拟任务平台') && !smsReads && !smsWrites.length, 'list privacy');
  check(has('共 22 条登录任务') && has('本页任务'), 'total vs page');
  await click('新建任务');
  const address = document.querySelector('dialog input[type=email]');
  check(address && !jobWrites.length && !opened, 'desktop creation');
  const paste = async (text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    address.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
    await wait();
  };
  await paste('first@example.invalid\nsecond@example.invalid');
  check(!address.value && find('确认创建本人任务').disabled, 'no ambiguous email');
  await paste('bad%demo@example.invalid');
  check(!address.value && find('确认创建本人任务').disabled, 'do not truncate unsupported local name');
  await paste('demo@example.invalid----CANARY_EXTRA----ignored');
  check(
    address.value === 'demo@example.invalid' && !document.body.innerText.includes('CANARY_EXTRA'),
    'only address extracted',
  );
  await click('确认创建本人任务');
  check(jobWrites.length === 1 && jobWrites[0].confirmed && !opened && find('任务进度'), 'created detail');
  await click('本人授权');
  check(jobWrites.length === 1 && has('验证窗口'), 'confirm first');
  await click('确认继续');
  check(jobWrites.length === 2 && jobWrites[1].action === 'browser' && !opened, 'continue chosen task');
  await click('关闭抽屉');
  check(has('分类和搜索仅限本页') && find('上一页').disabled, 'first page');
  await compareLayout();
  await click('下一页');
  check(has('z***') && !has('s***') && find('下一页').disabled, 'second page');
  const searchPage = async (value) => {
    const input = document.querySelector('input[type=search]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await wait();
  };
  await searchPage('s***');
  check(!find('任务进度') && has('暂无匹配'), 'search only current page');
  await searchPage('Z');
  await inspectFirst();
  await click('接码记录');
  await click('任务进度');
  check(
    has('z***') && document.querySelector('input[type=search]').value === 'Z' && find('下一页').disabled,
    'remember page and search',
  );
  await click('关闭抽屉');
  check(document.activeElement?.classList.contains('ci-row'), 'restore row focus');
  await searchPage('');
  await click('上一页');
  await click('已完成');
  check(!find('任务进度') && has('暂无匹配'), 'jobs filter');
  await click('需处理');
  check(find('需处理').ariaPressed === 'true' && !find('任务进度'), 'restore job filter');
  smsOffline = true;
  await click('接码平台');
  check(has('无法读取接码设置') && !find('任务进度'), 'secondary settings only');
  await click('使用记录');
  check(has('单个任务') && !has('模拟任务平台'), 'no invented usage history');
  await click('平台设置');
  smsOffline = false;
  await click('重新读取');
  check(has('示例平台') && find('保存限额').disabled && !smsWrites.length, 'no write on open');
  const edit = async (value) => {
    const input = document.querySelector('.inspection-sms input[type=number]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await wait();
  };
  await compareLayout(true);
  check(has('报价重试间隔') && has('价格顺序') && has('渠道移出阈值'), 'desktop SMS strategy');
  await click('检查连接');
  check(
    providerActions.length === 1 && providerActions[0].action === 'test' && has('已连接') && !opened,
    'local provider check',
  );
  await edit('0.30');
  await click('保存限额');
  sms.limits.cents = 40;
  await click('确认执行');
  check(!smsWrites.length && has('设置已变化') && !find('保存限额'), 'do not overwrite a changed limit');
  await click('重新读取');
  check(has('单号 ¥0.40') && find('保存限额')?.disabled, 'reset editor after conflict');
  await edit('0.46');
  check(find('保存限额').disabled, 'reject raised limit');
  await edit('0.35');
  await click('保存限额');
  await click('取消');
  check(!smsWrites.length, 'cancel limit');
  await click('保存限额');
  const confirm = find('确认执行');
  confirm.click();
  confirm.click();
  await wait();
  check(has('已保存限额') && smsWrites.length === 1 && smsWrites[0].limits.cents === 35, 'save limit once');
  await click('停止全部自动接码');
  check(has('尝试释放号码'), 'stop warning');
  await click('取消');
  check(smsWrites.length === 1, 'cancel stop');
  await click('停止全部自动接码');
  await click('确认执行');
  check(has('助手已确认停止') && smsWrites.length === 2 && smsWrites[1].kind === 'stopSms', 'stop once');
  await click('返回登录任务');
  check(
    !has('接码平台配置') && !find('保存限额') && find('接码平台').ariaExpanded === 'false',
    'collapse settings',
  );
  await click('接码平台');
  check(has('单号 ¥0.35') && find('返回登录任务').ariaExpanded === 'true', 'reopen settings');
  await click('返回登录任务');
  check(document.activeElement === find('接码平台'), 'restore platform focus');
  await inspectFirst();
  await click('接码记录');
  check(
    has('等待短信超时') &&
      has('模拟任务平台') &&
      has('未运行') &&
      has('订单取消失败') &&
      !has('接码平台配置'),
    'task detail',
  );
  await click('关闭抽屉');
  smsRead = true;
  await click('接码平台');
  await click('使用记录');
  await click('查看接码记录');
  check(
    has('助手已读取') && has('正在取消 2 笔订单') && !has('送达情况未知'),
    'delivery evidence and pending cancellation',
  );
  smsRead = false;
  await click('关闭抽屉');
  badJob = true;
  await click('下一页');
  await inspectFirst();
  check(has('任务编号不匹配') && !has('CANARY') && !has('助手已读取'), 'mismatched detail fails closed');
  badJob = false;
  detailError = true;
  await click('重新连接');
  check(has('接口不兼容') && find('上一页'), 'detail error leaves list available');
  detailError = false;
  await click('重新连接');
  await click('关闭抽屉');
  await click('上一页');
  readOnly = true;
  await click('刷新');
  check(!find('接码平台') && has('本机后台只读'), 'read-only list');
  await inspectFirst();
  await click('任务进度');
  await click('接码记录');
  check(
    !find('查看接码平台') && !find('新建任务') && smsReads === 5 && smsWrites.length === 2,
    'read-only detail',
  );
  readOnly = false;
  await click('关闭抽屉');
  poolOffline = true;
  await click('智力巡检');
  check(has('无法连接'), 'pool unavailable');
  await click('登录任务');
  await inspectFirst();
  check(find('任务进度'), 'job service independent');
  await click('关闭抽屉');
  await click('账号总览');
  poolOffline = false;
  jobsOffline = true;
  await click('登录任务');
  check(has('无法连接'), 'jobs unavailable');
  await click('智力巡检');
  check(has('上次巡检'), 'pool independent');
  await click('账号总览');
  jobsOffline = false;
  offline = true;
  await click('智力巡检');
  check(!find('备用工作台') && find('重新连接'), 'offline retry');
  await click('账号总览');
  await click('账号测智');
  check(!opened && native === 2 && added === 1, 'fallback or native actions');
  check(document.querySelector('input').value === '保留筛选', 'original controls');
  await click('智力巡检');
  offline = false;
  await click('重新连接');
  check(has('上次巡检') && !writes, 'reconnect');
  for (const theme of ['dark', 'light']) {
    document.body.dataset.theme = theme;
    document.getElementById('root').style.width = '350px';
    for (const name of ['智力巡检', '掉线恢复', '登录任务', '接码平台']) {
      await click(name);
      const panel = document.querySelector('.ci-workspace');
      check(
        panel.scrollWidth <= panel.clientWidth + 1 && find('智力巡检') && find('登录任务'),
        'overflow ' + name,
      );
    }
  }
  await click('更多');
  check(
    find('账号总览') && find('额度趋势') && document.querySelectorAll('.page-more-menu-item').length === 6,
    'compact header and More',
  );
  await click('更多');
  await click('账号总览');
  document.getElementById('root').style.width = '';
  await wait();
  const record = pool.quality.records[0];
  pool.quality.inspection = {
    version: 'v2',
    judge: { source: 'local', preset: null },
    targets: 2,
    initialized: true,
    provider: 'mock.invalid / sample',
    policy: {
      mode: 'both',
      vision: true,
      threshold: 6,
      isolate: false,
      restore: false,
      confirmMinutes: 2,
      recoveryMinutes: 10,
      maxRetests: 2,
      degradeThreshold: 2,
      recoverThreshold: 2,
      questionTimeoutSeconds: 45,
    },
  };
  record.canCheck = true;
  round.runId = 'round1';
  round.tokens = 56;
  round.probeMs = 2300;
  round.basis = 'demo';
  round.visual = {
    reason: 'scored',
    score: 7,
    parts: [3, 1, 1, 2],
    findings: ['wheel_missing'],
    source: 'mock.invalid / sample',
    durationMs: 1230,
    tokens: 123,
  };
  pool.auth.records[0].ticket = 'test';

  await click('智力巡检');
  check(has('60 分钟') && has('低分先复测') && find('立即测试全部有额度账号'), 'plan at a glance');
  check(has('56 Token') && has('123 Token') && has('2.3 秒') && has('1.2 秒'), 'separate probe and judge metrics');
  await click('保存配置');
  check(has('2 个账号') && has('8 次检测') && has('2 次视觉评分') && find('保存设置').disabled, 'estimate');
  await click('关闭抽屉');
  record.lastCheckedAt = 3000;
  await click('账号总览');
  await click('智力巡检');
  await click('账号历史');
  check(has('本次没有对应证据') && !has('本轮 · round1'), 'missing current round');
  record.lastCheckedAt = 2000;
  await click('关闭抽屉');
  await click('账号总览');
  await click('智力巡检');
  await click('账号历史');
  check(!writes && has('7/10') && has('缺少车轮') && has('mock.invalid'), 'visual results');
  await click('复测');
  check(!writes, 'canceled check');
  await click('取消');
  await click('复测');
  await click('确认执行');
  check(writes === 1, 'single check');
  await click('关闭抽屉');
  await click('掉线恢复');
  await inspectFirst();
  await click('仅重试导入');
  await click('确认执行');
  check(writes === 2, 'retry only import');
  await click('关闭抽屉');
  await click('账号总览');
  malformed = true;
  await click('智力巡检');
  for (let i = 0; i < 20 && !has('增强面板暂时不可用'); i++) await wait();
  check(has('增强面板暂时不可用'), 'optional panel failed in isolation');
  await click('账号总览');
  await click('账号测智');
  await click('添加账号');
  check(native === 3 && added === 2 && writes === 2, 'native controls after panel error');
  malformed = false;
  await click('账号总览');
  await click('智力巡检');
  check(has('上次巡检'), 'panel recovers after closing');
  const show = HTMLElement.prototype.showPopover;
  try {
    HTMLElement.prototype.showPopover = undefined;
    await click('账号总览');
    await click('添加账号');
    check(added === 3 && !document.getElementById('codex-add-options'), 'legacy add without popover');
  } finally {
    HTMLElement.prototype.showPopover = show;
  }
  accounts[0].quota = { hourly_percentage: 72, weekly_percentage: 60 };
  accounts[1].quota = { hourly_percentage: 99, weekly_percentage: 57 };
  accounts[2].quota = { hourly_percentage: 99, weekly_percentage: 0 };
  record.lastRunId = round.runId;
  round.mode = 'both';
  round.visual.hasImage = true;
  round.visual.rubric = 'same';
  record.history.unshift({ ...round, runId: 'round0', at: 1000, visual: { ...round.visual, score: 9 } });
  const nextId = await accountKey('second'),
    emptyId = await accountKey('other');
  pool.quality.records.push(
    { ...record, id: nextId, history: [], lastRunId: undefined },
    { ...record, id: emptyId, history: [] },
  );
  await click('智力巡检');
  await click('账号历史');
  check(
    document.querySelectorAll('dialog .inspection-drawings img').length === 2 &&
      cardImages.every((x) => x.account === record.id && ['round1', 'round0'].includes(x.runId)),
    'two images belong to selected member',
  );
  [...document.querySelectorAll('dialog summary')].find(s => s.textContent === '原生测智历史图').click();
  await wait();
  check(has('返回 demo-returned') && has('返回 未上报') && has('4.2 秒 · 15 Token'), 'native model and usage report');
  await click('关闭抽屉');
  await click('测试视觉裁判连通性');
  check(has('合成图片') && !judges.length && writes === 2, 'no account probe on open');
  await pickModel('裁判视觉模型名预设');
  await click('确认测试一次');
  check(
    judges[0]?.test && judges[0].model === 'demo-vision' && !judges[0].account && has('8/10'),
    'synthetic test',
  );
  await click('保存裁判');
  check(judges.length === 2 && !judges[1].test && judges[1].confirmed, 'judge saved');
  await click('关闭抽屉');
  pool.quality.inspection.benchmarks = ['cockpitMixed', 'simple1', 'NOT_AVAILABLE'];
  pool.quality.inspection.initialized = false;
  await click('刷新');
  await click('立即测试全部有额度账号');
  check(find('保存设置') && has('定时智力巡检') && !has('暂无确认有额度'), 'configure first');
  const bank = document.querySelector('select[aria-label="测试题目"]');
  check(bank?.value === 'cockpitMixed' && !has('NOT_AVAILABLE') && has('8 次检测'), 'default official bank');
  bank.value = 'simple1';
  bank.dispatchEvent(new Event('change', { bubbles: true }));
  await wait();
  check(has('4 次检测') && has('单题仅供观察') && find('保存设置').disabled, 'single question with drawing');
  const action = [...document.querySelectorAll('label')].find((l) => l.textContent.includes('自动隔离'));
  check(action?.querySelector('input')?.disabled, 'single question cannot isolate');
  bank.value = 'builtin';
  bank.dispatchEvent(new Event('change', { bubbles: true }));
  await wait();
  check(has('8 次检测') && !has('单题仅供观察'), 'restore rotation');
  const modePicker = () => document.querySelector('.inspection-settings option[value="drawing"]').parentElement;
  const consent = () => [...document.querySelectorAll('.inspection-settings input[type=checkbox]')].at(-1);
  await pickModel('检测模型预设');
  modePicker().value = 'drawing';
  modePicker().dispatchEvent(new Event('change', { bubbles: true }));
  await wait();
  consent().click();
  await wait();
  await click('关闭抽屉');
  await click('测试视觉裁判连通性');
  await click('关闭抽屉');
  pool.quality.inspection.version = 'v3';
  pool.quality.inspection.provider = 'mock.invalid / second';
  await click('账号总览');
  await click('智力巡检');
  await click('保存配置');
  check(modePicker().value === 'drawing' && document.querySelector('.inspection-settings input').value === 'demo-vision'
    && !consent().checked && !configurations.length, 'remember selections but never consent across drawers and tabs');
  await click('关闭抽屉');
  await click('放弃修改');
  pool.quality.inspection.initialized = true;
  await click('刷新');
  await click('保存配置');
  modePicker().value = 'animation';
  modePicker().dispatchEvent(new Event('change', { bubbles: true }));
  await wait();
  check(has('动画定时已关闭') && find('开始一次原生动画').disabled, 'animation opt-in only');
  await click('全部可用');
  check(has('已选 2 / 3') && has('额度不足'), 'preview includes excluded members');
  consent().click();
  await wait();
  await pickModel('动画模型预设');
  check(find('开始一次原生动画').disabled && !animations.length, 'change clears consent');
  consent().click();
  await wait();
  nativeBusy = true;
  await click('开始一次原生动画');
  check(!animations.length && has('原生测智正在使用'), 'native batch is never preempted');
  nativeBusy = false;
  consent().click();
  await wait();
  await click('开始一次原生动画');
  check(animations.length === 1 && animations[0].model === 'demo-vision' &&
    animations[0].prompt === CODEX_PELICAN_DEFAULT_PROMPT && animations[0].accountIds.join() === 'sample,second',
    'manual uses original prompt and exact selection');
  check(useCodexPelicanStore.getState().visible, 'manual opens native results');
  useCodexPelicanStore.getState().minimize();
  await click('原生鹈鹕动画');
  check(has('已选 2 / 3') && !consent().checked, 'remember manual selection without consent');
  const animationMode = document.querySelector('dialog option[value="timer"]').parentElement;
  animationMode.value = 'timer';
  animationMode.dispatchEvent(new Event('change', { bubbles: true }));
  await wait();
  consent().click();
  await wait();
  const now = Date.now;
  let time = now();
  try {
    Date.now = () => time;
    await click('保存并启用动画计划');
    check(animations.length === 1 && find('暂停动画计划'), 'no initial spend');
    time += 3600001;
    await tickAnimation(true);
    check(animations.length === 1, 'no catchup after restart');
    time += 3600001;
    pool.quality.enabled = true;
    await tickAnimation();
    pool.quality.enabled = false;
    check(animations.length === 1, 'assistant timer takes precedence');
    time += 3600001;
    accounts[1].requires_reauth = true;
    accounts[2].quota.weekly_percentage = 90;
    await Promise.all([tickAnimation(), tickAnimation()]);
    check(animations.length === 2 && animations[1].accountIds.join() === 'sample', 'no duplicate or scope expansion');
    check(!useCodexPelicanStore.getState().visible, 'schedule never opens a modal');
    check(useCodexPelicanStore.getState().active?.id === 'mock-2', 'new scheduled batch replaces completed manual result');
    pauseAnimation();
    time += 3600001;
    await tickAnimation();
    check(animations.length === 2, 'paused');
  } finally {
    Date.now = now;
    accounts[1].requires_reauth = false;
    accounts[2].quota.weekly_percentage = 0;
  }
  await wait();
  await click('清空记录');
  await click('仅清空本页');
  check(has('恢复显示') && !has('缺少车轮'), 'cleared card is local');
  await click('恢复显示');
  check(has('缺少车轮'), 'previous evidence restored');
  record.checking = true;
  record.checkStartedAt = Date.now() - 5000;
  await click('刷新');
  check(has('开始 · 已用'), 'live check elapsed');
  await click('立即测试全部有额度账号');
  check(has('本次跳过 1 个 API 成员') && has('正在检测'), 'show omitted member before submission');
  await click('取消');
  record.checking = false;
  await click('刷新');
  await click('立即测试全部有额度账号');
  check(
    has('2 个账号') && has('8 次检测') && has('mock.invalid') && writes === 2,
    'batch confirms total model use',
  );
  await click('取消');
  check(writes === 2, 'canceled batch');
  holdCheck = true;
  await click('立即测试全部有额度账号');
  const start = find('确认执行');
  start.click();
  start.click();
  await wait();
  check(
    checks.length === 2 && checks[1].account === record.id && checks[1].previous === 'round1',
    'only first check in flight',
  );
  await click('停止后台检测');
  await click('停止后续提交');
  finishCheck();
  await wait();
  check(checks.length === 2 && has('其余已停止'), 'stop never replays an active check');
  await click('立即测试全部有额度账号');
  await click('确认执行');
  pool.quality.records[1].queued = true;
  finishCheck();
  await wait();
  check(checks.length === 3 && has('其余已停止'), 'skip newly queued member after a preceding check');
  pool.quality.records[1].queued = false;
  await click('刷新');
  await click('立即测试全部有额度账号');
  await click('确认执行');
  await click('账号总览');
  finishCheck();
  await wait();
  check(
    checks.length === 4 && !checks.some((q) => q.account === emptyId),
    'leaving never submits more checks',
  );
  holdCheck = false;
  await click('智力巡检');
  await click('立即测试全部有额度账号');
  await click('确认执行');
  check(checks.length === 6 && checks[5].account === nextId && has('已提交 2 / 2'), 'serial eligible batch');
  pool.quality.records.push({ ...record, id: await accountKey('removed'), checking: true });
  await click('刷新');
  await click('未匹配历史 (1)');
  check(
    has('不计入库内账号和检测统计') && has('API 内账号 (1)') && has('非 API 内 (2)'),
    'unmatched history outside current directory',
  );
  await click('保存配置');
  const configured = document.querySelector('select[aria-label="测试题目"]');
  check(configured.value === 'builtin', 'existing settings retained');
  configured.value = 'simple1';
  configured.dispatchEvent(new Event('change', { bubbles: true }));
  await wait();
  const boxes = document.querySelectorAll('.inspection-settings input[type="checkbox"]');
  boxes[boxes.length - 1].click();
  await wait();
  await click('保存设置');
  check(
    configurations.length === 1 &&
      configurations[0].policy.benchmark === 'simple1' &&
      configurations[0].edit.bankMode === 'builtin' &&
      !configurations[0].enabled,
    'confirmed topic without enabling schedule',
  );
  await click('管理与诊断');
  check(has('工作台在线') && has('助手在线'), 'both sources');
  await click('账号关联');
  check(has('已导入') && has('z***'), 'cross-page transfer by account key');
  await click('打开任务 · z***');
  check(has('任务进度'), 'open linked task');
  await click('返回管理');
  poolOffline = true;
  await click('重新核对');
  check(has('助手不可用') && has('工作台在线') && has('z***'), 'independent services');
  poolOffline = false;
  await click('关闭抽屉');
  await click('登录任务');
  await click('多账号与订单');
  const pasteOrder = async (text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    document
      .querySelector('textarea[aria-label="账号与订单"]')
      .dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    await wait();
  };
  await pasteOrder('bad-row\nother@example.invalid');
  await click('纠正本行');
  await pasteOrder('sample@example.invalid');
  check(has('2 条') && !orders.length, 'email-only preview without writes');
  await pasteOrder(
    '订单编号：ABC-1\n店铺名称：模拟商店\n联系邮箱：other@example.invalid\n下单时间：2026-01-01 09:25\n卡密信息：CANARY_EXTRA\n店铺：CANARY_PRIVATE\n订单编号：ERR-2\n店铺名称：模拟商店',
  );
  check(has('待关联') && !has('CANARY_EXTRA') && !orders.length, 'contact is not account and card discarded');
  for (const box of document.querySelectorAll('select[aria-label="关联账号"]')) {
    box.value = 'sample';
    box.dispatchEvent(new Event('change', { bubbles: true }));
    await wait();
  }
  await click('确认追加备注');
  check(
    orders.length === 2 &&
      orders[0].order.id === 'ABC-1' &&
      orders[0].account === record.id &&
      !JSON.stringify(orders).includes('CANARY') &&
      has('已追加') &&
      has('备注已变更'),
    'confirmed order and conflict',
  );
  await click('关闭抽屉');
  await click('多账号与订单');
  check(
    has('尚未核实备注') && !JSON.stringify(localStorage).includes('ERR-2'),
    'restart reconciliation uses only opaque ids',
  );
  await pasteOrder('订单编号：NEW-3\n账号邮箱：new@example.invalid');
  await click('核对完整内容');
  await click('确认本行，官方添加成功后追加备注');
  await click('结束模拟授权');
  check(orders.length === 2 && has('待关联'), 'OAuth cancellation does not append');
  await click('核对完整内容');
  await click('确认本行，官方添加成功后追加备注');
  await click('模拟授权成功');
  await click('结束模拟授权');
  await wait();
  check(
    orders.length === 3 && orders[2].account === (await accountKey('new')) && orders[2].order.id === 'NEW-3',
    'only append the confirmed new account',
  );
  await click('关闭抽屉');
  pool.quality.inspection.plan = {
    dailyTime: '09:00',
    cron: '0 2 * * *',
    scheduleType: 'daily',
    scheduleGroupId: 'all',
    timezone: 'UTC',
    groups: [],
    questions: [],
  };
  await click('智力巡检');
  await click('保存配置');
  await click('编辑计划和自定义题');
  check(find('保存设置').disabled && has('UTC'), 'schedule requires preview');
  check(consent().disabled && has('请先点击「预览下次执行」'), 'explain disabled confirmation');
  await click('预览下次执行');
  check(has('预计范围 1 个账号') && !consent().disabled, 'schedule preview');
  await click('新增自定义题');
  check(
    !has('预计范围 1 个账号') && document.querySelector('[aria-label="参考答案"]'),
    'editing invalidates scope confirmation',
  );
  await click('关闭抽屉');
  await click('管理与诊断');
  await click('运行日志');
  check(has('智力巡检') && has('复制脱敏摘要') && has('完成判分'), 'usage and logs');
  await click('接码汇总');
  check(has('费用未知') && has('已取得 2') && !has('CANARY_EXTRA'), 'sms totals without credentials');
  await click('连接与安全');
  check(has('本地 2FA') && has('助手扩展'), 'diagnostics');
  await click('关闭抽屉');
  await click('管理与诊断');
  await click('账号关联');
  await click('导出已选账号');
  check(
    maskedExports.length === 1 &&
      JSON.parse(maskedExports[0]).length === 1 &&
      !maskedExports[0].includes('@'),
    'masked account export',
  );
  await click('关闭抽屉');
  await click('管理与诊断');
  await click('连接与安全');
  await click('切换到统一后台');
  check(!transitions.length && has('加密备份'), 'no pre-consent switch');
  await click('暂不切换');
  await click('备份后台数据');
  await click('确认执行');
  check(
    transitions.length === 1 && transitions[0].action === 'backup' && transitions[0].confirmed,
    'confirmed backup only',
  );
  await click('关闭抽屉');
  async function versionPanel(props) {
    backendMock = { desktop: '104', number: '24', state: 'merged', ...props };
    await click('管理与诊断');
    await click('连接与安全');
    await wait();
  }
  await versionPanel({ backend: '104', last: '104' });
  check(has('版本一致') && has('第 24 版') && find('版本已同步').disabled, 'matching builds cannot restart');
  await click('关闭抽屉');
  await versionPanel({ last: '103', scheduled: true });
  check(
    has('等待空闲') && has('上次同步') && !has('版本一致'),
    'older build is not falsely reported as live',
  );
  await click('关闭抽屉');
  await versionPanel({ backend: '103', last: '103', paused: true });
  check(has('自动同步已暂停') && !find('同步当前后台版本').disabled, 'manual retry after rollback');
  await click('关闭抽屉');
  await versionPanel({ backend: '105', last: '105' });
  check(has('后台版本较新') && find('同步当前后台版本').disabled, 'no downgrade');
  await click('关闭抽屉');
  check(transitions.length === 1, 'version checks are read only');
  document.body.dataset.test = 'passed';
}
exercise().catch((e) => {
  document.body.dataset.test = 'failed';
  document.body.dataset.step = e.message;
});

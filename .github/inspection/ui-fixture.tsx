import { inspectedAccounts, useInspectionOverview, InspectionBadge } from '../../src/components/codex/inspection/Overview';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AddMenu, InspectionActions } from '../../src/components/codex/inspection/Entries';
import { InspectionPanel } from '../../src/components/codex/inspection/InspectionPanel';
import { CODEX_PELICAN_DEFAULT_PROMPT } from '../../src/types/codexPelican';
import { accountKey } from '../../src/components/codex/inspection/service';

const accounts = [{ id: 'sample', email: 'sample@example.invalid', name: '模拟成员一' },
  { id: 'second', email: 'other@example.invalid', name: '模拟成员二' },
  { id: 'other', email: 'other2@example.invalid', name: '其他分组' }];
const selected = new Set(['sample']);
const job = { id: 'mock', label: 's***', status: 'phone_otp', started: 614000, updated: 789000 };
const round = { result: 'failed', reason: 'wrong_answer', at: 2000, model: 'test', effort: 'high',
  plannedCount: 3, completedCount: 3, passedCount: 2 };
const monitor = { enabled: false, running: false, lastCheckAt: 1000 };
const pool = { connected: true, quality: { ...monitor,
  settings: { model: 'test', bankMode: 'builtin', effort: 'high', intervalMinutes: 60, concurrency: 2, scheduleType: 'interval' },
  records: [{ id: 'sample', phase: 'active', failStreak: 1, history: [round], lastCheckedAt: 2000 }] },
  auth: { ...monitor, records: [{ id: 'sample', stage: 'import_error', reason: 'upstream_unauthorized', jobId: 'mock' }] } };
let poolOffline = false, jobsOffline = false, offline = false, malformed = false, reads = 0, writes = 0, opened = '', native = 0, added = 0;
let smsReads = 0, smsOffline = false, readOnly = false;
const smsWrites = [];
const sms = { providers: ['示例平台'], limits: { cents: 45, attempts: null } };
window.__TAURI_INTERNALS__ = { invoke: async (cmd, args) => {
  if (cmd === 'inspection_update_status' && args.check === false) return 'current';
  if (cmd === 'plugin:opener|open_url') { opened = args.url; return; }
  if (cmd === 'codex_pelican_history') return { items: [true, false].map(hasHtml => ({
    prompt: CODEX_PELICAN_DEFAULT_PROMPT, items: [{ accountId: 'sample', status: 'completed', hasHtml }]
  })) };
  if (cmd === 'codex_pelican_artifact') return { html: '<svg onload="alert(1)"><script>CANARY_SECRET</script><image href="https://example.invalid"/><circle r="4" fill="url(https://example.invalid)"/></svg>' };
  if (cmd !== 'codex_inspection') throw Error('unexpected command');
  if (['save','configure','check','retryImport'].includes(args.query.kind)) writes++;
  if (offline || (args.query.kind === 'pool' ? poolOffline : jobsOffline)) throw 'offline';
  reads++;
  if (malformed) return { ...pool, quality: { ...pool.quality, records: null } };
  if (args.query.kind === 'jobs') return { page: args.query.page, pages: 2, readOnly,
    jobs: args.query.page === 2 ? [{ ...job, id: 'other', label: 'z***', status: 'completed' }] : [job] };
  if (args.query.kind === 'detail') return { ...job, sms: '等待短信超时', delivery: '送达情况未知',
    provider: '模拟任务平台', automation: false, failedCancellations: 1, readOnly };
  if (args.query.kind === 'smsSettings') {
    smsReads++;
    if (smsOffline) throw 'incompatible';
    return structuredClone(sms);
  }
  if (args.query.kind === 'stopSms' || args.query.kind === 'restrictSms') {
    if (!args.query.confirmed) throw 'invalid';
    if (args.query.kind === 'restrictSms' && args.query.original.cents !== sms.limits.cents) throw 'changed';
    smsWrites.push(args.query);
    if (args.query.kind === 'stopSms') return { stopped: true };
    sms.limits = args.query.limits;
    return sms;
  }
  return pool;
} };
function Fixture() {
  const [view, change] = useState(null);
  const overview = useInspectionOverview(accounts, true);
  const visible = inspectedAccounts({ accounts, groups: [], searchQuery: '模拟', tagFilter: [], filterTypes: [],
    groupFilter: [], resolveDisplayName: a => a.name, compareAccounts: () => 0 }, overview.matching);
  const open = view === 'quality' || view === 'auth';
  return <>
    <input value="保留筛选" readOnly />
    <AddMenu title="添加账号" add={() => added++} jobs={() => change('jobs')} />
    <InspectionActions title="账号测智" measure={() => native++} open={open} toggle={() => change(open ? null : 'quality')} />
    <InspectionPanel overview={overview} authorize={() => {}} accounts={accounts} selected={selected} view={view} change={change}><div>原始列表{visible.map(a => <div key={a.id}>{a.name}<InspectionBadge id={a.id} /></div>)}</div></InspectionPanel>
  </>;
}
const wait = () => new Promise(resolve => setTimeout(resolve, 32));
const check = (ok, why) => { if (!ok) throw new Error(why); };
const buttons = () => [...document.querySelectorAll('button')].filter(b => b.getClientRects().length);
const find = text => buttons().find(b => (b.ariaLabel || b.innerText).trim() === text);
const click = async text => { check(find(text), 'missing ' + text); find(text).click(); await wait(); };
const has = text => document.body.innerText.includes(text);
async function exercise() {
  pool.auth.records[0].id = pool.quality.records[0].id = await accountKey('sample');
  pool.auth.records[0].stage = 'healthy';
  createRoot(document.getElementById('root')).render(<Fixture />);
  await wait();
  check(buttons().filter(b => b.innerText === '自动巡检').length === 1, 'closed state');
  check(find('账号测智').nextElementSibling === find('自动巡检'), 'button order');
  for (let i=0; i<20 && !find('查看账号历史'); i++) await wait();
  check(has('初次异常') && reads === 1, 'single overview read across accounts');
  check(has('巡检未知') && has('模拟成员二'), 'unmatched overview member');
  await click('需处理');
  check(has('模拟成员一') && !has('模拟成员二'), 'overview intersection');
  await click('检测中');
  check(!has('模拟成员一') && !has('模拟成员二'), 'no checks in progress');
  await click('全部');
  check(has('模拟成员一') && has('模拟成员二') && !has('其他分组'), 'show all members');
  await click('查看账号历史');
  check(has('原始列表') && has('2/3') && document.querySelector('dialog[open]'), 'direct history keeps overview');
  document.querySelector('dialog[open]').dispatchEvent(new Event('cancel', { cancelable: true }));
  await wait();
  check(!document.querySelector('dialog[open]') && has('原始列表'), 'cancel returns to overview');
  pool.auth.records[0].stage = 'import_error';
  await click('账号测智');
  await click('自动巡检');
  check(!has('原始列表') && has('返回账号总览'), 'replace rather than stack');

  check(has('初次异常') && has('答错'), 'incorrect answer');
  check(find('自动巡检') && !find('查看账号历史'), 'no stacked accounts');
  const trigger = find('账号历史');
  check(trigger, 'focusable account history');
  trigger.focus();
  await click('账号历史');
  check(document.querySelector('dialog[open]') && has('2/3'), 'history drawer');
  const drawer = document.querySelector('dialog[open]');
  check(drawer.getBoundingClientRect().right >= innerWidth - 1 && drawer.clientWidth <= 540, 'right drawer');
  await click('掉线记录');
  check(has('导入未确认'), 'same account authorization');
  await click('查看任务');
  await click('‹ 返回掉线恢复');
  check(find('掉线记录').ariaPressed === 'true', 'remember drawer tab');
  await click('智力记录');
  check(!document.querySelector('img'), 'native history loads only on demand');
  document.querySelector('dialog summary').click();
  for (let i=0; i<20 && !document.querySelector('img'); i++) await wait();
  const img = document.querySelector('img');
  check(img && !/script|onload|example.invalid|CANARY|url\(/.test(decodeURIComponent(img.src)) && has('缺图'), 'static image');
  await click('关闭抽屉');
  check(document.activeElement?.ariaLabel === '账号历史', 'restore focus');
  await click('设置');
  document.querySelector('.inspection-settings input[type=checkbox]').click();
  await wait();
  check(find('保存设置').disabled && has('消耗模型额度'), 'cost consent');
  await click('关闭抽屉');
  await click('掉线恢复');
  await click('账号历史');
  check(has('导入未确认') && !has('接码管理'), 'auth');
  await click('查看任务');
  check(find('任务进度') && !has('模拟任务平台'), 'separate task progress');
  await click('接码记录');
  check(has('接码管理') && has('送达情况未知') && has('最后活动') && has('发起时间'), 'detail');
  await click('‹ 返回掉线恢复');
  check(document.querySelector('dialog[open]') && has('导入未确认'), 'return to source account');
  await click('关闭抽屉');
  await click('收起面板');
  await click('添加账号 / 登录任务');
  await click('添加账号');
  await click('添加账号 / 登录任务');
  await click('登录任务');
  check(!has('接码管理') && !has('模拟任务平台') && !smsReads && !smsWrites.length, 'list privacy');
  check(has('分类和搜索仅限本页') && find('上一页').disabled, 'first page');
  await click('下一页');
  check(has('z***') && !has('s***') && find('下一页').disabled, 'second page');
  const searchPage = async value => {
    const input = document.querySelector('input[type=search]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await wait();
  };
  await searchPage('s***');
  check(!find('任务详情') && has('暂无匹配'), 'search only current page');
  await searchPage('Z');
  await click('任务详情');
  await click('‹ 返回登录任务');
  check(has('z***') && document.querySelector('input[type=search]').value === 'Z' && find('下一页').disabled,
    'remember page and search');
  await searchPage('');
  await click('上一页');
  await click('已结束');
  check(!find('任务详情') && has('暂无匹配'), 'jobs filter');
  await click('需处理');
  await click('任务详情');
  await click('‹ 返回登录任务');
  check(document.activeElement === find('任务详情'), 'task focus');
  check(find('需处理').ariaPressed === 'true' && find('任务详情'), 'restore job filter');
  smsOffline = true;
  await click('接码平台');
  check(has('无法读取接码设置') && !find('任务详情'), 'secondary settings only');
  await click('使用记录');
  check(has('单个任务') && !has('模拟任务平台'), 'no invented usage history');
  await click('平台设置');
  smsOffline = false;
  await click('重新读取');
  check(has('示例平台') && find('保存限额').disabled && !smsWrites.length, 'no write on open');
  const edit = async value => {
    const input = document.querySelector('.inspection-sms input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await wait();
  };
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
  check(!has('接码平台配置') && !find('保存限额') && find('接码平台').ariaExpanded === 'false', 'collapse settings');
  await click('接码平台');
  check(has('单号 ¥0.35') && find('返回登录任务').ariaExpanded === 'true', 'reopen settings');
  await click('返回登录任务');
  await click('任务详情');
  await click('接码记录');
  check(has('等待短信超时') && has('模拟任务平台') && has('未运行') && has('订单取消失败')
    && !has('接码平台配置'), 'task detail');
  readOnly = true;
  await click('‹ 返回登录任务');
  check(!find('接码平台') && has('本机后台只读'), 'read-only list');
  await click('任务详情');
  check(!find('接码平台') && smsReads === 4 && smsWrites.length === 2, 'read-only detail');
  readOnly = false;
  await click('收起面板');
  poolOffline = true;
  await click('自动巡检');
  check(has('无法连接'), 'pool unavailable');
  await click('添加账号 / 登录任务');
  await click('登录任务');
  check(find('任务详情'), 'job service independent');
  await click('收起面板');
  poolOffline = false;
  jobsOffline = true;
  await click('添加账号 / 登录任务');
  await click('登录任务');
  check(has('无法连接'), 'jobs unavailable');
  await click('自动巡检');
  check(has('上次检查'), 'pool independent');
  await click('收起面板');
  jobsOffline = false;
  offline = true;
  await click('自动巡检');
  await click('备用工作台');
  await click('账号测智');
  check(opened === 'http://127.0.0.1:4399/#login' && native === 2 && added === 1, 'fallback or native actions');
  offline = false;
  await click('重新连接');
  check(has('上次检查') && !writes && document.querySelector('input').value === '保留筛选', 'reconnect');
  for (const theme of ['dark', 'light']) {
    document.body.dataset.theme = theme;
    document.getElementById('root').style.width = '350px';
    await wait();
    const panel = document.querySelector('section');
    check(panel.scrollWidth <= panel.clientWidth + 1 && find('自动巡检') && find('添加账号 / 登录任务'), 'overflow');
  }
  await click('收起面板');
  const record=pool.quality.records[0];
  pool.quality.inspection={version:'v2',targets:2,initialized:true,provider:'mock.invalid / sample',
    policy:{mode:'both',vision:true,threshold:6,isolate:false,restore:false,confirmMinutes:2,
      recoveryMinutes:10,maxRetests:2,degradeThreshold:2,recoverThreshold:2,questionTimeoutSeconds:45}};
  record.canCheck=true;
  round.runId='round1';round.basis='demo';
  round.visual={reason:'scored',score:7,parts:[3,1,1,2],findings:['wheel_missing'],source:'mock.invalid / sample'};
  pool.auth.records[0].ticket='test';

  await click('自动巡检');
  check(has('60 分钟') && has('客观题 + 绘图') && find('立即巡检'), 'plan at a glance');
  await click('设置');
  check(has('2 个账号') && has('8 次检测') && has('2 次视觉评分') && find('保存设置').disabled,'estimate');
  await click('关闭抽屉');
  record.lastCheckedAt = 3000;
  await click('收起面板');
  await click('自动巡检');
  await click('账号历史');
  check(has('本次没有对应证据') && !has('本轮 · round1'), 'missing current round');
  record.lastCheckedAt = 2000;
  await click('关闭抽屉');
  await click('收起面板');
  await click('自动巡检');
  await click('立即巡检');
  check(!writes && has('7/10') && has('缺少车轮') && has('mock.invalid'),'visual results');
  await click('复测');
  check(!writes,'canceled check');
  await click('取消');
  await click('复测');
  await click('确认执行');
  check(writes===1,'single check');
  await click('关闭抽屉');
  await click('掉线恢复');
  await click('账号历史');
  await click('仅重试导入');
  await click('确认执行');
  check(writes===2,'retry only import');
  await click('关闭抽屉');
  await click('收起面板');
  malformed = true;
  await click('自动巡检');
  for (let i = 0; i < 20 && !has('增强面板暂时不可用'); i++) await wait();
  check(has('增强面板暂时不可用'), 'optional panel failed in isolation');
  await click('账号测智');
  await click('添加账号 / 登录任务');
  await click('添加账号');
  check(native === 3 && added === 2 && writes === 2, 'native controls after panel error');
  malformed = false;
  await click('收起面板');
  await click('自动巡检');
  check(has('上次检查'), 'panel recovers after closing');
  const show = HTMLElement.prototype.showPopover;
  try {
    HTMLElement.prototype.showPopover = undefined;
    await click('收起面板');
    await click('添加账号');
    check(added === 3 && !document.getElementById('codex-add-options'), 'legacy add without popover');
  } finally {
    HTMLElement.prototype.showPopover = show;
  }
  document.body.dataset.test = 'passed';
}
exercise().catch(e => { document.body.dataset.test = 'failed'; document.body.dataset.step = e.message; });

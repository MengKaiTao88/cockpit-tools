// Executed inside the installed WebView. No replacement of invoke, stores or application code.
export async function exercise(reopen) {
  let step = 'navigation';
  const one = selector => document.querySelector(selector);
  const visible = el => el && el.getClientRects().length && getComputedStyle(el).visibility === 'visible';
  const panel = () => one('#codex-inspection');
  const has = text => panel()?.innerText.includes(text);
  const button = pattern => [...panel().querySelectorAll('button')].find(el => pattern.test(el.innerText.trim()));
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(name, find) {
    step = name;
    for (let i = 0; i < 150; i++) {
      const value = find();
      if (value) return value;
      await delay(100);
    }
    throw Error();
  }
  function check(name, value) {
    step = name;
    if (!value) throw Error();
  }
  async function click(name, find) {
    const el = await until(name, () => {
      const target = find();
      return visible(target) && !target.disabled && target;
    });
    el.scrollIntoView({ block: 'center' });
    el.click();
    await delay(100);
  }
  const open = () => click('inspection entry', () => one('.inspection-trigger'));
  const close = () => click('close panel', () => one('#codex-inspection [aria-label="收起面板"]'));
  async function drawings(scores) {
    await click('drawings', () => button(/^(绘图|Drawings)$/));
    await until('decoded PNGs and scores', () => {
      const figures = [...panel().querySelectorAll('.inspection-drawings figure')];
      return figures.length === scores.length && scores.every((score, i) => {
        const img = figures[i].querySelector('img');
        return img?.naturalWidth > 0 && img.src.startsWith('data:image/png;base64,') &&
          figures[i].querySelector('strong')?.innerText === score;
      });
    });
    check('visual evidence', has('缺少车轮') && has('主体 1/3'));
    if (scores.length === 2) {
      const [a, b] = panel().querySelectorAll('.inspection-drawings figure img');
      check('distinct images', a.src !== b.src && has('车架异常'));
    }
  }
  async function run(retest) {
    const label = retest ? /^(复测|Retest)$/ : /^(立即检测|Check now)$/;
    await click('check prompt', () => button(label));
    check('recipient', has('mock.invalid'));
    await click('confirm check', () => button(/^(确认执行|Confirm)$/));
    await until('projected score', () => has(retest ? '视觉 8/10' : '视觉 3/10'));
  }
  try {
    await until('main window', () => one('.nav-item'));
    if (!visible(one('.inspection-trigger'))) {
      await click('Codex sidebar', () => one('.nav-item[title="Codex" i]'));
    }
    await open();
    await until('native pool snapshot', () => one('#codex-inspection .inspection-summary'));
    check('preview identity', has('未签名测试版') && document.querySelectorAll('.inspection-trigger').length === 1);
    if (!reopen) {
      await click('settings', () => one('#codex-inspection header button[aria-expanded]'));
      const form = one('.inspection-settings');
      const mode = form.querySelector('option[value=both]').parentElement;
      mode.value = 'both';
      mode.dispatchEvent(new Event('change', { bubbles: true }));
      await click('synthetic recipient', () => [...form.querySelectorAll('label')]
        .find(el => el.innerText.includes('mock.invalid'))?.querySelector('input'));
      check('consent required', form.querySelector('button').disabled);
      await click('consent', () => [...form.querySelectorAll('label')]
        .find(el => /我确认|I confirm/.test(el.innerText))?.querySelector('input'));
      await click('save policy', () => form.querySelector('button'));
      await until('saved policy', () => !one('.inspection-settings') && panel()?.querySelector('article'));
      await run(false);
      check('retest pending', has('待复测') && has('连续异常 1'));
      await drawings(['3/10']);
      await close();
      await open();
      await until('reloaded anomaly', () => has('待复测'));
      await run(true);
    }
    await until('retest cleared', () => has('视觉 8/10') && !has('待复测') && !has('连续异常'));
    await drawings(['8/10', '3/10']);
    await click('history', () => button(/^(记录|History)$/));
    await until('linked rounds', () => has(' ← ') && has('通过 2') && has('通过 3'));
    await click('authorization tab', () => button(/^(掉线巡检|Authorization)$/));
    await until('authorization view', () => has('暂无匹配的巡检记录'));
    await close();
    await click('plus entry', () => one('button[popovertarget="codex-add-options"]'));
    await click('login tasks', () => [...document.querySelectorAll('#codex-add-options button')]
      .find(el => /登录任务|Login tasks/.test(el.innerText)));
    await until('masked list', () => has('d***') && !has('接码管理'));
    await click('job details', () => button(/^任务详情$/));
    await until('SMS report', () => has('发送请求已受理') && has('等待短信超时') && has('送达情况未知'));
    check('redaction', !/CANARY|@example\.invalid/.test(panel().outerHTML));
    await close();
    return 'passed';
  } catch {
    return step;
  }
}

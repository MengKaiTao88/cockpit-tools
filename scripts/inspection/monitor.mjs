// Opt-in extension of the existing monitor. The host owns queueing, clocks,
// membership writes, backups, and the only scheduled scan.
import { randomUUID, createHash } from 'node:crypto';
import { assess, drawing, totalTokens } from './visual.mjs';

import { recovery } from './recovery.mjs';
import { imageStore } from './images.mjs';

const canonical = (_, v) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, v[k]]),
      )
    : v;
const hash = (value) => createHash('sha256').update(JSON.stringify(value, canonical)).digest('hex');
const modes = ['objective', 'drawing', 'both'];
const limits = {
  threshold: [1, 10],
  maxRetests: [1, 10],
  confirmMinutes: [1, 1440],
  degradeThreshold: [2, 20],
  recoverThreshold: [2, 20],
  recoveryMinutes: [1, 1440],
  questionTimeoutSeconds: [10, 1800],
};
function validPolicy(p) {
  return (
    p &&
    modes.includes(p.mode) &&
    ['vision', 'isolate', 'restore'].every((k) => typeof p[k] === 'boolean') &&
    Object.entries(limits).every(([k, [min, max]]) => Number.isInteger(p[k]) && p[k] >= min && p[k] <= max) &&
    !(p.vision && p.mode === 'objective') &&
    !(p.isolate && (p.mode === 'drawing' || (p.mode === 'both' && !p.vision)))
  );
}
function initial(settings) {
  return {
    mode: 'objective',
    vision: false,
    isolate: false,
    restore: false,
    threshold: 6,
    maxRetests: 2,
    confirmMinutes: settings.confirmMinutes,
    degradeThreshold: Math.max(2, settings.degradeThreshold),
    recoverThreshold: Math.max(2, settings.recoverThreshold),
    recoveryMinutes: settings.recoveryMinutes,
    questionTimeoutSeconds: settings.questionTimeoutSeconds,
  };
}

function plan(settings, mode, row, makeChallenge) {
  const questions = [];
  if (mode === 'drawing') return questions;
  if (settings.bankMode !== 'custom') {
    for (let i = 0; i < 3; i++)
      questions.push({
        ...makeChallenge(row.accountId + ':' + row.generation, row.sequence++),
        builtin: true,
      });
  }
  if (settings.bankMode !== 'builtin') {
    for (const q of settings.questions.filter((q) => q.enabled)) questions.push({ ...q, builtin: false });
  }
  return questions;
}

async function measure(host, row, policy, runId, signal) {
  const { monitor, provider, makeChallenge, gradeChallenge, gradeCustom } = host;
  const settings = monitor.state.settings;
  const questions = policy.benchmark
    ? host.bank.plan(policy.benchmark)
    : plan(settings, policy.mode, row, makeChallenge);
  // Include every objective and drawing request. A partial sum is not a round total.
  const counts = [];
  let probeMs = 0;
  const probe = async (q) => {
    const start = monitor.now();
    const deadline = AbortSignal.timeout(settings.questionTimeoutSeconds * 1000);
    try {
      const result = await monitor.adapter.probe(
        row.accountId,
        settings,
        q,
        AbortSignal.any([signal, deadline]),
      );
      counts.push(totalTokens(result.usage));
      if (deadline.aborted) return { kind: 'error', reason: 'timeout' };
      return result;
    } catch {
      counts.push(undefined);
      return { kind: 'error', reason: deadline.aborted ? 'timeout' : 'network_error' };
    } finally {
      probeMs += Math.max(0, monitor.now() - start);
    }
  };
  const answers = [];
  for (const question of questions) {
    if (signal.aborted) break;
    const response = await probe(question);
    const grade = await (
      policy.benchmark ? host.bank.grade : question.builtin ? gradeChallenge : gradeCustom
    )(question, response);
    answers.push({
      ...(policy.benchmark ? { benchmark: question.id } : {}),
      questionRef: hash([question.id ?? null, question.prompt ?? null]),
      result: grade.result,
      reason: grade.reason,
      completed: grade.result !== 'ungraded',
      family: question.builtin ? question.family : 'custom',
    });
    if (['auth_required', 'quota', 'rate_limit', 'timeout'].includes(grade.reason)) break;
  }
  let visual;
  const error = answers.find((a) => a.result === 'ungraded');
  if (!error && !signal.aborted && policy.mode !== 'objective') {
    const response = await probe(drawing);
    visual =
      response.kind === 'complete'
        ? await assess(response.answer, { runId, score: policy.vision ? provider?.score : null, signal })
        : { reason: response.reason || 'incomplete' };
    visual.at = monitor.now();
    visual.source = policy.vision ? provider?.label : null;
    visual.rubric = 'pelican-static-v1';
  }
  const completedCount = answers.filter((a) => a.completed).length;
  const passedCount = answers.filter((a) => a.result === 'passed').length;
  const invalid = signal.aborted
    ? 'cancelled'
    : error?.reason || (completedCount !== questions.length ? 'incomplete' : null);
  const failed = settings.roundMode === 'any' ? passedCount === 0 : passedCount !== completedCount;
  const reason = invalid || (!completedCount ? 'no_objective' : failed ? 'wrong_answer' : 'correct');
  const total = counts.reduce((sum, n) => sum + n, 0);
  return {
    ...(counts.length && Number.isSafeInteger(total) ? { tokens: total } : {}),
    probeMs,
    questions: answers,
    plannedCount: questions.length,
    completedCount,
    passedCount,
    result: invalid || !completedCount ? 'ungraded' : failed ? 'failed' : 'passed',
    reason,
    visual,
  };
}

export function attach(host) {
  const { monitor, auth, nextScheduledAt } = host;
  if (monitor.inspectionAttached) throw Error('already_attached');
  monitor.inspectionAttached = true;
  const original = monitor.runAccount.bind(monitor);
  const images = imageStore(host.stateRoot);
  const imports = recovery(host);
  const executing = new Set();
  for (const row of Object.values(monitor.state.records)) {
    if (row.inspection?.pending) {
      row.inspection.status = 'review';
      // Do not infer a successful write from a missing member after a crash.
      // The host continues to block auto-import for review rows.
      if (['isolate', 'restore'].includes(row.inspection.pending)) row.phase = 'review';
    }
  }
  let writing = false;
  const settings = () => monitor.state.settings;
  const config = () => monitor.state.inspection;
  const version = () =>
    hash([
      monitor.state.revision,
      settings(),
      config(),
      host.provider?.identity,
      host.bank?.version,
      host.groups?.().revision,
      monitor.state.enabled,
      targets(),
    ]);
  const blocked = (id) => {
    const record = auth.state.records[id];
    return (
      (record && !['recovered', 'healthy'].includes(record.phase)) ||
      monitor.pool.allowsAutomaticMembership?.(id) === false
    );
  };
  function targets(group = settings().scheduleGroupId) {
    const ids = new Set(
      monitor.pool.members.filter((m) => m.mode === 'codex' && !m.paused).map((m) => m.sourceAccountId),
    );
    for (const row of Object.values(monitor.state.records)) if (row.owned) ids.add(row.accountId);
    return [...ids]
      .filter(
        (id) =>
          typeof id === 'string' &&
          /^[A-Za-z0-9_-]{1,180}$/.test(id) &&
          !blocked(id) &&
          monitor.inScheduleScope(id, group),
      )
      .sort();
  }
  function groups() {
    return (host.groups?.().groups ?? []).map(({ id }, i) => ({ id, label: '助手分组 ' + (i + 1) }));
  }
  function currentPlan() {
    const { scheduleType, dailyTime, cron, scheduleGroupId, timezone, questions } = settings();
    return {
      scheduleType,
      dailyTime,
      cron,
      scheduleGroupId,
      timezone,
      groups: groups(),
      questions: (questions ?? []).map(({ id, enabled }, index) => ({ id, enabled, index: index + 1 })),
    };
  }
  function planPatch(plan) {
    const { scheduleType, dailyTime, cron, scheduleGroupId, questions } = plan;
    if (
      !['interval', 'daily', 'cron'].includes(scheduleType) ||
      !['all', 'ungrouped', ...groups().map((x) => x.id)].includes(scheduleGroupId) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(dailyTime) ||
      typeof cron !== 'string' ||
      cron.length > 160 ||
      cron.trim().split(/\s+/).length !== 5 ||
      !Array.isArray(settings().questions) ||
      !Array.isArray(questions) ||
      questions.length > 20
    )
      throw Error('invalid');
    const ids = new Set();
    return {
      scheduleType,
      dailyTime,
      cron,
      scheduleGroupId,
      questions: questions.map((q) => {
        if (!/^[a-zA-Z0-9_-]{1,80}$/.test(q.id) || ids.has(q.id) || typeof q.enabled !== 'boolean')
          throw Error('invalid');
        ids.add(q.id);
        const previous = settings().questions.find((old) => old.id === q.id);
        if (q.prompt == null && previous) return { ...previous, enabled: q.enabled };
        const { id, enabled, matcher, answer } = q;
        const title = q.title?.trim(),
          prompt = q.prompt?.trim();
        if (
          !title ||
          title.length > 100 ||
          !prompt ||
          prompt.length > 8000 ||
          typeof answer !== 'string' ||
          !answer ||
          answer.length > 8000 ||
          !['exact', 'contains'].includes(matcher)
        )
          throw Error('invalid');
        return { id, title, prompt, answer, matcher, caseSensitive: q.caseSensitive !== false, enabled };
      }),
    };
  }
  function unsafeLegacyAction() {
    return (
      !config() &&
      settings().bankMode === 'custom' &&
      settings().actionEnabled &&
      (settings().questions ?? []).filter((q) => q.enabled).length <= 1
    );
  }
  function status() {
    return {
      schema: 2,
      backendRun: host.backendRun,
      version: version(),
      initialized: !!config(),
      policy: config()?.policy || initial(settings()),
      judge: host.judge?.info,
      benchmarks: host.bank?.ids ?? [],
      plan: currentPlan(),
      provider: host.provider?.label || null,
      needsReview: unsafeLegacyAction() || (!!config() && !compatible()),
      targets: targets().length,
      scopeChanged: !!config() && targets().some((id) => !config().scope?.includes(id)),
    };
  }
  function supported(policy, bankMode, questions = settings().questions) {
    if (
      bankMode === 'custom' &&
      (policy.isolate || policy.restore) &&
      (!Array.isArray(questions) || questions.filter((q) => q.enabled).length <= 1)
    )
      return false;
    if (policy.benchmark === undefined) return true;
    return (
      bankMode === 'builtin' &&
      policy.mode !== 'drawing' &&
      host.bank?.ids.includes(policy.benchmark) &&
      (policy.benchmark === 'cockpitMixed' || (!policy.isolate && !policy.restore))
    );
  }
  function compatible() {
    return (
      Array.isArray(config()?.scope) &&
      validPolicy(config()?.policy) &&
      supported(config().policy, settings().bankMode) &&
      (!config().policy.benchmark || config().bankVersion === host.bank?.version) &&
      config().revision === monitor.state.revision &&
      config().settingsHash === hash(settings()) &&
      (!config().policy.vision || (!!host.provider && config().recipient === hash(host.provider.identity)))
    );
  }
  function monitored(row) {
    return row && ['active', 'isolated', 'confirming'].includes(row.phase) && !blocked(row.accountId);
  }
  async function configure({ policy, enabled, settings: edit, plan }) {
    if (
      !validPolicy(policy) ||
      typeof enabled !== 'boolean' ||
      !edit ||
      (policy.vision && !host.provider) ||
      monitor.pending ||
      monitor.manualQueue.size ||
      executing.size ||
      monitor.storageError
    )
      throw Error('unavailable');
    if (
      Object.keys(edit).some(
        (k) => !['model', 'effort', 'bankMode', 'intervalMinutes', 'concurrency'].includes(k),
      ) ||
      Object.keys(policy).some((k) => k !== 'benchmark' && !Object.hasOwn(initial(settings()), k))
    )
      throw Error('invalid');
    const advanced = plan ? planPatch(plan) : {};
    if (!supported(policy, edit.bankMode, advanced.questions)) throw Error('unavailable');
    const scope = targets(advanced.scheduleGroupId);
    if (plan && plan.targets !== scope.length) throw Error('changed');
    const patch = {
      ...advanced,
      ...edit,
      scheduledMode: 'limited',
      errorPolicy: 'record',
      actionEnabled: policy.isolate || policy.restore,
    };
    for (const key of [
      'degradeThreshold',
      'recoverThreshold',
      'confirmMinutes',
      'recoveryMinutes',
      'questionTimeoutSeconds',
    ])
      patch[key] = policy[key];
    patch.recoveryMaxMinutes = Math.max(settings().recoveryMaxMinutes || 0, policy.recoveryMinutes);
    const previous = config();
    // Keep the original host policy available for comparison and rollback.
    const legacy = previous?.legacy || {
      actionEnabled: settings().actionEnabled,
      scheduledMode: settings().scheduledMode,
      errorPolicy: settings().errorPolicy,
      recoveryMaxMinutes: settings().recoveryMaxMinutes,
    };
    const changedRecovery =
      previous &&
      ['recoveryMinutes', 'recoverThreshold', 'restore'].some((key) => previous.policy[key] !== policy[key]);
    const changedEvidence =
      previous &&
      (previous.bankVersion !== (policy.benchmark ? host.bank.version : undefined) ||
        ['benchmark', 'degradeThreshold', 'confirmMinutes', 'isolate', 'maxRetests'].some(
          (key) => previous.policy[key] !== policy[key],
        ));
    monitor.state.inspection = {
      policy,
      legacy,
      scope,
      ...(policy.benchmark ? { bankVersion: host.bank.version } : {}),
      revision: monitor.state.revision + 1,
      settingsHash: hash({ ...settings(), ...patch }),
      recipient: policy.vision ? hash(host.provider.identity) : null,
    };
    try {
      await monitor.configure({ enabled, settings: patch });
    } catch (error) {
      if (monitor.state.revision !== config().revision) monitor.state.inspection = previous;
      else monitor.storageError = true;
      throw error;
    }
    if (!compatible()) throw Error('changed');
    for (const row of Object.values(monitor.state.records)) {
      if (changedRecovery && row.owned && row.inspection?.owner) {
        row.passStreak = 0;
        row.nextDueAt = monitor.now() + policy.recoveryMinutes * 60000;
        row.inspection.observeAfter = row.nextDueAt;
      }
      if (changedEvidence && !row.owned && row.inspection) {
        row.failStreak = 0;
        endRetry(row.inspection);
      }
    }
    if (changedRecovery || changedEvidence) await monitor.save();
  }
  function endRetry(state) {
    state.retry = null;
    state.attempts = 0;
  }
  async function reconcile(row, previous) {
    const state = row?.inspection;
    if (
      !state?.pending ||
      state.status !== 'review' ||
      !previous ||
      row.lastRunId !== previous ||
      executing.has(row.accountId) ||
      monitor.activeChecks.has(row.accountId)
    )
      throw Error('changed');
    const snapshot = await monitor.pool.command(['api-service', 'members']);
    const members = Array.isArray(snapshot) ? snapshot : snapshot?.members;
    if (!Array.isArray(members)) throw Error('unavailable');
    const found = members.filter((m) => m.sourceAccountId === row.accountId);
    if (
      found.length > 1 ||
      (found.length && (found[0].accountId !== row.memberId || found[0].mode !== 'codex'))
    )
      throw Error('review');
    const member = found[0];
    row.phase = member ? (member.paused ? 'manual_pause' : 'active') : 'manual_removed';
    row.owned = false;
    row.reason = member && !member.paused ? 'stale_result' : row.phase;
    state.owner = null;
    state.pending = null;
    state.status = 'observing';
    row.passStreak = 0;
    row.failStreak = 0;
    endRetry(state);
    row.nextDueAt = nextScheduledAt(settings(), monitor.now());
    await monitor.save();
  }
  async function command(body) {
    if (writing || !body?.confirmed || body.confirmed !== true || body.version !== version())
      throw Error('changed');
    writing = true;
    try {
      if (body.type === 'saveJudge' || body.type === 'testJudge') {
        if (
          !host.judge ||
          monitor.pending ||
          monitor.manualQueue.size ||
          executing.size ||
          monitor.activeChecks.size
        )
          throw Error('changed');
        if (body.type === 'testJudge') return await host.judge.run(body);
        await host.judge.save(body);
        return;
      }
      if (body.type === 'authorize') return await imports.claim(body.accountId);
      if (body.type === 'reconcile' && monitor.pool.connected)
        return await reconcile(monitor.state.records[body.accountId], body.previous);
      if (body.type === 'retryImport') return await imports.retry(body.accountId, body.ticket);
      if (body.type === 'previewPlan') {
        const patch = planPatch(body.plan);
        const intervalMinutes = body.intervalMinutes ?? settings().intervalMinutes;
        if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 10080)
          throw Error('invalid');
        return {
          targets: targets(patch.scheduleGroupId).length,
          next: nextScheduledAt({ ...settings(), ...patch, intervalMinutes }, monitor.now()),
        };
      }
      if (body.type === 'configure') {
        await configure(body);
        return;
      }
      if (!compatible() || !monitor.pool.connected) throw Error('unavailable');
      const id = body.accountId;
      if (typeof id !== 'string' || !targets().includes(id)) throw Error('changed');
      const row = monitor.state.records[id];
      if (!row && config().scope.includes(id) && body.previous === null && body.type === 'check') {
        await monitor.checkNow(id);
        return;
      }
      if (
        !config().scope.includes(id) ||
        !monitored(row) ||
        executing.has(id) ||
        monitor.manualQueue.has(id) ||
        monitor.activeChecks.has(id) ||
        row.inspection?.pending ||
        row.owned ||
        body.previous !== (row.lastRunId || null)
      )
        throw Error('changed');
      if (body.type !== 'check') throw Error('invalid');
      await monitor.checkNow(id);
    } finally {
      writing = false;
    }
  }
  async function image(id, runId) {
    const row = monitor.state.records[id];
    if (!row?.history.some((r) => r.runId === runId)) return null;
    return row.inspection?.images?.includes(runId) ? images.read(runId) : null;
  }

  monitor.runAccount = async (row, signal, manual, batch, metadata = {}) => {
    if (unsafeLegacyAction()) return;
    if (!config()) return original(row, signal, manual, batch, metadata);
    const id = row.accountId;
    if (
      !compatible() ||
      !config().scope.includes(id) ||
      executing.has(id) ||
      !monitored(row) ||
      signal.aborted ||
      row.inspection?.pending
    )
      return;
    if (row.owned && (row.inspection?.observeAfter || 0) > monitor.now()) {
      row.nextDueAt = row.inspection.observeAfter;
      return;
    }
    executing.add(id);
    try {
      await monitor.adapter.prepare?.(id);
      const fresh = await monitor.adapter.inspect(id);
      const member = monitor.pool.members.find((m) => m.sourceAccountId === id);
      if (!monitor.inScheduleScope(id, settings().scheduleGroupId)) return;
      if (row.owned && manual) return;
      if (
        member?.paused ||
        (!row.owned && (!member || member.mode !== 'codex' || member.accountId !== row.memberId))
      ) {
        row.reason = member?.paused ? 'manual_pause' : 'manual_removed';
        row.phase = row.reason;
        await monitor.save();
        return;
      }
      if (!fresh.eligible || !fresh.available || blocked(id)) {
        row.reason = fresh.reason || 'account_unavailable';
        row.lastCheckedAt = monitor.now();
        row.nextDueAt = monitor.now() + 300000;
        await monitor.save();
        return;
      }
      const policy = config().policy;
      const { model, effort, bankMode, questions, roundMode } = settings();
      const basis = hash([
        model,
        effort,
        bankMode,
        questions,
        roundMode,
        policy.mode,
        ...(policy.benchmark ? [policy.benchmark, host.bank.version] : []),
        policy.threshold,
        config().recipient,
        fresh.generation,
        fresh.principal,
        host.benchmarkVersion,
        'pelican-static-v1',
      ]);
      if (row.owned && (row.inspection?.basis !== basis || row.policy !== fresh.policy || member)) {
        row.phase = 'review';
        row.reason = 'policy_changed';
        await monitor.save();
        return;
      }
      if (row.inspection?.basis !== basis) {
        row.inspection = { basis, images: row.inspection?.images || [], status: 'observing' };
        row.failStreak = 0;
        row.passStreak = 0;
      }
      row.generation = fresh.generation;
      const state = row.inspection;
      const runId = randomUUID(),
        startedAt = monitor.now(),
        revision = version();
      const parent = state.retry || null;
      const entry = {
        runId,
        startedAt,
        parent,
        trigger: manual ? 'manual' : parent ? 'retest' : 'scheduled',
        mode: policy.mode,
        model: settings().model,
        effort: settings().effort,
        basis,
        plannedAt: row.nextDueAt,
        bank: settings().bankMode,
        ...(policy.benchmark ? { benchmark: policy.benchmark, bankVersion: host.bank.version } : {}),
      };
      row.lastRunId = runId;
      state.pending = runId;
      await monitor.save();
      const result = await measure(host, row, policy, runId, signal);
      const after = await monitor.adapter.inspect(id);
      const now = monitor.now();
      const snapshot = await monitor.pool.command?.(['api-service', 'members']);
      const members = Array.isArray(snapshot) ? snapshot : snapshot?.members || monitor.pool.members;
      const matches = members.filter((m) => m.sourceAccountId === id);
      const sameMembership = row.owned
        ? !matches.length
        : matches.length === 1 &&
          !matches[0].paused &&
          matches[0].mode === 'codex' &&
          matches[0].accountId === row.memberId;
      if (result.visual?.image) {
        await images.write(runId, result.visual.image);
        state.images.unshift(runId);
        while (state.images.length > 2) await images.remove(state.images.pop());
        result.visual.hasImage = true;
        delete result.visual.image;
      }
      const stale =
        !sameMembership ||
        !monitor.pool.connected ||
        signal.aborted ||
        revision !== version() ||
        !monitored(row) ||
        !after.available ||
        !after.eligible ||
        after.generation !== fresh.generation ||
        after.policy !== fresh.policy;
      if (stale) {
        Object.assign(result, { result: 'ungraded', reason: 'stale_result' });
        if (result.visual)
          result.visual = { reason: 'stale_result', at: now, hasImage: result.visual.hasImage,
            tokens: result.visual.tokens, durationMs: result.visual.durationMs };
      }
      Object.assign(entry, result, { at: now, durationMs: now - startedAt });
      row.lastCheckedAt = now;
      row.reason = result.reason;
      row.principal = fresh.principal;
      row.route = fresh.route;
      row.isolationSupported = fresh.canRemove;
      row.history = [...row.history, entry].slice(-settings().historyLimit);
      row.nextDueAt = nextScheduledAt(settings(), now);
      state.pending = null;
      await decide({ row, state, entry, fresh, signal, manual, policy, now });
      await monitor.save();
    } catch (error) {
      if (row.inspection?.pending) row.inspection.status = 'review';
      throw error;
    } finally {
      executing.delete(id);
    }
  };

  async function decide({ row, state, entry, policy, now, fresh, signal, manual }) {
    const failed = entry.result === 'failed';
    const seen = entry.visual?.score;
    const low = seen !== undefined && seen < policy.threshold;
    const valid =
      entry.reason !== 'stale_result' &&
      (policy.mode === 'drawing'
        ? seen !== undefined
        : entry.result !== 'ungraded' && (policy.mode === 'objective' || seen !== undefined));
    const retry = () => {
      if ((state.attempts || 0) >= policy.maxRetests) {
        state.status = 'review';
        endRetry(state);
        return;
      }
      state.attempts = (state.attempts || 0) + 1;
      state.retry = entry.parent || entry.runId;
      row.nextDueAt = now + policy.confirmMinutes * 60000;
    };
    if (!valid) {
      state.status = 'ungraded';
      if (entry.reason === 'auth_required' || entry.visual?.reason === 'auth_required') {
        row.authSignal ||= { id: 'inspection-' + entry.runId, timestamp: now };
      } else if (state.retry && entry.reason !== 'stale_result') retry();
      if (row.owned) row.nextDueAt = now + policy.recoveryMinutes * 60000;
      return;
    }
    row.authSignal = null;
    const eligible = policy.mode === 'drawing' ? low : failed && (policy.mode === 'objective' || low);
    if (failed || low) {
      row.passStreak = 0;
      row.failStreak = eligible ? row.failStreak + 1 : 0;
      if (row.owned) {
        row.phase = 'isolated';
        row.nextDueAt = now + policy.recoveryMinutes * 60000;
        state.status = 'isolated';
        return;
      }
      if (row.failStreak < policy.degradeThreshold) {
        state.status = 'retest';
        retry();
        return;
      }
      state.status = policy.mode === 'drawing' ? 'review' : 'suggested';
      endRetry(state);
      if (policy.mode === 'drawing' || !policy.isolate || !fresh.canRemove || !monitor.state.enabled || manual || !compatible()) return;
      await act('isolate', row, state, fresh, signal);
      if (row.phase === 'isolated' && !state.pending) {
        state.owner = hash([row.accountId, row.memberId, entry.runId, state.basis, row.policy]);
        state.isolatedBy = entry.runId;
        state.observeAfter = monitor.now() + policy.recoveryMinutes * 60000;
        state.status = 'isolated';
        row.nextDueAt = monitor.now() + policy.recoveryMinutes * 60000;
      }
    } else {
      row.failStreak = 0;
      endRetry(state);
      state.status = 'observing';
      if (!row.owned) return;
      row.passStreak++;
      row.phase = 'confirming';
      row.nextDueAt = now + policy.recoveryMinutes * 60000;
      if (
        row.passStreak < policy.recoverThreshold ||
        !policy.restore ||
        !state.isolatedBy ||
        state.owner !== hash([row.accountId, row.memberId, state.isolatedBy, state.basis, row.policy]) ||
        policy.mode === 'drawing' ||
        row.policy !== fresh.policy ||
        !monitor.state.enabled ||
        manual ||
        !compatible()
      )
        return;
      await act('restore', row, state, fresh, signal);
      if (!row.owned && row.phase === 'active') {
        state.status = 'recovered';
        state.owner = null;
        row.passStreak = 0;
        row.nextDueAt = nextScheduledAt(settings(), monitor.now());
      }
    }
  }
  async function act(action, row, state, fresh, signal) {
    if (!monitored(row) || signal.aborted || !monitor.pool.connected) return;
    state.pending = action;
    await monitor.save();
    if (!monitored(row) || !compatible() || signal.aborted || !monitor.pool.connected) {
      state.status = 'review';
      state.pending = null;
      return;
    }
    // Host performs final identity and membership checks under its exclusive lock,
    // writes the intent, and reads the pool back before confirming ownership.
    // Check authorization again after the host acquires its exclusive lock
    // and persists intent. Only guard this operation, never other pool users.
    const guarded = Object.create(monitor);
    guarded.save = monitor.save.bind(monitor);
    guarded.pool = new Proxy(monitor.pool, {
      get(pool, key) {
        if (key !== 'command') return Reflect.get(pool, key);
        return (args) => {
          if (
            ['add', 'remove'].includes(args[1]) &&
            (args[2] !== row.accountId ||
              blocked(row.accountId) ||
              !compatible() ||
              signal.aborted ||
              !pool.connected ||
              !monitor.state.enabled ||
              !config().scope.includes(row.accountId))
          )
            throw Error('changed');
          return pool.command(args);
        };
      },
    });
    if (action === 'isolate') await guarded.isolate(row, fresh, signal);
    else await guarded.restore(row, signal);
    if (['remove_pending', 'restore_pending', 'review'].includes(row.phase)) {
      state.status = 'review';
      return;
    }
    if (action === 'isolate' && row.phase !== 'isolated') {
      state.status = 'review';
      return;
    }
    state.pending = null;
  }
  function project(pool) {
    const ext = status();
    pool.qualityMonitor.inspection = ext;
    const allowed = new Set(targets());
    const valid = compatible();
    if (valid) {
      for (const id of allowed) {
        if (!monitor.state.records[id] && config().scope.includes(id)) {
          pool.qualityMonitor.records.push({
            accountId: id,
            phase: 'active',
            history: [],
            scheduled: monitor.state.enabled,
          });
        }
      }
    }
    for (const record of pool.qualityMonitor.records) {
      const row = monitor.state.records[record.accountId] || record;
      record.lastRunId = row.lastRunId || null;
      record.inspectionStatus = row.inspection?.status;
      record.canReconcile =
        !!row.inspection?.pending &&
        row.inspection.status === 'review' &&
        monitor.pool.connected &&
        !executing.has(row.accountId) &&
        !monitor.activeChecks.has(row.accountId);
      record.canCheck =
        valid &&
        allowed.has(row.accountId) &&
        config().scope.includes(row.accountId) &&
        monitored(row) &&
        !row.owned &&
        !row.inspection?.pending &&
        monitor.pool.connected;
      if (!record.canCheck && valid) {
        const id = row.accountId;
        const authPhase = auth.state.records[id]?.phase;
        record.skipReason = authPhase && !['recovered', 'healthy'].includes(authPhase) ? 'authorization'
          : monitor.pool.allowsAutomaticMembership?.(id) === false ? 'protected'
          : !monitor.inScheduleScope(id, settings().scheduleGroupId) ? 'group'
          : !config().scope.includes(id) ? 'unconfirmed'
          : row.inspection?.pending ? 'pending'
          : row.owned ? 'isolated'
          : 'unavailable';
      }
      if (row.inspection?.pending && record.canReconcile) record.nextDueAt = null;
      record.scheduled &&=
        (!config() && !unsafeLegacyAction()) ||
        (valid &&
          allowed.has(row.accountId) &&
          config().scope.includes(row.accountId) &&
          monitored(row) &&
          !row.inspection?.pending);
    }
    if (config()) {
      const upcoming = pool.qualityMonitor.records
        .filter((r) => r.scheduled && r.nextDueAt)
        .map((r) => r.nextDueAt);
      pool.qualityMonitor.nextCheckAt = upcoming.length ? Math.min(...upcoming) : null;
    }
    for (const record of pool.authMonitor.records) {
      const { ticket, linked, canAuthorize } = imports.actions(record.accountId);
      Object.assign(record, { ticket, jobId: linked, canAuthorize });
    }
    return pool;
  }
  return { status, command, image, project };
}

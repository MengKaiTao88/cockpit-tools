import assert from "node:assert/strict";
import test from "node:test";
import { createCockpitPoolClient } from "../src/cockpit-pool.mjs";

test("connect to the local helper, refresh its token after restart, and return only safe pool status", async () => {
  let boots = 0, expired = true;
  const requests = [];
  const client = createCockpitPoolClient({ fetchImpl: async (input, init = {}) => {
    const url = new URL(input);
    assert.equal(url.host, "127.0.0.1:4401");
    if (url.pathname === "/api/bootstrap") return Response.json({ token: "helper-token-" + ++boots });
    requests.push({ path: url.pathname, method: init.method, body: init.body });
    if (expired) { expired = false; return new Response("", { status: 403 }); }
    assert.equal(init.headers["x-assistant-token"], "helper-token-2");
    return Response.json({ enabled: true, connected: true, memberCount: 11, pausedCount: 1, lastCheckAt: 1000, lastAdded: 0, privateKey: "not-public",
      qualityMonitor: { enabled: true, settings: { model: "fixed", effort: "max", scheduledMode: "all", access_token: "not-public" }, privateKey: "not-public", records: [{ accountId: "a", phase: "isolated", checking: true, checkStartedAt: 1234, access_token: "not-public", history: [] }] },
      authMonitor: { enabled: true, blockedCount: 1, importErrorCount: 1, records: [{ accountId: "a", stage: "import_error", stageLabel: "导入未确认", access_token: "not-public", key: "not-public" }] },
      members: [{ accountId: "a", sourceAccountId: "a", email: "test@example.invalid", mode: "codex", paused: false, refresh_token: "not-public" }] });
  } });
  const status = await client.status();
  assert.equal(status.memberCount, 11);
  assert.equal(status.helperConnected, true);
  assert.equal(status.connected, true);
  assert.equal(JSON.stringify(status).includes("not-public"), false);
  assert.equal(status.authMonitor.records[0].stage, "import_error");
  assert.equal(status.members[0].email, "test@example.invalid");
  assert.equal(status.qualityMonitor.records[0].checking, true);
  assert.equal(status.qualityMonitor.records[0].checkStartedAt, 1234);
  assert.equal(status.qualityMonitor.settings.scheduledMode, "all");
  await client.configure(true);
  await client.sync();
  await client.configureAuthMonitor(true);
  assert.deepEqual(JSON.parse(requests.find(r => r.path === "/api/pool" && r.method === "POST").body), { enabled: true });
  assert.ok(requests.some(request => request.path === "/api/pool/sync"));
  assert.equal(requests.at(-1).path, "/api/pool/auth-monitor");
  await client.configureQualityMonitor({ enabled: true });
  assert.equal(requests.at(-1).path, "/api/pool/quality-monitor");
  await client.checkQuality("a");
  assert.equal(requests.at(-1).path, "/api/pool/quality-monitor/check");
  await client.details();
  assert.equal(requests.at(-1).path, "/api/pool/details");
});
test("a disconnected helper is reported honestly and remote helper addresses are rejected", async () => {
  const client = createCockpitPoolClient({ fetchImpl: async () => { throw new Error("private transport detail"); } });
  const result = await client.status();
  assert.equal(result.connected, false);
  assert.equal(result.enabled, null);
  assert.equal(result.memberCount, null);
  assert.equal(JSON.stringify(result).includes("private transport detail"), false);
  await assert.rejects(client.configure(true), error => error.status === 503);
  assert.throws(() => createCockpitPoolClient({ origin: "https://remote.invalid" }), /本机/);
});

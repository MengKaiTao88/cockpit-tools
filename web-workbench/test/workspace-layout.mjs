import assert from "node:assert/strict";
import test from "node:test";
import { accountIndex, latestTime, overviewMetrics, recentJobs, routeFor, taskName, taskSeries } from "../web/src/workspace-model.mjs";

test("old bookmarks and every workspace tab resolve to a real page", () => {
  for (const tab of ["overview", "accounts", "tasks", "logs", "sms", "settings", "totp"]) {
    assert.deepEqual(routeFor("#" + tab), {section:"login", tab});
  }
  for (const name of ["", "#login", "#unknown"]) assert.equal(routeFor(name).tab, "overview");
  assert.equal(routeFor("#automation").section, "patrol");
  assert.equal(routeFor("#quality").section, "quality");
});

test("trend counts saved jobs by local creation and completion dates across a year boundary", () => {
  const now = new Date(2026, 0, 1, 15);
  const jobs = [
    {createdAt:new Date(2025,11,31,23,59).toISOString(), completedAt:new Date(2026,0,1,0,1).toISOString()},
    {createdAt:now.toISOString(), completedAt:null},
    {createdAt:new Date(2025,10,1).toISOString(), completedAt:"bad-time"},
  ];
  for (const length of [7,14,30]) {
    const days = taskSeries(jobs, length, now);
    assert.equal(days.length, length);
    assert.deepEqual(days.slice(-2).map(({label,created,done})=>[label,created,done]), [["12/31",1,0],["01/01",1,1]]);
    assert.equal(days.slice(0,-2).reduce((sum,d)=>sum+d.created+d.done,0),0);
  }
});

test("missing pool data stays unknown, zero is a real value, auto verification is excluded from manual work", () => {
  const snapshot = {jobs:[{status:"phone_otp",smsAutomationActive:true},{status:"mfa_otp"},{status:"email_otp",autoEmailOtp:true}]};
  const summary = overviewMetrics(snapshot, {connected:true,memberCount:4,pausedCount:1,qualityMonitor:{isolatedCount:0}});
  assert.equal(summary.attention.length,1);
  assert.equal(summary.count,3);
  assert.equal(summary.isolated,0);
  assert.equal(overviewMetrics(snapshot,{connected:false,memberCount:4,pausedCount:0}).count,null);
  assert.equal(overviewMetrics(snapshot,{connected:true,memberCount:0,pausedCount:0}).count,0);
  assert.equal(overviewMetrics(snapshot,{helperConnected:false,qualityMonitor:{isolatedCount:1}}).isolated,null);
});

test("account quota, groups and checks only follow confirmed IDs, never a similar address", () => {
  const first = {accountId:"a1",jobId:"j1",email:"same@example.invalid",quota:{windows:[{windowMinutes:300,remainingPercent:0}]}};
  const second = {accountId:"a2",email:first.email};
  const data = {
    details:{accounts:[first,second],members:[{jobId:"j1",accountId:"m",sourceAccountId:"a1"}]},
    status:{accountGroups:{groups:[{id:"group_1",name:"主力组"}],assignments:{a1:"group_1"}},
      qualityMonitor:{records:[{accountId:"a1",reason:"correct"},{accountId:"a2",reason:"wrong_answer"}]}},
  };
  const result = accountIndex(data).get("j1");
  assert.equal(result.account.quota.windows[0].remainingPercent,0);
  assert.equal(result.groupName,"主力组");
  assert.deepEqual(result.probes.map(row=>row.accountId),["a1"]);
  data.details.members.push({jobId:"j1",accountId:"a2"});
  const multi = accountIndex(data).get("j1");
  assert.equal(multi.account,undefined);
  assert.equal(multi.groupId,undefined);
  assert.equal(multi.ids.size,2);
  assert.equal(accountIndex({details:{accounts:[second]}}).size,0);
});

test("recent activity is stable for incomplete rows and does not change server ordering", () => {
  const jobs = [{id:"a",createdAt:10},{id:"b",updatedAt:65,lastOperationAt:23},{id:"c"}];
  assert.equal(latestTime(jobs[2]),0);
  assert.equal(recentJobs(jobs)[0].id,"b");
  assert.equal(jobs[0].id,"a");
  assert.equal(taskName({lastOperationType:"automatic_relogin"}),"自动重登");
});

import test from "node:test";
import assert from "node:assert/strict";
import {questionCounts,usageDisplay} from "../web/src/quality-usage-view.mjs";
test("usage presentation distinguishes zero, missing, partial and skipped measurements",()=>{
  assert.equal(usageDisplay({usage:{reasoning_output_tokens:0}}).value,"0");
  assert.equal(usageDisplay({}).value,"未返回");
  assert.equal(usageDisplay({attemptedCount:0}).value,"未请求");
  assert.equal(usageDisplay({usage:{reasoning_output_tokens:1234}}).value,"1,234");
  const partial=usageDisplay({attemptedCount:3,usage:{reasoning_output_tokens:null},knownUsage:{reasoning_output_tokens:20},usageCoverage:{reasoning_output_tokens:2}});
  assert.equal(partial.value,"已知 20");
  assert.match(partial.note,/2 \/ 3.*合计不完整/);
  assert.equal(questionCounts({plannedCount:3,completedCount:2,passedCount:1}).completed,"2 / 3");
  assert.equal(questionCounts({plannedCount:3,completedCount:2,passedCount:1}).passed,"1 / 3");
  assert.equal(questionCounts({}).completed,"未记录");
  assert.match(usageDisplay({attemptCount:2,usageSampleCount:2,knownUsage:{reasoning_output_tokens:20},usageCoverage:{reasoning_output_tokens:1}}).note,/1 \/ 2 次请求/);
  assert.match(usageDisplay({attemptedCount:3,knownUsage:{reasoning_output_tokens:20},usageCoverage:{reasoning_output_tokens:3}}).note,/重试请求未返回用量/);
});

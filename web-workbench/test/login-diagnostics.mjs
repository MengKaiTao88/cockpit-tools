import assert from "node:assert/strict";
import test from "node:test";
import { verificationIssue } from "../src/login-diagnostics.mjs";

const reached = "[mfa] TOTP 2FA challenge reached.\n";
const generated = "[mfa] Generated a 6-digit code from the configured 2FA key.\n";
const automaticWarning = "[warn] The code generated from the configured 2FA key was rejected; enter a current code manually.\n";
const manualWarning = "[warn] The 2FA code was rejected; enter a new code.\n";
const prompt = "2FA OTP (6 digits, q=quit): ";
const result = (reason = "incorrect_code", status = 403) => "[mfa-result] HTTP " + status + "; reason=" + reason + "; elapsed_ms=390\n";
const job = { status: "mfa_otp", hasTotpKey: true };

test("the current screenshot gets an explicit automatic-code rejection and official code", () => {
  const issue = verificationIssue(job, reached + generated + result() + automaticWarning + prompt);
  assert.equal(issue.message, "自动生成的 2FA 验证码被拒绝");
  assert.equal(issue.code, "incorrect_code");
  assert.equal(issue.httpStatus, 403);
  assert.match(issue.detail, /没有进一步说明/);
  assert.equal(issue.message.includes("密钥失效"), false);
});
test("a subsequent rejected manual code is labelled as manual", () => {
  const issue = verificationIssue(job, reached + generated + result() + automaticWarning + prompt + result() + manualWarning + prompt);
  assert.equal(issue.message, "手动输入的 2FA 验证码被拒绝");
});
test("missing key and first-time verification are distinguished from rejection", () => {
  assert.equal(verificationIssue(job, reached + prompt), null);
  const issue = verificationIssue({ ...job, hasTotpKey: false }, reached + prompt);
  assert.equal(issue.kind, "mfa_missing_key");
  assert.equal(issue.code, null);
});
test("an older rejection does not leak into a new attempt or a completed verification", () => {
  const old = reached + generated + result() + automaticWarning + prompt;
  assert.equal(verificationIssue(job, old + "\n[relogin] new attempt\n" + reached + prompt), null);
  assert.equal(verificationIssue(job, old + "\n[ok] 2FA verification accepted"), null);
  assert.equal(verificationIssue({ ...job, status: "completed" }, old), null);
});
test("expiry and rate limits are shown only when returned explicitly", () => {
  assert.equal(verificationIssue(job, reached + generated + result("expired_code") + prompt).kind, "mfa_expired");
  assert.equal(verificationIssue(job, reached + generated + result("too_many_attempts", 429) + prompt).kind, "mfa_rate_limited");
});
test("unrecognised server values and logged credentials never reach the notice", () => {
  const secret = "JBSWY3DPEHPK3PXP";
  const issue = verificationIssue(job, reached + generated + secret + "\n" + result("private_value") + automaticWarning + prompt);
  assert.equal(issue.code, null);
  assert.equal(JSON.stringify(issue).includes(secret), false);
  assert.equal(JSON.stringify(issue).includes("private_value"), false);
});
test("legacy errors, password errors and email errors have clear summaries", () => {
  assert.equal(verificationIssue(job, reached + generated + automaticWarning + prompt).code, null);
  assert.equal(verificationIssue({ status: "password" }, "[warn] Password was rejected.").kind, "password");
  assert.equal(verificationIssue({ status: "email_otp" }, "[email-otp-rejected] server rejected").kind, "email_otp");
});
test("an SMS API 403 is attributed to the SMS provider without inferring a bad key", () => {
  const issue = verificationIssue({ status: "phone", smsStatus: "error", smsError: "接码平台返回 HTTP 403" });
  assert.equal(issue.kind, "sms_provider");
  assert.equal(issue.httpStatus, 403);
  assert.match(issue.action, /检测/);
  assert.equal(issue.message.includes("密钥"), false);
});

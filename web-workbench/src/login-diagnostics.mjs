const mfaStart = "[mfa] TOTP 2FA challenge reached.";
const generated = "[mfa] Generated a 6-digit code from the configured 2FA key.";

function currentAttempt(logs) {
  const text = String(logs || "");
  const starts = [...text.matchAll(/^\[(?:relogin|refresh|retry|restart)\]/gm)];
  return starts.length ? text.slice(starts.at(-1).index) : text;
}

export function verificationIssue(job, logs = job.logs) {
  if (["phone", "phone_otp"].includes(job.status) && job.smsStatus === "error" && job.smsError) {
    const message = String(job.smsError);
    const status = /HTTP (\d{3})/.exec(message)?.[1];
    const cloudflare = /Cloudflare|安全校验.*拦截/.test(message);
    return {
      kind: "sms_provider", message: cloudflare ? "接码平台安全校验拦截了 API 请求" : "自动接码未完成，需要处理平台错误",
      detail: message,
      action: "请在接码平台配置中检测各平台 API 连接，确认对应平台的错误。也可以手动填写可验证的手机号。",
      code: null, httpStatus: status ? Number(status) : null,
    };
  }
  if (!["password", "email_otp", "mfa_otp", "failed"].includes(job.status)) return null;
  const attempt = currentAttempt(logs);
  if (job.status === "password") {
    if (!attempt.includes("[warn] Password was rejected.")) return null;
    return {
      kind: "password", message: "账号密码未通过验证",
      detail: "登录服务拒绝了本次提交的密码。", action: "请更正该账号的登录密码后提交。", code: null, httpStatus: null,
    };
  }
  if (job.status === "email_otp") {
    if (!attempt.includes("[email-otp-rejected]")) return null;
    return {
      kind: "email_otp", message: "邮箱验证码未通过验证",
      detail: "本次邮箱验证码被登录服务拒绝。", action: "请使用最新收到的验证码，或重新发送后再提交。", code: null, httpStatus: null,
    };
  }
  const start = attempt.lastIndexOf(mfaStart);
  const section = start < 0 ? attempt : attempt.slice(start);
  const result = [...section.matchAll(/\[mfa-result\] HTTP (\d+); reason=([a-z0-9_]+); elapsed_ms=\d+/g)].at(-1);
  const autoRejected = section.lastIndexOf("The code generated from the configured 2FA key was rejected");
  const manualRejected = section.lastIndexOf("The 2FA code was rejected");
  const rejected = Boolean(result || autoRejected >= 0 || manualRejected >= 0);
  const accepted = section.lastIndexOf("[ok] 2FA verification accepted");
  if (accepted >= 0 && accepted > Math.max(result?.index ?? -1, autoRejected, manualRejected)) return null;
  if (!rejected) {
    if (job.status !== "mfa_otp" || job.hasTotpKey !== false) return null;
    return {
      kind: "mfa_missing_key", message: "账号需要 2FA 验证，尚未提供密钥",
      detail: "登录服务要求验证器验证码，本机没有可自动生成验证码的密钥。",
      action: "请输入该账号验证器中的当前 6 位验证码，或添加当前绑定的 2FA 密钥。", code: null, httpStatus: null,
    };
  }
  const code = result?.[2];
  const httpStatus = result && Number(result[1]) > 0 ? Number(result[1]) : null;
  const automatic = section.lastIndexOf(generated) >= 0 && manualRejected < section.lastIndexOf(generated);
  const source = automatic ? "自动生成的" : "手动输入的";
  if (["rate_limit_exceeded", "rate_limited", "too_many_requests", "too_many_attempts"].includes(code) || httpStatus === 429) {
    return {
      kind: "mfa_rate_limited", message: "2FA 验证次数受到限制",
      detail: "登录服务暂时限制了验证请求。", action: "请稍后再试，避免连续提交验证码。",
      code: code && code !== "unspecified" ? code : null, httpStatus,
    };
  }
  if (["expired_code", "code_expired", "otp_expired", "totp_expired"].includes(code)) {
    return {
      kind: "mfa_expired", message: source + " 2FA 验证码已过期",
      detail: "登录服务明确返回验证码过期。", action: "请等待验证器更新后，输入新的 6 位验证码。", code, httpStatus,
    };
  }
  const knownIncorrect = ["incorrect_code", "invalid_code", "invalid_totp", "invalid_otp", "wrong_code"].includes(code);
  return {
    kind: "mfa_rejected", message: source + " 2FA 验证码被拒绝",
    detail: knownIncorrect
      ? "官方判定本次验证码不正确，但没有进一步说明是密钥不匹配、验证码过期还是其他原因。"
      : "登录服务未接受本次验证码，当前记录没有可确认的具体原因。",
    action: "请核对该账号当前绑定的 2FA 密钥，或输入验证器中的当前 6 位验证码。",
    code: knownIncorrect ? code : null, httpStatus,
  };
}

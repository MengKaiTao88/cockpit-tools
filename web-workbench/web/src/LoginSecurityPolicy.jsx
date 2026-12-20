import React from "react";

export default function LoginSecurityPolicy({ value, onChange, disabled = false, allowUnchanged = false, showHint = true, label = "登录后的 2FA 处理" }) {
  return <div>
    <label className="wb-field">
      {label}
      <select aria-label={label} value={value} onChange={event => onChange(event.target.value)} disabled={disabled}>
        {allowUnchanged && <option value="">沿用各账号已保存的设置</option>}
        <option value="inherit">跟随全局设置</option>
        <option value="preserve">保留原有 2FA（不更换）</option>
        <option value="rotate_once">首次成功登录后更换 2FA</option>
      </select>
    </label>
    {showHint && (value === "preserve"
      ? <p className="dialog-hint">使用原有 2FA 完成验证，不更换密钥，也不自动退出其他设备。重试和自动重登继续沿用。</p>
      : <p className="dialog-hint">临时测试他人账号时，请选择“保留原有 2FA”。选择会保存到账号，重试和自动重登继续沿用。</p>)}
  </div>;
}

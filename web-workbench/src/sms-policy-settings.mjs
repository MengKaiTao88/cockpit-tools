export const SMS_POLICY_DEFAULTS = Object.freeze({maxPriceCny:0.5,maxAttempts:null,balanceRetrySeconds:15,memoryFailureLimit:10,priceOrder:"desc"});
export function normalizeSmsPolicy(value={}) {
  if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).some(key=>!Object.hasOwn(SMS_POLICY_DEFAULTS,key)))throw new Error("取号策略包含未知字段或格式错误");
  const result={...SMS_POLICY_DEFAULTS,...value};
  if(typeof result.maxPriceCny!=="number"||!Number.isFinite(result.maxPriceCny)||result.maxPriceCny<0.01||result.maxPriceCny>100||Math.abs(result.maxPriceCny*100-Math.round(result.maxPriceCny*100))>1e-7)throw new Error("单号价格上限应为 0.01～100 元，最多两位小数");
  if(result.maxAttempts===0)result.maxAttempts=null;
  if(result.maxAttempts!==null&&(!Number.isInteger(result.maxAttempts)||result.maxAttempts<1||result.maxAttempts>10000))throw new Error("最多取号数量应为 1～10000，0 表示不限");
  if(!Number.isInteger(result.balanceRetrySeconds)||result.balanceRetrySeconds<1||result.balanceRetrySeconds>3600)throw new Error("余额与报价重试间隔应为 1～3600 秒");
  if(!Number.isInteger(result.memoryFailureLimit)||result.memoryFailureLimit<1||result.memoryFailureLimit>1000)throw new Error("成功渠道移出阈值应为 1～1000 次失败");
  if(!["desc","asc"].includes(result.priceOrder))throw new Error("取号价格顺序不支持");
  return result;
}

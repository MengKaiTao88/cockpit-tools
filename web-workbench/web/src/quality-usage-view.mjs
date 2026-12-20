const knownCount = value => Number.isSafeInteger(value) && value >= 0;
const number = value => new Intl.NumberFormat("zh-CN").format(value);
export function questionCounts(row) {
  const planned = knownCount(row.plannedCount) && row.plannedCount > 0 ? row.plannedCount : null;
  const display = value => knownCount(value) ? planned === null ? value + " 题" : value + " / " + planned : "未记录";
  return { completed: display(row.completedCount), passed: display(row.passedCount) };
}
export function usageDisplay(row, field = "reasoning_output_tokens") {
  const value = row.usage?.[field];
  if (knownCount(value)) return { value:number(value), note:"" };
  const partial = row.knownUsage?.[field], covered = row.usageCoverage?.[field];
  if (knownCount(partial) && knownCount(covered) && covered > 0) {
    const attempted = row.usageSampleCount ?? row.attemptedCount ?? row.questionCount;
    const unit = row.attemptCount ? "次请求" : "题";
    return { value:"已知 " + number(partial), note:knownCount(attempted) && covered===attempted
      ? "部分重试请求未返回用量，合计不完整"
      : "仅 " + covered + (knownCount(attempted) ? " / " + attempted : "") + " " + unit + "返回，合计不完整" };
  }
  return { value:row.attemptedCount === 0 ? "未请求" : "未返回", note:"" };
}

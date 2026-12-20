import React from "react";
import {questionCounts,usageDisplay} from "./quality-usage-view.mjs";
export function QualityCounts({row,inline=false}) {
  const counts=questionCounts(row);
  if(inline)return <span>完成 {counts.completed} · 通过 {counts.passed}</span>;
  return <><span>完成 {counts.completed}</span><small className="wb-cell-sub">通过 {counts.passed}</small>{row.requestAttemptCount>row.attemptedCount&&<small className="wb-cell-sub">请求 {row.requestAttemptCount} 次 · 含 {row.requestAttemptCount-row.attemptedCount} 次重试</small>}</>;
}
export function ReasoningUsage({row}) {
  const usage=usageDisplay(row);
  return <><strong>{usage.value}</strong>{usage.note&&<small className="wb-cell-sub">{usage.note}</small>}</>;
}
export function QuestionUsage({row}) {
  const fields=[["reasoning_output_tokens","推理"],["input_tokens","输入"],["output_tokens","输出"],["cached_input_tokens","缓存"],["total_tokens","总计"]];
  return <><p className="wb-muted">Token：{fields.map(([field,label])=>label+" "+usageDisplay(row,field).value).join(" · ")}</p>{usageDisplay(row).note&&<p className="wb-muted">{usageDisplay(row).note}</p>}</>;
}

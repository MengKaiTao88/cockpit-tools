import React from "react";
import { Badge } from "./components/ui/badge";
import { qualitySummary, qualityTimeLines } from "./quality-state.mjs";

export default function QualityStatus({ rows, status, stale = false, onClick, showNote = false, showTime = false }) {
  const current = qualitySummary(rows, status, stale);
  const content = <><Badge variant="secondary" className={"tone tone-" + current.tone}>{current.label}</Badge>
    {showNote && current.note && <small className="wb-cell-sub">{current.note}</small>}
    {showTime && qualityTimeLines(current).map(item => <small className="wb-quality-time" key={item.label}>{item.label}：<time dateTime={new Date(item.at).toISOString()}>{item.value}</time></small>)}
    {showTime && !current.lastCheckedAt && !current.checking && !["状态待更新", "读取中"].includes(current.label) && <small className="wb-quality-time">尚无检测时间</small>}</>;
  return onClick
    ? <button type="button" className="wb-quality-result" title={current.detail} aria-label={"检测状态：" + current.label + "，查看检测记录"} onClick={onClick}>{content}</button>
    : <span className="wb-quality-result" title={current.detail}>{content}</span>;
}

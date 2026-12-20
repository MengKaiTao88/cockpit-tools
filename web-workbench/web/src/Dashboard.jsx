import React, { useEffect, useId, useMemo, useState } from "react";
import {
  ChevronRight, CircleHelp, Clock3, FileClock, ListChecks, RefreshCw, Search, ShieldAlert, ShieldCheck, UserRoundCheck, Users,
} from "lucide-react";
import { Card } from "./components/ui/card";
import { Input } from "./components/ui/input";
import { Empty, Tone, date, jobLabel, jobTone } from "./Workbench";
import { taskCategory } from "../../src/console-workspace.mjs";
import { displayTime, latestTime, overviewMetrics, recentJobs, taskName, taskSeries } from "./workspace-model.mjs";

export function AccountAvatar({ email = "" }) {
  const index = [...email].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 6;
  return <span className={"ws-avatar ws-color-" + index} aria-hidden="true">{email[0]?.toUpperCase() || "?"}</span>;
}

// Cubic segments stop at each sample, so the curve cannot overshoot discrete counts.
function Line({ points, color, height }) {
  const fillId = useId();
  const [first, ...rest] = points;
  if (!first) return null;
  let d = "M" + first.join(",");
  rest.forEach(([x, y], i) => {
    const [prevX, prevY] = points[i];
    const mid = (prevX + x) / 2;
    d += " C" + mid + " " + prevY + " " + mid + " " + y + " " + x + " " + y;
  });
  return <>
    <defs><linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
      <stop stopColor={color} stopOpacity=".16"/><stop offset="1" stopColor={color} stopOpacity=".01"/>
    </linearGradient></defs>
    <path d={d + " V" + height + " H" + first[0] + "Z"} fill={"url(#" + fillId + ")"} />
    <path d={d} stroke={color} strokeWidth="2.15" strokeLinecap="round" vectorEffect="non-scaling-stroke" fill="none" />
  </>;
}

function Spark({ values, label }) {
  const min = Math.min(...values), max = Math.max(...values);
  const points = values.map((v, i) => [
    94 - (values.length - i - 1) * 94 / Math.max(values.length - 1, 6),
    max === min ? 20 : 30 - (v - min) * 26 / (max - min),
  ]);
  return <svg viewBox="-2 0 100 40" className="ws-spark" role="img" aria-label={label}>
    <title>{label}</title>
    <Line points={points} color="currentColor" height={39} />
    {values.length < 2 && <path d="M2 20H89" stroke="currentColor" strokeDasharray="3 4" opacity=".35" />}
    {values.length > 0 && <circle cx={94} cy={points.at(-1)[1]} r="2.8" fill="currentColor" />}
  </svg>;
}

function Metric({ icon: Icon, title, count, total, note, color, values, onClick, help }) {
  return <Card className={"ws-card ws-metric ws-" + color}>
    <button type="button" onClick={onClick} title={help}>
      <span className="ws-metric-title"><i className="ws-icon-tile"><Icon size={16}/></i>{title}</span>
      <strong>{count ?? "—"}{total != null && <small> / {total}</small>}</strong>
      <span className="ws-note">{note}</span>
      {count != null && <Spark values={values} label={title + (color === "teal" ? "，近七天新增" : "，本次打开后的采样") + " " + values.join("、")}/>}
    </button>
  </Card>;
}

function Chart({ jobs, loaded }) {
  const [length, setLength] = useState(7);
  const [hover, setHover] = useState(null);
  const [only, setOnly] = useState(null);
  const [showInfo, setShowInfo] = useState(false);
  const lines = [["created", "新增", "#3374ff"], ["done", "已完成", "#09b892"]];
  const days = useMemo(() => taskSeries(jobs, length), [jobs, length]);
  const max = Math.max(...days.flatMap(item => [item.created, item.done]));
  const step = Math.max(1, Math.ceil(max / 4));
  const ticks = [4, 3, 2, 1, 0].map(n => n * step);
  const points = key => days.map((day, i) => [i * 640 / (days.length - 1), 150 * (1 - day[key] / (4 * step))]);
  return <Card className="ws-card ws-chart">
    <div className="ws-panel-title"><h2>登录任务趋势<button type="button" className="ws-chart-help" aria-label="查看任务统计口径" aria-expanded={showInfo}
        onClick={() => setShowInfo(!showInfo)}><CircleHelp size={15}/></button></h2>
      <span className="ws-legend">
        {lines.map(([key, label, color]) => <button key={key} title={only === key ? "显示两条曲线" : "只看" + label}
          aria-pressed={only == null || only === key} onClick={() => setOnly(only === key ? null : key)}>
          <i style={{background:color}}/>{label}
        </button>)}
      </span>
      <select aria-label="趋势时间范围" value={length} onChange={event => { setLength(+event.target.value); setHover(null); }}>
        {[7, 14, 30].map(n => <option key={n} value={n}>近 {n} 天</option>)}
      </select>
    </div>
    {showInfo && <div className="ws-series-help">按本机保留的任务统计，每个邮箱只计最新一条。新增和完成分别计入对应日期，重试不单独计数。</div>}
    {!loaded || !max ? <Empty>{loaded ? "近 " + length + " 天没有新增或完成的任务" : "正在读取任务记录…"}</Empty> :
    <div className="ws-plot" onMouseLeave={() => setHover(null)} onBlur={() => setHover(null)}>
      {ticks.map((n, i) => <div className="ws-gridline" key={n} style={{top: 25 * i + "%"}}><span>{n}</span></div>)}
      <svg viewBox="0 0 640 150" preserveAspectRatio="none" aria-hidden="true">
        {lines.filter(([key]) => !only || key === only).map(([key, , color]) =>
          <Line key={key} points={points(key)} height={150} color={color} />)}
      </svg>
      {length === 7 && lines.filter(([key]) => !only || key === only).map(([key, , color]) =>
        days.map((day, i) => <i key={key + day.key} className="ws-marker" aria-hidden="true"
          style={{borderColor: color, left: i * 100 / (days.length - 1) + "%", top: (1 - day[key] / (step * 4)) * 100 + "%"}}/>))}
      {days.map((d, i) => {
        const show = length === 7 || i === length - 1 || (i % (length === 14 ? 2 : 5) === 0 && i < length - 2);
        return <button type="button" key={d.key} className="ws-sample"
          aria-label={d.label + " 新增 " + d.created + "，已完成 " + d.done}
          style={{left: i / (length - 1) * 100 + "%", width: 100 / (length - 1) + "%"}}
          onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} onFocus={() => setHover(i)}>
          {show && <span className="ws-x-label">{d.label}</span>}
          {hover === i && <span className={"ws-chart-tip" + (i / (length - 1) > .65 ? " ws-tip-left" : "")}>
            {d.label}<b>新增 {d.created}</b><b>已完成 {d.done}</b>
          </span>}
        </button>;
      })}
    </div>}
  </Card>;
}

function Automation({ status, onNavigate, onPool }) {
  const services = [
    [UserRoundCheck, "登录后自动入池", "授权完成后同步到账号池", status?.enabled, "blue", onPool],
    [RefreshCw, "掉线自动恢复", "发现掉线时重新连接", status?.authMonitor?.enabled, "teal", () => onNavigate("patrol")],
    [ShieldCheck, "智商检测", "定期检查模型表现", status?.qualityMonitor?.enabled, "violet", () => onNavigate("quality")],
  ];
  return <Card className="ws-card ws-automation">
    <div className="ws-panel-title"><h2>自动化</h2><button className="ws-link" onClick={() => onNavigate("patrol")}>管理<ChevronRight size={14}/></button></div>
    {services.map(([Icon, label, hint, enabled, color, action]) => {
      const offline = status?.helperConnected === false;
      return <button className={"ws-service ws-" + color} key={label} onClick={action}>
        <i className="ws-icon-tile"><Icon size={18}/></i>
        <span><strong>{label}</strong><small>{hint}</small></span>
        <Tone tone={!offline && enabled ? "success" : "neutral"}>{offline ? "待确认" : enabled == null ? "未读取" : enabled ? "已开启" : "未开启"}</Tone>
      </button>;
    })}
  </Card>;
}

function JobList({ jobs, onOpenJob, logs = false }) {
  return <div className={"ws-recent" + (logs ? " ws-log-list" : "")}>
    <div className="ws-recent-grid ws-recent-head"><span>账号</span><span>任务类型</span><span>状态</span><span>更新时间</span><span>操作</span></div>
    {jobs.map(job => <button type="button" key={job.id} className="ws-recent-grid ws-task wb-task-mini"
      onClick={() => onOpenJob(job, logs ? "logs" : "overview")}>
      <span className="ws-person"><AccountAvatar email={job.email}/><span title={job.email}>{job.email}</span></span>
      <span>{taskName(job)}</span><Tone tone={jobTone(job)}>{jobLabel(job)}</Tone>
      <time title={date(latestTime(job))}>{displayTime(latestTime(job), true, true)}</time>
      <span className="ws-link">{logs ? "查看日志" : taskCategory(job) === "attention" ? "去处理" : "查看详情"}<ChevronRight size={14}/></span>
    </button>)}
  </div>;
}

export function Overview({ data, onOpenJob, onNavigate, onAttention, onPool, onAllTasks }) {
  const { snapshot, status } = data;
  const jobs = snapshot?.jobs || [];
  const { total, count, attention, isolated } = overviewMetrics(snapshot, status);
  const days = useMemo(() => taskSeries(jobs, 7), [jobs]);
  const today = days.at(-1);
  const [history, setHistory] = useState([]);
  useEffect(() => {
    if (snapshot && !snapshot.stale) setHistory(prev => [...prev.slice(-11), {count, attention: attention.length, isolated}]);
  }, [snapshot]); // Take one sample per workspace refresh, never per render.
  const values = key => history.map(point => point[key]).filter(Number.isFinite);
  const latest = recentJobs(jobs).slice(0, 5);
  const unresolved = (status?.authMonitor?.records || data.details?.authMonitor?.records || [])
    .some(row => !["healthy", "recovered"].includes(row.stage));
  return <div className="ws-dashboard">
    <div className="ws-metrics">
      <Metric title="可用账号" icon={Users} count={count} total={total} color="blue" values={values("count")}
        help="以 Cockpit 池内未暂停的成员数为准，点击查看成员"
        note={count == null ? "等待号池确认" : total ? "池内未暂停 " + (100 * count / total).toFixed(1) + "%" : "暂无池内成员"} onClick={onPool}/>
      <Metric title="今日登录任务" icon={ListChecks} count={snapshot && today.created} color="teal"
        values={days.map(day => day.created)} help="统计本机保留的任务，每个邮箱只计最新一条，新增和完成按各自时间计数"
        note={snapshot ? "今日完成 " + today.done + " 项" : "正在读取"} onClick={onAllTasks} />
      <Metric title="待处理" icon={Clock3} count={snapshot && attention.length} color="amber" values={values("attention")}
        note={attention.length ? "等待手动验证" : snapshot ? "暂无手动验证" : "正在读取"} onClick={onAttention}/>
      <Metric title="已隔离" icon={ShieldAlert} count={isolated} color="violet" values={values("isolated")}
        note={isolated == null ? "等待检测状态" : isolated ? "等待复测" : "暂无隔离账号"} onClick={() => onNavigate("quality")}/>
    </div>
    <div className="ws-middle"><Chart jobs={jobs} loaded={Boolean(snapshot)} />
      <Automation status={status} onPool={onPool} onNavigate={onNavigate} />
    </div>
    <Card className="ws-card ws-latest">
      <div className="ws-panel-title"><h2>最近任务</h2>
        <button className="ws-link" onClick={onAllTasks}>全部任务<ChevronRight size={14}/></button></div>
      {latest.length ? <JobList jobs={latest} onOpenJob={onOpenJob} /> :
        <Empty>{snapshot ? "暂无任务，点击右上角“新增任务”开始。" : "正在读取任务…"}</Empty>}
    </Card>
    {unresolved && <button className="ws-link" onClick={() => onNavigate("patrol")}>查看授权异常与恢复记录<ChevronRight size={15}/></button>}
  </div>;
}

export function ActivityLog({ data, onOpenJob }) {
  const [query, setQuery] = useState("");
  const rows = recentJobs(data.snapshot?.jobs || []).filter(row => row.email?.toLowerCase().includes(query.trim().toLowerCase()));
  return <Card className="ws-card ws-latest">
    <div className="ws-panel-title"><h2><FileClock size={18}/>任务日志</h2>
      <div className="wb-search"><Search/><Input placeholder="搜索账号邮箱" aria-label="搜索日志账号" value={query} onChange={e => setQuery(e.target.value)}/></div>
    </div>
    {rows.length ? <JobList jobs={rows} logs onOpenJob={onOpenJob}/> : <Empty>{data.snapshot ? "暂无匹配的任务" : "正在读取任务…"}</Empty>}
  </Card>;
}

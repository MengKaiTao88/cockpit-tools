import React, { useEffect, useRef, useState } from "react";
import {
  Activity, Bell, ChevronDown, ChevronRight, ChevronsUpDown, FileClock, KeyRound,
  LayoutDashboard, ListChecks, Menu, MessageSquareText, Monitor, PanelLeft, RefreshCw,
  Search, Settings2, ShieldCheck, UserRound, Users,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "./components/ui/sheet";
import { displayTime, recentJobs, taskName, overviewMetrics } from "./workspace-model.mjs";

const groups = [
  ["工作台", [["overview", "运行概览", LayoutDashboard], ["accounts", "账号仓库", Users],
    ["tasks", "登录任务", ListChecks], ["sms", "接码管理", MessageSquareText]]],
  ["监控", [["quality", "智商检测", ShieldCheck], ["patrol", "掉线巡检", Activity], ["logs", "运行日志", FileClock]]],
  ["工具", [["totp", "本地 2FA 工具", KeyRound], ["settings", "连接与安全", Settings2]]],
];
const pages = groups.flatMap(([, items]) => items);
const labels = Object.fromEntries(pages.map(([id, label]) => [id, label]));
const modules = [["login", "账号登录", Users], ...groups[1][1].slice(0, 2)];

function Brand() {
  return <div className="ws-brand">
    <svg width="38" height="38" viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="12" fill="currentColor" />
      <path fill="white" d="M20 6.6 32 13.6v5.9l-12-7-7 4v7.3l7 4.1L32 21v5.7L20 33.6 8 26.7V13.5zM20 16 26.8 20 20 24 16.5 22V18z"/>
    </svg>Cockpit
  </div>;
}

export function WorkspaceNav({ page, data, onNavigate, mobile = false }) {
  const { attention } = overviewMetrics(data.snapshot, data.status);
  const counts = { accounts: data.snapshot?.jobs?.length, tasks: attention.length || undefined };
  return <aside className={"ws-rail" + (mobile ? " ws-rail-mobile" : "")}>
    <Brand />
    <nav aria-label="工作区导航" className="wb-module-nav ws-links">
      {groups.map(([heading, items]) => <div className="ws-nav-group" key={heading}>
        <p>{heading}</p>
        {items.map(([id, label, Icon]) =>
          <button key={id} type="button" title={label} aria-label={label}
            aria-current={page === id ? "page" : undefined}
            data-count={counts[id]} data-destination={id} onClick={() => onNavigate(id)}>
            <Icon size={18} /><span>{label}</span>
          </button>)}
      </div>)}
    </nav>
    <button className="ws-connection" title="本地工作区 · 连接与安全" onClick={() => onNavigate("settings")}>
      <Monitor size={18} /><span>本地工作区</span><ChevronsUpDown size={15} />
      <small><i className={"wb-dot" + (data.status?.connected ? " online" : "")} />
        {data.status?.connected ? "Cockpit 已连接" : data.status ? "Cockpit 未连接" : "等待连接"}
      </small>
    </button>
  </aside>;
}

function WorkspaceSearch({ jobs, onClose, onOpenJob, onNavigate }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const links = term ? pages.filter(([, label]) => label.toLowerCase().includes(term)) : [];
  const results = recentJobs(jobs).filter(job =>
    [job.email, taskName(job)].some(text => text?.toLowerCase().includes(term))).slice(0, 12);
  function choose(item) {
    onClose();
    if (Array.isArray(item)) onNavigate(item[0]);
    else onOpenJob(item);
  }
  return <DialogContent className="ws-search-dialog">
    <DialogHeader><DialogTitle>搜索账号或任务</DialogTitle>
      <DialogDescription className="sr-only">输入邮箱、任务类型或页面名称，回车打开第一条结果。</DialogDescription>
    </DialogHeader>
    <div className="wb-search"><Search /><input type="search" aria-label="搜索账号或任务" autoFocus
      value={query} placeholder="输入邮箱、任务类型或页面名称" onChange={e => setQuery(e.target.value)}
      onKeyDown={e => {
        const first = links[0] || results[0];
        if (e.key === "Enter" && !e.nativeEvent.isComposing && first) choose(first);
      }} /></div>
    <div className="ws-results">
      {links.map(item => { const [id, label, Icon] = item; return <button key={id} onClick={() => choose(item)}>
        <Icon size={16}/><span>{label}</span><ChevronRight size={15}/></button>; })}
      {results.map(job => <button key={job.id} onClick={() => choose(job)}>
        <Users size={16}/><span>{job.email}</span><small>{taskName(job)}</small><ChevronRight size={15}/></button>)}
      {!results.length && !links.length && <p className="wb-empty">没有匹配的账号或任务</p>}
    </div>
  </DialogContent>;
}

export function WorkbenchShell({ section, loginTab, onNavigate, data, onOpenJob, onAttention, children }) {
  const [compact, setCompact] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const picker = useRef(null);
  const page = section === "login" ? loginTab : section;
  const { attention } = overviewMetrics(data.snapshot, data.status);
  const pending = attention.length;
  useEffect(() => {
    function closeOutside(event) {
      if (picker.current && !picker.current.contains(event.target)) picker.current.open = false;
    }
    function keys(event) {
      if (event.key === "Escape" && picker.current?.open) {
        picker.current.open = false;
        picker.current.querySelector("summary").focus();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" &&
          !document.querySelector('[role="dialog"]')) {
        event.preventDefault();
        setSearchOpen(true);
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", keys);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", keys);
    };
  }, []);
  useEffect(() => { document.documentElement.scrollTop = 0; }, [page]);
  return <div className={"workbench ws-shell" + (page==="quality"?" ws-pelican":"") + (compact ? " ws-compact" : "")}>
    <header className="ws-top">
      <button className="ws-desktop-toggle ws-icon" aria-label={compact ? "展开侧栏" : "收起侧栏"}
        aria-expanded={!compact} onClick={() => setCompact(!compact)}><PanelLeft size={19}/></button>
      <button className="ws-mobile-toggle ws-icon" aria-label="打开导航" onClick={() => setMobileOpen(true)}><Menu size={20}/></button>
      <i className="ws-separator" />
      <details className="ws-modules" ref={picker}>
        <summary title="切换模块">{section === "login" ? "账号登录" : "监控"}<ChevronRight size={14} /></summary>
        <nav aria-label="主要导航">{modules.map(([id, label, Icon]) =>
          <button key={id} aria-current={section === id ? "true" : undefined} onClick={() => {
            picker.current.open = false;
            onNavigate(id === "login" ? "overview" : id);
          }}><Icon size={16} /><span>{label}</span></button>)}</nav>
      </details>
      <strong>{labels[page]}</strong>
      <Brand />
      <button className="ws-finder" type="button" aria-label="搜索账号或任务" aria-keyshortcuts="Control+k Meta+k"
        onClick={() => setSearchOpen(true)}><Search size={16}/><span>搜索账号或任务</span><kbd>Ctrl K</kbd></button>
      <button className="ws-icon ws-bell" aria-label={"待处理任务 " + pending + " 项"} title={"待处理任务 " + pending + " 项"}
        onClick={onAttention}><Bell size={19} />{pending > 0 && <i />}</button>
      <i className="ws-separator" />
      <DropdownMenu><DropdownMenuTrigger asChild><button className="ws-profile" aria-label="本地工作区菜单">
        <span><UserRound size={18} /></span><ChevronDown size={14} /></button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => onNavigate("accounts")}><Users />账号仓库</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onNavigate("settings")}><Settings2 />连接与安全</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
    <main className="wb-main">{children}
      <footer className="wb-footer"><span>本机 Cockpit · 账号授权与自动恢复</span>
        <a href="https://github.com/monanxiao/sub2api-plugin" target="_blank" rel="noreferrer">界面参考项目（LGPL-3.0）</a></footer>
    </main>
    <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
      <SheetContent side="left" className="ws-drawer">
        <SheetTitle className="sr-only">工作区导航</SheetTitle><SheetDescription className="sr-only">切换工作台、监控和工具</SheetDescription>
        <WorkspaceNav page={page} data={data} mobile onNavigate={id => { setMobileOpen(false); onNavigate(id); }} />
      </SheetContent>
    </Sheet>
    <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
      <WorkspaceSearch jobs={data.snapshot?.jobs || []} onOpenJob={onOpenJob} onNavigate={onNavigate} onClose={() => setSearchOpen(false)} />
    </Dialog>
  </div>;
}

export function PageHeader({ section, children, data }) {
  const snapshot = data.snapshot;
  return <header className="wb-page-head">
    <h1>{section === "overview" && <span className="sr-only">账号登录 · </span>}{labels[section]}</h1>
    <div className="wb-head-actions">
      {section === "overview" && <button className="ws-sync" onClick={data.reload} title="刷新工作台" aria-label="刷新工作台">
        <RefreshCw size={14}/>{snapshot ? displayTime(snapshot.updatedAt, false) + (snapshot.stale ? " 上次更新" : " 更新") : "刷新"}
      </button>}{children}
    </div>
  </header>;
}

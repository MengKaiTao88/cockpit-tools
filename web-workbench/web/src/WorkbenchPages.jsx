import React from "react";
import { PageHeader, WorkspaceNav } from "./WorkspaceShell";
import { Overview, ActivityLog, AccountAvatar } from "./Dashboard";
import { AccountGroupFilter, AccountPreview } from "./AccountPreview";
import PatrolModule from "./PatrolModule";
import LocalTotp from "./LocalTotp";
import { Plus, Filter, Download, ChevronRight, MoreHorizontal, Ban, Search, Clock3, FileText } from "lucide-react";
import { Button } from "./components/ui/button";
import { Card, CardContent } from "./components/ui/card";
import { Input } from "./components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./components/ui/tabs";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "./components/ui/dropdown-menu";
import { PoolMembers, PoolConnection, SmsManagement, SettingsPage, Tone, Empty, jobLabel, jobTone, date } from "./Workbench";
import CockpitQuality from "./CockpitQuality";
import PelicanQuality from "./PelicanQuality";
import { taskName } from "./workspace-model.mjs";
import { taskCategory } from "../../src/console-workspace.mjs";

export default function WorkbenchPages({ section: module, loginTab, data, stats, token, features, list, pagination, jobs, selectedCount,
  search, onSearch, taskView, onTaskView, accountTab, onAccountTab, links, previewJob, previewExplicit, onClosePreview, emailFilter, onGroupFilter, onShowTasks,
  onOpenJob, onNavigate, onNewTask, onExport, onFilter, filterCount, onClearFilter, onSecurity,
  onStopAll, batchAction, activeSms, smsDefinitions, onSmsSettings, onMailSettings,
  mailSummary, proxy, onProxyChange }) {
  const all = data.snapshot?.jobs || [];
  const section = module === "login" ? loginTab : module;
  const nav = <WorkspaceNav page={section} data={data} onNavigate={onNavigate}/>;
  const openPool = () => { onAccountTab(features.cockpitPool ? "pool" : "local"); onNavigate("accounts"); };
  return <>
    {module !== "login" && nav}
    {module!=="quality"&&<PageHeader section={section} data={data}>
      {section === "accounts" && <>
        <Button variant="outline" onClick={onExport} disabled={!token || !all.length}><Download />导出{selectedCount > 0 ? "所选" : ""}</Button>
      </>}
      {["overview", "accounts", "tasks"].includes(section) && <Button onClick={onNewTask} disabled={!token}><Plus />登录账号</Button>}
      {section === "tasks" && features.cancelAll && <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="更多任务操作"><MoreHorizontal /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
        <DropdownMenuItem variant="destructive" disabled={!(stats.active || stats.queued) || Boolean(batchAction)} onSelect={onStopAll}><Ban />停止全部运行任务</DropdownMenuItem>
      </DropdownMenuContent></DropdownMenu>}
    </PageHeader>}
    <div hidden={module !== "login"}>
      <div className="wb-module ws-login">
        {module === "login" && nav}
        <div className="wb-module-body">
    {section === "overview" && <Overview data={data} onOpenJob={onOpenJob} onNavigate={onNavigate} onPool={openPool}
      onAttention={() => onShowTasks("attention")} onAllTasks={() => onShowTasks("all")}/>}
    {section === "logs" && <ActivityLog data={data} onOpenJob={onOpenJob}/>}
    {section === "accounts" && <div className="wb-stack">
      <div className={"ws-accounts" + (accountTab === "local" && previewJob ? " ws-split" : "")}>
        <Tabs value={accountTab} onValueChange={onAccountTab} className="ws-account-table">
          <TabsList className="wb-page-tabs ws-account-tabs">
            <TabsTrigger value="local" data-count={data.snapshot ? all.length : undefined}>本机账号</TabsTrigger>
            {features.cockpitPool && <TabsTrigger value="pool">Cockpit 成员</TabsTrigger>}
          </TabsList>
          <TabsContent value="local">
            <div className="wb-list-toolbar ws-account-tools">
              <div className="wb-search"><Search /><Input value={search} onChange={e => onSearch(e.target.value)} placeholder="搜索账号邮箱" aria-label="搜索本机账号" /></div>
              <AccountGroupFilter data={data} links={links} emails={emailFilter} onFilter={onGroupFilter}/>
              <Button variant="outline" onClick={onFilter} disabled={!token}><Filter />{filterCount ? "筛选 " + filterCount : "筛选"}</Button>
              {filterCount > 0 && <Button variant="ghost" size="sm" onClick={onClearFilter}>清除筛选</Button>}
            </div>
            {list}
          </TabsContent>
          <TabsContent value="pool">{features.cockpitPool && <PoolConnection data={data} />}<PoolMembers data={data} onOpenJob={onOpenJob} /></TabsContent>
        </Tabs>
        {accountTab === "local" && <AccountPreview job={previewJob} explicit={previewExplicit} data={data} links={links}
          onClose={onClosePreview} onOpenJob={onOpenJob} />}
      </div>
      {features.cockpitPool && accountTab === "local" && <PoolConnection data={data} />}
    </div>}
    {section === "tasks" && <>
      <div className="wb-list-toolbar"><Tabs value={taskView} onValueChange={onTaskView}><TabsList className="wb-page-tabs"><TabsTrigger value="all">全部任务</TabsTrigger><TabsTrigger value="running">进行中</TabsTrigger><TabsTrigger value="attention">需处理</TabsTrigger><TabsTrigger value="history">历史记录</TabsTrigger></TabsList></Tabs><div className="wb-search"><Search /><Input value={search} onChange={e => onSearch(e.target.value)} placeholder="搜索登录任务…" aria-label="搜索登录任务" /></div></div>
      {filterCount > 0 && <div className="wb-filter-note">已按邮箱列表筛选<Button variant="ghost" size="sm" onClick={onClearFilter}>清除筛选</Button></div>}
      <div className="wb-stack">{jobs.length ? jobs.map(job => <Card key={job.id} className="wb-task-card"><CardContent>
        <div className="wb-record-head"><div className="wb-inline"><AccountAvatar email={job.email}/><div><strong>{job.email}</strong><small>{taskName(job)}</small></div></div><Tone tone={jobTone(job)}>{jobLabel(job)}</Tone></div>
        {job.progress && <div className="wb-progress-block"><div className="wb-progress-track"><span style={{ width: Math.max(0, Math.min(100, Number(job.progress.percent) || 0)) + "%" }} /></div><div><span>{job.progress.label || job.prompt}</span><strong>{Number(job.progress.percent) || 0}%</strong></div></div>}
        <div className="wb-task-meta"><span><Clock3 size={13} />{date(job.lastOperationAt || job.createdAt)}</span><span>第 {job.attempt || 1} 次登录</span>{job.smsAutomationAttempts > 0 && <span>第 {job.smsAutomationAttempts} 次取号</span>}</div>
        <div className="wb-record-footer"><p className={job.lastError ? "wb-error wb-task-prompt" : "wb-muted wb-task-prompt"}>{job.verificationIssue?.message || job.prompt || jobLabel(job)}</p><div className="wb-inline"><Button variant={taskCategory(job) === "attention" ? "default" : "outline"} size="sm" onClick={() => onOpenJob(job)}>{taskCategory(job) === "attention" ? "处理验证" : "查看详情"}<ChevronRight /></Button><Button variant="ghost" size="icon" aria-label={"查看 " + job.email + " 的日志"} onClick={() => onOpenJob(job, "logs")}><FileText /></Button></div></div>
      </CardContent></Card>) : <Card><Empty>没有匹配的登录任务</Empty></Card>}</div>
    </>}
    {section === "sms" && <SmsManagement data={data} onOpenJob={onOpenJob} onConfigure={onSmsSettings} />}
    {section === "settings" && <SettingsPage activeSms={activeSms} token={token} definitions={smsDefinitions}
      mailSummary={mailSummary} proxy={proxy} onProxyChange={onProxyChange} onSms={onSmsSettings} onMail={onMailSettings}
      onSecurity={onSecurity} pool={data.status} defaultNetworkLabel={features.defaultNetworkLabel} />}
    {section === "tasks" && pagination}
    {section === "totp" && <LocalTotp />}
        </div>
      </div>
    </div>
    <div hidden={module!=="quality"}>{data.status?.qualityMonitor&&!data.status.qualityMonitor.inspection&&data.status.helperConnected?<CockpitQuality data={data} onOpenJob={onOpenJob}/>:module==="quality"&&<PelicanQuality data={data} onOpenJob={onOpenJob}/>}</div>
    <div hidden={module!=="patrol"}><PatrolModule data={data} onOpenJob={onOpenJob} /></div>
  </>;
}

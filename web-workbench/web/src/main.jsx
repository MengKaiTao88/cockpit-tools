import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Filter,
  Globe2,
  KeyRound,
  ListPlus,
  LoaderCircle,
  LogIn,
  Mail,
  MailCheck,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Settings2,
  ShieldCheck,
  Smartphone,
  PhoneIncoming,
  Trash2,
  X,
} from "lucide-react";
import "./ui.css";
import "./styles.css";
import "./workbench.css";
import "./workspace.css";
import "./pelican.css";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./components/ui/tabs";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "./components/ui/sheet";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "./components/ui/dropdown-menu";
import { MoreHorizontal } from "lucide-react";
import { Tone, jobLabel, jobTone, date } from "./Workbench";
import { WorkbenchShell } from "./WorkspaceShell";
import { AccountAvatar } from "./Dashboard";
import { accountIndex, displayTime, latestTime, routeFor } from "./workspace-model.mjs";
import WorkbenchPages from "./WorkbenchPages";
import CurrentCredentials from "./CurrentCredentials";
import { AccountExportDialog, JobAssociation } from "./WorkbenchDialogs";
import { useWorkbench } from "./useWorkbench";
import AccountSecurity from "./AccountSecurity.jsx";
import LoginSecurityPolicy from "./LoginSecurityPolicy.jsx";
import VerificationNotice, { useVerificationDiagnostics } from "./VerificationNotice.jsx";
import SmsConnectionCheck from "./SmsConnectionCheck.jsx";
import { parseOrderImport } from "../../src/order-import.mjs";

const POLL_INTERVAL_MS = 900;
const INPUT_STATUSES = ["password", "email_otp", "mfa_otp", "totp_setup_otp", "phone", "phone_otp"];
const LUBAN_API_KEY_STORAGE_KEY = "chatgpt-onboarding.luban-api-key";
const LUBAN_SERVICE_ID_STORAGE_KEY = "chatgpt-onboarding.luban-service-id";
const SMS_PROVIDER_SETTINGS_KEY = "chatgpt-onboarding.sms-provider-settings-v1";
const MAIL_REQUEST_SETTINGS_KEY = "chatgpt-onboarding.mail-request-settings-v1";
const ACCOUNT_PROXY_STORAGE_KEY = "chatgpt-onboarding.account-proxy-v1";
const SMS_PROVIDER_EXTERNAL_LINKS = {
  luban: {
    href: "https://lubansms.com/",
    label: "点击获取 API 密钥",
  },
  smsbower: {
    href: "https://smsbower.app/cabinet/profile",
    label: "点击获取 API 密钥",
  },
};
const REGION_NAMES = typeof Intl.DisplayNames === "function"
  ? new Intl.DisplayNames(["zh-CN"], { type: "region" })
  : null;

function App() {
  const [{ section, tab: loginTab }, setRoute] = useState(() => routeFor(window.location.hash));
  const [previewId, setPreviewId] = useState(undefined);
  const [taskView, setTaskView] = useState("all");
  const [accountTab, setAccountTab] = useState("local");
  const [exportOpen, setExportOpen] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [jobSearch, setJobSearch] = useState("");
  const [detailJobId, setDetailJobId] = useState(null);
  const [detailJob, setDetailJob] = useState(null);
  const [detailTab, setDetailTab] = useState("overview");
  const [detailError, setDetailError] = useState("");
  const [token, setToken] = useState("");
  const [features, setFeatures] = useState({});
  const [jobs, setJobs] = useState([]);
  const [attentionJobs, setAttentionJobs] = useState([]);
  const [focusJobId, setFocusJobId] = useState(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchText, setBatchText] = useState("");
  const [loginSecurityPolicy, setLoginSecurityPolicy] = useState("inherit");
  const [batchReloginSecurityPolicy, setBatchReloginSecurityPolicy] = useState("");
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchError, setBatchError] = useState("");
  const [batchResult, setBatchResult] = useState(null);
  const batchPreview = useMemo(() => {
    try {
      const parsed = parseOrderImport(batchText);
      return { count: parsed.isOrder ? parsed.records.length : countBatchLines(batchText), isOrder: parsed.isOrder, error: "" };
    } catch (error) { return { count: 0, isOrder: true, error: error.message }; }
  }, [batchText]);
  const [securityOpen, setSecurityOpen] = useState(() => new URLSearchParams(window.location.search).get("security") === "1");
  const [securityJobId, setSecurityJobId] = useState(() => new URLSearchParams(window.location.search).get("job"));
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterText, setFilterText] = useState("");
  const [filterError, setFilterError] = useState("");
  const [emailFilter, setEmailFilter] = useState([]);
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState("");
  const [expandedJobId, setExpandedJobId] = useState(null);
  const [selectedJobIds, setSelectedJobIds] = useState(() => new Set());
  const [jobSelectionIndex, setJobSelectionIndex] = useState([]);
  const [batchAction, setBatchAction] = useState("");
  const [deletingJobIds, setDeletingJobIds] = useState(() => new Set());
  const [jobsRefreshKey, setJobsRefreshKey] = useState(0);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
  const [stats, setStats] = useState({ active: 0, queued: 0, completed: 0 });
  const [smsSettings, setSmsSettings] = useState(readSmsProviderSettings);
  const [smsSettingsOpen, setSmsSettingsOpen] = useState(false);
  const [smsSettingsDraft, setSmsSettingsDraft] = useState(readSmsProviderSettings);
  const [smsSettingsError, setSmsSettingsError] = useState("");
  const [smsNumberOptions, setSmsNumberOptions] = useState([]);
  const [smsOptionsLoading, setSmsOptionsLoading] = useState(false);
  const [mailRequestSettings, setMailRequestSettings] = useState(readMailRequestSettings);
  const [mailRequestSettingsDraft, setMailRequestSettingsDraft] = useState(readMailRequestSettings);
  const [mailRequestSettingsOpen, setMailRequestSettingsOpen] = useState(false);
  const [mailRequestSettingsError, setMailRequestSettingsError] = useState("");
  const [mailRequestSettingsSaving, setMailRequestSettingsSaving] = useState(false);
  const [uploadNotice, setUploadNotice] = useState("");
  const [accountProxyUrl, setAccountProxyUrl] = useState(() => readLocalTextSetting(ACCOUNT_PROXY_STORAGE_KEY));
  const workbench = useWorkbench(token, Boolean(features.cockpitPool), section);
  const jobView = section === "login" && loginTab === "tasks" ? taskView : "all";
  function changeRoute(hash) {
    setRoute(routeFor(hash));
    setPage(1);
    setPreviewId(undefined);
  }
  function navigate(next) {
    const hash = "#" + (next === "overview" ? "login" : next);
    changeRoute(hash);
    if (window.location.hash !== hash) window.history.pushState(null, "", hash);
  }
  function showTasks(view) {
    setTaskView(view);
    setSearchInput("");
    setJobSearch("");
    setEmailFilter([]);
    navigate("tasks");
  }
  function openJob(job, tab = "overview") {
    setDetailJob(job); setDetailJobId(job.id); setDetailTab(tab); setDetailError("");
  }
  useEffect(() => {
    const changed = () => changeRoute(window.location.hash);
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => { setJobSearch(searchInput.trim()); setPage(1); }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);
  useEffect(() => {
    if (!token || !detailJobId) return;
    const controller = new AbortController(); let timer;
    async function load() {
      try {
        const value = await apiFetch(token, "/api/jobs/" + detailJobId, { signal: controller.signal });
        if (!controller.signal.aborted) { setDetailJob(value.job); setDetailError(""); }
      } catch (failure) { if (!controller.signal.aborted) setDetailError(failure.message); }
      finally { if (!controller.signal.aborted) timer = window.setTimeout(load, POLL_INTERVAL_MS); }
    }
    void load(); return () => { controller.abort(); window.clearTimeout(timer); };
  }, [token, detailJobId]);

  useEffect(() => writeLocalJson(SMS_PROVIDER_SETTINGS_KEY, smsSettings), [smsSettings]);
  useEffect(() => writeLocalJson(MAIL_REQUEST_SETTINGS_KEY, mailRequestSettings), [mailRequestSettings]);
  useEffect(() => writeLocalTextSetting(ACCOUNT_PROXY_STORAGE_KEY, accountProxyUrl.trim()), [accountProxyUrl]);

  useEffect(() => {
    let stopped = false,timer,seenToken=null;
    const controller=new AbortController();
    async function connect(){
      try{
        const data=await fetch("/api/bootstrap",{cache:"no-store",signal:controller.signal}).then(readResponse);
        if(!stopped&&typeof data.token==="string"&&data.token&&data.token!==seenToken){
          seenToken=data.token;setToken(data.token);setFeatures(data.features||{});
          setError(current=>/自动接码配置同步失败|Invalid console token/.test(current)?"":current);
        }
      }catch(requestError){if(!stopped&&!seenToken)setError(requestError.message);}
      finally{if(!stopped)timer=window.setTimeout(connect,5000);}
    }
    void connect();
    return () => {
      stopped = true;controller.abort();window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    void apiFetch(token, "/api/mail-request-config", {
      method: "POST",
      body: JSON.stringify({ config: buildMailRequestConfig(mailRequestSettings) }),
    }).catch((requestError) => setError(requestError.message));
  }, [token]);

  useEffect(() => {
    if (!token) return undefined;
    let stopped = false;
    let timer;
    const poll = async () => {
      try {
        const data = emailFilter.length
          ? await apiFetch(token, "/api/jobs/query", {
              method: "POST",
              body: JSON.stringify({ page, emails: emailFilter, view: jobView, search: jobSearch }),
            })
          : await apiFetch(token, `/api/jobs?page=${page}&view=${jobView}&search=${encodeURIComponent(jobSearch)}`);
        if (!stopped) {
          setJobs(data.jobs);
          setAttentionJobs(data.attention || data.jobs.filter((job) => INPUT_STATUSES.includes(job.status)));
          setJobSelectionIndex(data.selection || data.jobs);
          setPagination(data.pagination || { page, pageSize: 20, total: data.jobs.length, totalPages: 1 });
          setStats(data.stats || { active: 0, queued: 0, completed: 0 });
          if (data.pagination?.page && data.pagination.page !== page) setPage(data.pagination.page);
          setPollError("");
        }
      } catch (requestError) {
        if (!stopped) setPollError(requestError.message);
      } finally {
        if (!stopped) timer = window.setTimeout(poll, POLL_INTERVAL_MS);
      }
    };
    poll();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [token, page, emailFilter, jobsRefreshKey, jobView, jobSearch]);

  useEffect(() => {
    document.title = attentionJobs.length
      ? `（${attentionJobs.length} 条待处理）ChatGPT 账号授权控制台`
      : "ChatGPT 账号授权控制台";
  }, [attentionJobs.length]);

  useEffect(() => {
    if (!focusJobId) return;
    const row = document.getElementById(`job-${focusJobId}`);
    if (!row) return;
    row.scrollIntoView({ block: "center", behavior: "smooth" });
    row.querySelector(".inline-entry input")?.focus({ preventScroll: true });
    setFocusJobId(null);
  }, [jobs, focusJobId]);



  const pageJobIds = useMemo(() => jobs.map((job) => job.id), [jobs]);
  const { displayedJobs, displayedAttention } = useVerificationDiagnostics(token, jobs, attentionJobs);
  const smsProviderDefinitions = Array.isArray(features.smsProviders) ? features.smsProviders : [];
  const activeSmsProvider = useMemo(
    () => resolveSmsProvider(smsProviderDefinitions, smsSettings),
    [smsProviderDefinitions, smsSettings],
  );
  const draftSmsProvider = useMemo(
    () => resolveSmsProvider(smsProviderDefinitions, smsSettingsDraft),
    [smsProviderDefinitions, smsSettingsDraft],
  );
  const automaticSmsPayload = JSON.stringify({
    enabled: activeSmsProvider.id === "smsbazaar" && activeSmsProvider.ready,
    config: activeSmsProvider.id === "smsbazaar" && activeSmsProvider.ready ? activeSmsProvider.config : undefined,
  });
  useEffect(() => {
    if (!token || !smsProviderDefinitions.length) return;
    let canceled = false;
    apiFetch(token, "/api/sms-automation", { method: "POST", body: automaticSmsPayload })
      .catch(error => { if (!canceled) setError(`自动接码配置同步失败：${error.message}`); });
    return () => { canceled = true; };
  }, [token, automaticSmsPayload, smsProviderDefinitions.length]);
  const selectedJobs = useMemo(
    () => jobSelectionIndex.filter((job) => selectedJobIds.has(job.id)),
    [jobSelectionIndex, selectedJobIds],
  );
  const downloadableSelectedCount = selectedJobs.filter((job) => job.canDownload).length;
  const allPageSelected = pageJobIds.length > 0 && pageJobIds.every((id) => selectedJobIds.has(id));
  const canDownloadSelected = selectedJobs.length > 0 && selectedJobs.length === selectedJobIds.size
    && downloadableSelectedCount > 0;
  const canReauthorizeSelected = selectedJobs.length > 0 && selectedJobs.length === selectedJobIds.size
    && selectedJobs.every((job) => job.canRegenerate || job.canRetry);
  const forceReloginSelectedCount = selectedJobs.filter((job) => job.canForceRelogin).length;
  const canForceReloginSelected = selectedJobs.length > 0 && selectedJobs.length === selectedJobIds.size
    && forceReloginSelectedCount > 0;
  const canUploadSelected = selectedJobs.length > 0 && downloadableSelectedCount > 0;
  const totpSetupSelectedCount = selectedJobs.filter((job) => job.canSetupTotp).length;
  const canSetupTotpSelected = selectedJobs.length > 0 && selectedJobs.length === selectedJobIds.size
    && totpSetupSelectedCount > 0;
  const passwordAddSelectedCount = selectedJobs.filter((job) => job.canAddPassword).length;
  const canAddPasswordSelected = selectedJobs.length > 0 && selectedJobs.length === selectedJobIds.size
    && passwordAddSelectedCount > 0;

  function openSmsSettings() {
    const draft = withSmsProviderDefaults(smsProviderDefinitions, smsSettings);
    setSmsSettingsDraft(draft);
    setSmsSettingsError("");
    setSmsSettingsOpen(true);
  }

  function openMailRequestSettings() {
    setMailRequestSettingsDraft({ ...mailRequestSettings });
    setMailRequestSettingsError("");
    setMailRequestSettingsOpen(true);
  }

  async function saveMailRequestSettings(event) {
    event.preventDefault();
    let config;
    try {
      config = buildMailRequestConfig(mailRequestSettingsDraft);
    } catch (requestError) {
      setMailRequestSettingsError(requestError.message);
      return;
    }
    setMailRequestSettingsSaving(true);
    setMailRequestSettingsError("");
    try {
      await apiFetch(token, "/api/mail-request-config", {
        method: "POST",
        body: JSON.stringify({ config }),
      });
      setMailRequestSettings(normalizeMailRequestSettings(mailRequestSettingsDraft));
      setMailRequestSettingsOpen(false);
    } catch (requestError) {
      setMailRequestSettingsError(requestError.message);
    } finally {
      setMailRequestSettingsSaving(false);
    }
  }

  async function uploadSelected(ids) {
    if (batchAction) return;
    setBatchAction("upload"); setUploadNotice("");
    try {
      const data = await apiFetch(token, "/api/cockpit/import", { method: "POST", body: JSON.stringify({ ids }) });
      setUploadNotice(`Cockpit Codex 池已确认 ${data.pooled || 0} 个账号${data.pending ? `，${data.pending} 个正在等待 Cockpit 确认` : ""}${data.skipped ? `，跳过未完成任务 ${data.skipped} 个` : ""}`);
      setSelectedJobIds(new Set()); setError("");
    } catch (requestError) { setError(requestError.message); }
    finally { setBatchAction(""); }
  }

  async function loadSmsNumberOptions(settings = smsSettingsDraft) {
    const resolved = resolveSmsProvider(smsProviderDefinitions, settings);
    if (!resolved.definition?.optionsEndpoint) return;
    if (!String(resolved.config.apiKey || "").trim()) {
      setSmsSettingsError("请先填写 API Key");
      return;
    }
    setSmsOptionsLoading(true);
    setSmsSettingsError("");
    try {
      const data = await apiFetch(token, resolved.definition.optionsEndpoint, {
        method: "POST",
        body: JSON.stringify({ config: resolved.config }),
      });
      const options = Array.isArray(data.options) ? data.options : [];
      setSmsNumberOptions(options);
      const current = resolved.config.maxPrice
        ? options.find((option) => option.country === resolved.config.country) || options[0]
        : options[0];
      if (!current) throw new Error("当前没有可购买的国家号码");
      updateSmsProviderConfig(resolved.id, {
        country: current.country,
        maxPrice: String(current.price),
        countryLabel: formatSmsCountryName(current),
      });
    } catch (requestError) {
      setSmsNumberOptions([]);
      setSmsSettingsError(requestError.message);
    } finally {
      setSmsOptionsLoading(false);
    }
  }

  function updateSmsProviderConfig(providerId, values) {
    setSmsSettingsDraft((current) => ({
      ...current,
      configs: {
        ...(current.configs || {}),
        [providerId]: {
          ...(current.configs?.[providerId] || {}),
          ...values,
        },
      },
    }));
  }

  function saveSmsSettings(event) {
    event.preventDefault();
    const resolved = resolveSmsProvider(smsProviderDefinitions, smsSettingsDraft);
    if (!resolved.definition) {
      setSmsSettingsError("请选择接码平台");
      return;
    }
    const missing = resolved.definition.fields.find((field) => (
      field.required !== false && !String(resolved.config[field.key] || "").trim()
    ));
    if (missing) {
      setSmsSettingsError(`请填写${missing.label}`);
      return;
    }
    if (resolved.id === "smsbazaar" && !resolved.definition.fields.some((field) => field.type === "password" && String(resolved.config[field.key] || "").trim())) {
      setSmsSettingsError("请至少填写一个平台的 API Key");
      return;
    }
    if (resolved.id === "smsbazaar" && String(resolved.config.countryPriority || "TH").toUpperCase().split(/[\s,，;；]+/).filter(Boolean).some((iso) => !/^[A-Z]{2}$/.test(iso))) {
      setSmsSettingsError("优先国家请填写 ISO2 代码，例如 TH,MY,JP");
      return;
    }
    if (resolved.id === "custom") {
      const customEntries = inspectCustomSmsEntries(resolved.config.entries);
      if (customEntries.error) {
        setSmsSettingsError(customEntries.error);
        return;
      }
    }
    setSmsSettings(withSmsProviderDefaults(smsProviderDefinitions, smsSettingsDraft));
    setSmsSettingsOpen(false);
    setSmsSettingsError("");
  }

  useEffect(() => {
    const valid = new Set(jobSelectionIndex.map((job) => job.id));
    setSelectedJobIds((current) => {
      const next = new Set([...current].filter((id) => valid.has(id)));
      if (next.size === current.size && [...next].every((id) => current.has(id))) return current;
      return next;
    });
  }, [jobSelectionIndex]);

  useEffect(() => {
    setExpandedJobId(null);
  }, [page]);

  async function createBatch(event) {
    event.preventDefault();
    if (!features.loginSecurityPolicy) { setBatchError("后台正在更新登录选项，请稍候再试"); return; }
    if (!batchText.trim() || batchBusy) return;
    setBatchBusy(true);
    try {
      const data = await apiFetch(token, "/api/jobs/batch", {
        method: "POST",
        body: JSON.stringify({ text: batchText, proxyUrl: accountProxyUrl.trim(), loginSecurityPolicy }),
      });
      const single = data.jobs.length === 1 ? data.jobs[0] : null;
      setBatchResult({
        created: data.created,
        existing: data.updated,
        orderCount: data.orderCount || 0,
        emails: data.jobs.map((job) => job.email),
        single: single && { id: single.id, status: single.status },
      });
      setBatchText("");
      setBatchError("");
      setBatchOpen(false);
      setTaskView("all"); setPage(1); setEmailFilter([]); setSearchInput("");
      navigate("tasks"); workbench.reload();
      setError("");
    } catch (requestError) {
      setBatchError(requestError.message);
    } finally {
      setBatchBusy(false);
    }
  }

  function applyEmailFilter(event) {
    event.preventDefault();
    try {
      showFilteredJobs(parseEmailFilter(filterText));
      setFilterOpen(false);
    } catch (filterParseError) {
      setFilterError(filterParseError.message);
    }
  }

  function showFilteredJobs(emails) {
    setPreviewId(undefined);
    setEmailFilter(emails);
    setFilterText(emails.join("\n"));
    setSelectedJobIds(new Set());
    setExpandedJobId(null);
    setPage(1);
    setFilterError("");
  }

  function clearEmailFilter() {
    showFilteredJobs([]);
  }

  function viewBatchResult() {
    setAccountTab("local");
    showFilteredJobs(batchResult.emails);
    setBatchResult(null);
    navigate("accounts");
  }

  function toggleJobSelection(jobId) {
    setSelectedJobIds((current) => {
      const next = new Set(current);
      if (next.has(jobId)) next.delete(jobId);
      else next.add(jobId);
      return next;
    });
  }

  function toggleAllOnPage() {
    setSelectedJobIds((current) => {
      const next = new Set(current);
      pageJobIds.forEach((id) => {
        if (allPageSelected) next.delete(id);
        else next.add(id);
      });
      return next;
    });
  }

  async function downloadSelected() {
    if (!canDownloadSelected || batchAction) return;
    setBatchAction("download");
    try {
      const response = await fetch("/api/cockpit/export", {
        method: "POST",
        headers: { "content-type": "application/json", "x-console-token": token },
        body: JSON.stringify({ ids: [...selectedJobIds] }),
      });
      if (!response.ok) throw new Error((await response.json()).error || "批量下载失败");
      await saveDownloadResponse(response, `cockpit-codex-${downloadableSelectedCount}-accounts-${localTimestamp()}.zip`);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBatchAction("");
    }
  }

  async function reauthorizeSelected() {
    if (!canReauthorizeSelected || batchAction) return;
    setBatchAction("reauthorize");
    try {
      await apiFetch(token, "/api/jobs/reauthorize-batch", {
        method: "POST",
        body: JSON.stringify({ ids: [...selectedJobIds], proxyUrl: accountProxyUrl.trim(), ...(batchReloginSecurityPolicy ? { loginSecurityPolicy: batchReloginSecurityPolicy } : {}) }),
      });
      setSelectedJobIds(new Set());
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBatchAction("");
    }
  }

  async function setupTotpSelected() {
    if (!canSetupTotpSelected || batchAction) return;
    const skipped = selectedJobIds.size - totpSetupSelectedCount;
    const message = `确定为选中的 ${totpSetupSelectedCount} 个账号设置 2FA 吗？${skipped ? `另有 ${skipped} 个账号不符合条件，将自动跳过。` : ""}`;
    if (!window.confirm(message)) return;
    setBatchAction("setup-2fa");
    try {
      const data = await apiFetch(token, "/api/jobs/setup-2fa-batch", {
        method: "POST",
        body: JSON.stringify({ ids: [...selectedJobIds], proxyUrl: accountProxyUrl.trim() }),
      });
      setUploadNotice(`已开始为 ${data.started} 个账号设置 2FA${data.skipped ? `，跳过 ${data.skipped} 个` : ""}`);
      setSelectedJobIds(new Set());
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBatchAction("");
    }
  }

  async function addPasswordSelected() {
    if (!canAddPasswordSelected || batchAction) return;
    const skipped = selectedJobIds.size - passwordAddSelectedCount;
    const message = `确定为选中的 ${passwordAddSelectedCount} 个无密码账号生成并添加随机强密码吗？${skipped ? `另有 ${skipped} 个账号已有密码或不符合条件，将自动跳过。` : ""}`;
    if (!window.confirm(message)) return;
    setBatchAction("add-password");
    try {
      const data = await apiFetch(token, "/api/jobs/add-password-batch", {
        method: "POST",
        body: JSON.stringify({ ids: [...selectedJobIds], proxyUrl: accountProxyUrl.trim() }),
      });
      setUploadNotice(`已开始为 ${data.started} 个账号添加密码${data.skipped ? `，跳过 ${data.skipped} 个` : ""}`);
      setSelectedJobIds(new Set());
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBatchAction("");
    }
  }

  async function forceReloginSelected() {
    if (!canForceReloginSelected || batchAction) return;
    const skipped = selectedJobIds.size - forceReloginSelectedCount;
    const message = `确定让选中的 ${forceReloginSelectedCount} 个账号跳过刷新令牌，重新登录并授权吗？${skipped ? `另有 ${skipped} 个进行中账号将自动跳过。` : ""}`;
    if (!window.confirm(message)) return;
    setBatchAction("relogin");
    try {
      const data = await apiFetch(token, "/api/jobs/relogin-batch", {
        method: "POST",
        body: JSON.stringify({ ids: [...selectedJobIds], proxyUrl: accountProxyUrl.trim(), ...(batchReloginSecurityPolicy ? { loginSecurityPolicy: batchReloginSecurityPolicy } : {}) }),
      });
      setUploadNotice(`已开始重新登录并授权 ${data.started} 个账号${data.skipped ? `，跳过 ${data.skipped} 个` : ""}`);
      setSelectedJobIds(new Set());
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBatchAction("");
    }
  }

  async function exportSelectedSource() {
    if (!selectedJobIds.size || batchAction) return;
    setBatchAction("source");
    try {
      const response = await fetch("/api/jobs/export-source", {
        method: "POST",
        headers: { "content-type": "application/json", "x-console-token": token },
        body: JSON.stringify({ ids: [...selectedJobIds] }),
      });
      if (!response.ok) throw new Error((await response.json()).error || "原始信息导出失败");
      await saveDownloadResponse(response, `chatgpt-account-source-${selectedJobIds.size}-accounts-${localTimestamp()}.txt`);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBatchAction("");
    }
  }

  async function exportCurrentAccounts(ids) {
    if (!ids.length || batchAction) return;
    setBatchAction("current-info");
    try {
      const response = await fetch("/api/jobs/export-current", {
        method: "POST", headers: { "content-type": "application/json", "x-console-token": token },
        body: JSON.stringify({ ids }),
      });
      if (!response.ok) throw new Error((await response.json()).error || "最新账号信息导出失败");
      await saveDownloadResponse(response, `chatgpt-account-latest-${ids.length}-accounts-${localTimestamp()}.txt`);
      setUploadNotice(`已导出 ${ids.length} 个账号的最新信息：邮箱----密码----当前2FA密钥`);
      setError("");
    } catch (requestError) { setError(requestError.message); }
    finally { setBatchAction(""); }
  }

  async function deleteSelected() {
    await deleteTasks([...selectedJobIds]);
  }

  async function deleteTasks(jobIds, email = "") {
    if (!jobIds.length || batchAction) return;
    const ids = new Set(jobIds);
    const target = email ? email + " 的本地任务" : "选中的 " + ids.size + " 条本地任务";
    if (!window.confirm("确定删除" + target + "吗？\n会停止对应任务，并删除本工具保存的本地授权文件、密码、2FA 密钥和安全会话。已导入 Cockpit 的账号会保留。")) return;
    setBatchAction("delete");
    setDeletingJobIds(ids);
    try {
      await apiFetch(token, "/api/jobs/delete-batch", {
        method: "POST",
        body: JSON.stringify({ ids: [...ids] }),
      });
      setJobs((current) => current.filter((job) => !ids.has(job.id)));
      setAttentionJobs((current) => current.filter((job) => !ids.has(job.id)));
      setJobSelectionIndex((current) => current.filter((job) => !ids.has(job.id)));
      setSelectedJobIds((current) => new Set([...current].filter((id) => !ids.has(id))));
      setExpandedJobId((current) => ids.has(current) ? null : current);
      setDetailJobId((current) => ids.has(current) ? null : current);
      setFocusJobId((current) => ids.has(current) ? null : current);
      setJobsRefreshKey((current) => current + 1);
      setUploadNotice("已删除 " + ids.size + " 条本地任务，Cockpit 中的账号仍然保留。");
      workbench.reload();
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setDeletingJobIds(new Set());
      setBatchAction("");
    }
  }

  async function cancelAllRunningJobs() {
    const runningCount = (stats.active || 0) + (stats.queued || 0);
    if (!runningCount || batchAction) return;
    if (!window.confirm(`确定停止全部 ${runningCount} 条进行中和排队任务吗？`)) return;
    setBatchAction("cancel-all");
    try {
      await apiFetch(token, "/api/jobs/cancel-all", { method: "POST" });
      setSelectedJobIds(new Set());
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBatchAction("");
    }
  }

  async function exportAccounts(ids, format) {
    if (!ids.length || batchAction) return;
    setBatchAction("export");
    try {
      const endpoint = format === "current" ? "/api/jobs/export-current" : format === "source" ? "/api/jobs/export-source" : "/api/cockpit/export";
      const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json", "x-console-token": token }, body: JSON.stringify({ ids }) });
      if (!response.ok) throw new Error((await response.json()).error || "账号导出失败");
      await saveDownloadResponse(response, "cockpit-accounts-" + localTimestamp() + (format === "auth" ? ".json" : ".txt"));
      setExportOpen(false); setUploadNotice("已导出 " + ids.length + " 个账号"); setError("");
    } catch (failure) { setError(failure.message); }
    finally { setBatchAction(""); }
  }
  const links = useMemo(() => accountIndex(workbench), [workbench.status, workbench.details]);
  const previewJob = previewId === null ? null : displayedJobs.find(job => job.id === previewId) || displayedJobs[0];
  useEffect(() => {
    if (previewId && !jobs.some(job => job.id === previewId)) setPreviewId(undefined);
  }, [jobs, previewId]);

  const renderJob = (job, presentation = "row") => (
<JobRow
                    job={job}
                    presentation={presentation}
                    link={links.get(job.id)}
                    previewed={previewJob?.id === job.id}
                    onPreview={() => setPreviewId(job.id)}
                    onOpenDetails={() => openJob(job)}
                    onOpenQualityDetails={() => openJob(job, "quality")}
                    token={token}
                    expanded={expandedJobId === job.id}
                    onToggleLogs={() => openJob(job, "logs")}
                    onError={setError}
                    selected={selectedJobIds.has(job.id)}
                    onToggleSelected={() => toggleJobSelection(job.id)}
                    selectionSupported={Boolean(features.bulkActions)}
                    smsProviderAvailable={smsProviderDefinitions.length > 0}
                    smsProvider={activeSmsProvider}
                    onUpload={() => uploadSelected([job.id])}
                    onExportCurrent={features.currentAccountExport ? () => exportCurrentAccounts([job.id]) : undefined}
                    cockpitUploadAvailable={Boolean(features.cockpitPool)}
                    totpSetupAvailable={Boolean(features.totpSetup)}
                    passwordAddAvailable={Boolean(features.passwordAdd)}
                    forceReloginAvailable={Boolean(features.forceRelogin)}
                    browserLoginAvailable={Boolean(features.browserLogin)}
                    accountProxyUrl={accountProxyUrl}
                    onSecurity={() => { setDetailJobId(null); setSecurityJobId(job.id); setSecurityOpen(true); }}
                    onDelete={features.bulkActions ? () => deleteTasks([job.id], job.email) : undefined}
                    deleting={deletingJobIds.has(job.id)}
                    deleteDisabled={Boolean(batchAction)}
                  />
  );
  const paginationUI = (<>
{features.pagination && pagination.totalPages > 1 && (
          <nav className="pagination" aria-label="任务分页">
            <button type="button" className="icon-button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1} title="上一页">
              <ChevronLeft size={17} />
            </button>
            <span>第 <strong>{pagination.page}</strong> / {pagination.totalPages} 页</span>
            <button type="button" className="icon-button" onClick={() => setPage((current) => Math.min(pagination.totalPages, current + 1))} disabled={page >= pagination.totalPages} title="下一页">
              <ChevronRight size={17} />
            </button>
          </nav>
        )}
  </>);
  const taskList = (<>
{features.bulkActions && selectedJobIds.size > 0 && (
          <div className="selection-toolbar">
            <LoginSecurityPolicy value={batchReloginSecurityPolicy} onChange={setBatchReloginSecurityPolicy} disabled={Boolean(batchAction) || !features.loginSecurityPolicy} allowUnchanged showHint={false} label="批量重新登录的 2FA 处理" />
            <div className="selection-summary">
              <span>当前页 {jobs.length} 条，跨页已选 {selectedJobIds.size} 条，可下载 {downloadableSelectedCount} 条</span>
              <button type="button" className="selection-text-button" onClick={toggleAllOnPage} disabled={allPageSelected || !pageJobIds.length}>
                本页全选
              </button>
              <button type="button" className="selection-text-button" onClick={() => setSelectedJobIds(new Set())} disabled={!selectedJobIds.size}>
                清除选择
              </button>
            </div>
            <div className="bulk-actions">
              {features.cancelAll && (
                <button
                  type="button"
                  className="stop-all-button"
                  onClick={cancelAllRunningJobs}
                  disabled={!(stats.active || stats.queued) || Boolean(batchAction)}
                >
                  {batchAction === "cancel-all" ? <LoaderCircle className="spin" size={16} /> : <Ban size={16} />}
                  停止全部
                </button>
              )}
              <button type="button" className="download-button" onClick={downloadSelected} disabled={!canDownloadSelected || Boolean(batchAction)}>
                {batchAction === "download" ? <LoaderCircle className="spin" size={16} /> : <Download size={16} />}
                批量下载
              </button>
              {features.cockpitPool && (
                <button type="button" className="secondary-button bulk-button" onClick={() => uploadSelected([...selectedJobIds])} disabled={!canUploadSelected || Boolean(batchAction)}>
                  {batchAction === "upload" ? <LoaderCircle className="spin" size={16} /> : <Send size={16} />}
                  同步到 Cockpit
                </button>
              )}
              {features.sourceExport && (
                <button type="button" className="secondary-button bulk-button" onClick={exportSelectedSource} disabled={!selectedJobIds.size || Boolean(batchAction)}>
                  {batchAction === "source" ? <LoaderCircle className="spin" size={16} /> : <FileText size={16} />}
                  导出原始信息
                </button>
              )}
              {features.currentAccountExport && (
                <button type="button" className="secondary-button bulk-button" onClick={() => exportCurrentAccounts([...selectedJobIds])}
                  disabled={!selectedJobIds.size || Boolean(batchAction)} title="每行：邮箱----密码----最新生效的2FA密钥">
                  {batchAction === "current-info" ? <LoaderCircle className="spin" size={16} /> : <KeyRound size={16} />}
                  导出最新账号信息
                </button>
              )}
              <button type="button" className="regenerate-button bulk-button" onClick={reauthorizeSelected} disabled={!canReauthorizeSelected || Boolean(batchAction)}>
                {batchAction === "reauthorize" ? <LoaderCircle className="spin" size={16} /> : <RefreshCw size={16} />}
                批量重新授权
              </button>
              {features.forceRelogin && (
                <button type="button" className="relogin-button bulk-button" onClick={forceReloginSelected} disabled={!canForceReloginSelected || Boolean(batchAction)}>
                  {batchAction === "relogin" ? <LoaderCircle className="spin" size={16} /> : <LogIn size={16} />}
                  批量重新登录并授权
                </button>
              )}
              {features.totpSetup && (
                <button type="button" className="secondary-button bulk-button" onClick={setupTotpSelected} disabled={!canSetupTotpSelected || Boolean(batchAction)}>
                  {batchAction === "setup-2fa" ? <LoaderCircle className="spin" size={16} /> : <ShieldCheck size={16} />}
                  批量设置 2FA
                </button>
              )}
              {features.passwordAdd && (
                <button type="button" className="secondary-button bulk-button" onClick={addPasswordSelected} disabled={!canAddPasswordSelected || Boolean(batchAction)}>
                  {batchAction === "add-password" ? <LoaderCircle className="spin" size={16} /> : <KeyRound size={16} />}
                  批量添加密码
                </button>
              )}
              <button type="button" className="delete-button" onClick={deleteSelected} disabled={!selectedJobIds.size || Boolean(batchAction)}>
                {batchAction === "delete" ? <LoaderCircle className="spin" size={16} /> : <Trash2 size={16} />}
                批量删除
              </button>
            </div>
          </div>
        )}

        <div className="table-frame">
          <table>
            <thead>
              <tr>
                <th className="select-heading">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleAllOnPage}
                    disabled={!features.bulkActions || !pageJobIds.length}
                    aria-label="选择当前页全部任务"
                  />
                </th>
                <th>账号</th>
                <th className="ws-group-col">分组</th>
                <th className="ws-status-col">登录状态</th>
                <th className="ws-time-col">最近活动</th>
                <th className="actions-heading">操作</th>
              </tr>
            </thead>
            <tbody>
              {!jobs.length && <EmptyState filtered={emailFilter.length > 0 || Boolean(jobSearch)} />}
              {displayedJobs.map((job) => (
                <React.Fragment key={job.id}>
                  {renderJob(job, "row")}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
    <div className="ws-pager"><span>共 {pagination.total} 个账号</span>
      <span>每页 {pagination.pageSize} 条</span>{paginationUI}
    </div>
  </>);
  return (
    <WorkbenchShell section={section} loginTab={loginTab} onNavigate={navigate} data={workbench}
      onOpenJob={openJob} onAttention={() => showTasks("attention")}>
      {(error || pollError || workbench.error) && <div className="global-error" role="alert"><CircleAlert size={17} /><span>{error || pollError || workbench.error}</span>{error && <button onClick={() => setError("")} aria-label="关闭提示"><X size={16} /></button>}</div>}
      {uploadNotice && <div className="global-success" role="status"><Check size={17} /><span>{uploadNotice}</span><button onClick={() => setUploadNotice("")} aria-label="关闭提示"><X size={16} /></button></div>}
      <WorkbenchPages section={section} loginTab={loginTab} data={workbench} stats={stats} token={token} features={features}
        list={taskList} pagination={paginationUI} jobs={displayedJobs} selectedCount={selectedJobIds.size}
        search={searchInput} onSearch={setSearchInput} taskView={taskView} onTaskView={value => { setTaskView(value); setPage(1); }}
        accountTab={accountTab} onAccountTab={setAccountTab} links={links}
        previewJob={previewJob} previewExplicit={previewId != null && previewId === previewJob?.id} onClosePreview={() => setPreviewId(null)}
        emailFilter={emailFilter} onGroupFilter={showFilteredJobs} onShowTasks={showTasks}
        onOpenJob={openJob} onNavigate={navigate} onNewTask={() => { setError(""); setBatchError(""); setBatchOpen(true); }} onExport={() => { setError(""); setExportOpen(true); }}
        onFilter={() => { setFilterError(""); setFilterText(emailFilter.join("\n")); setFilterOpen(true); }} filterCount={emailFilter.length}
        onClearFilter={clearEmailFilter} onSecurity={() => { setSecurityJobId(null); setSecurityOpen(true); }}
        onStopAll={cancelAllRunningJobs} batchAction={batchAction} activeSms={activeSmsProvider} smsDefinitions={smsProviderDefinitions}
        onSmsSettings={openSmsSettings} onMailSettings={openMailRequestSettings} mailSummary={formatMailRequestSummary(mailRequestSettings)}
        proxy={accountProxyUrl} onProxyChange={setAccountProxyUrl} />
      <AccountExportDialog open={exportOpen} onOpenChange={setExportOpen} selected={[...selectedJobIds]} filtered={jobSelectionIndex.map(job => job.id)} features={features} busy={Boolean(batchAction)} onExport={exportAccounts} error={error} />
      <Sheet open={Boolean(detailJobId)} onOpenChange={open => { if (!open) setDetailJobId(null); }}><SheetContent className="wb-job-sheet"><SheetHeader><SheetTitle>账号详情</SheetTitle><SheetDescription>{detailJob?.email || "正在读取账号…"}</SheetDescription></SheetHeader>
        {(detailError || error) && <p className="wb-error" role="alert">{detailError || error}</p>}
        <Tabs value={detailTab} onValueChange={setDetailTab} className="wb-sheet-tabs"><TabsList><TabsTrigger value="overview">概览</TabsTrigger><TabsTrigger value="task">登录与接码</TabsTrigger><TabsTrigger value="quality">检测记录</TabsTrigger><TabsTrigger value="logs">日志</TabsTrigger></TabsList>
          <div className="wb-sheet-scroll"><TabsContent value="overview">{detailJob && <><JobAssociation job={detailJob} data={workbench} /><CurrentCredentials job={detailJob} data={workbench} scope={section} />{renderJob(detailJob, "detail")}</>}</TabsContent>
          <TabsContent value="task">{detailJob && renderJob(detailJob, "detail")}</TabsContent><TabsContent value="quality">{detailJob && <JobAssociation job={detailJob} data={workbench} detectionOnly />}</TabsContent>
          <TabsContent value="logs">{detailJobId && <JobLogs token={token} jobId={detailJobId} />}</TabsContent></div>
        </Tabs>
      </SheetContent></Sheet>
      {smsSettingsOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSmsSettingsOpen(false);
        }}>
          <form className="batch-dialog sms-settings-dialog" onSubmit={saveSmsSettings} role="dialog" aria-modal="true" aria-labelledby="sms-settings-title">
            <div className="dialog-header">
              <div>
                <h2 id="sms-settings-title">接码平台配置</h2>
                <span>配置保存在当前浏览器</span>
              </div>
              <button type="button" className="icon-button" onClick={() => setSmsSettingsOpen(false)} title="关闭">
                <X size={18} />
              </button>
            </div>

            <div className="provider-tabs" role="tablist" aria-label="选择接码平台">
              {smsProviderDefinitions.map((provider) => (
                <button
                  key={provider.id}
                  type="button"
                  role="tab"
                  aria-selected={draftSmsProvider.id === provider.id}
                  className={draftSmsProvider.id === provider.id ? "active" : ""}
                  onClick={() => {
                    setSmsSettingsDraft((current) => withSmsProviderDefaults(smsProviderDefinitions, {
                      ...current,
                      selectedProviderId: provider.id,
                    }));
                    setSmsSettingsError("");
                  }}
                >
                  {provider.name}
                </button>
              ))}
            </div>

            {draftSmsProvider.definition && (
              <div className="provider-config-section">
                <div className="provider-description-row">
                  <div className="provider-description">{draftSmsProvider.definition.description}</div>
                  {SMS_PROVIDER_EXTERNAL_LINKS[draftSmsProvider.id] && (
                    <a
                      className="provider-external-link"
                      href={SMS_PROVIDER_EXTERNAL_LINKS[draftSmsProvider.id].href}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink size={13} aria-hidden="true" />
                      {SMS_PROVIDER_EXTERNAL_LINKS[draftSmsProvider.id].label}
                    </a>
                  )}
                </div>
                <div className="provider-config-grid">
                  {draftSmsProvider.definition.fields.filter((field) => field.type !== "hidden").map((field) => (
                    <label key={field.key} className={`settings-field ${["price-select", "textarea"].includes(field.type) ? "wide-settings-field" : ""}`}>
                      <span>{field.label}</span>
                      {field.type === "price-select" ? (
                        <div className="price-select-row">
                          <div className="price-select-box">
                            <Settings2 size={15} />
                            <select
                              value={draftSmsProvider.config.country || ""}
                              onChange={(event) => {
                                const selected = smsNumberOptions.find((option) => option.country === event.target.value);
                                if (!selected) return;
                                updateSmsProviderConfig(draftSmsProvider.id, {
                                  country: selected.country,
                                  maxPrice: String(selected.price),
                                  countryLabel: formatSmsCountryName(selected),
                                });
                              }}
                              disabled={!smsNumberOptions.length || smsOptionsLoading}
                              aria-label="SMSBower 国家与价格"
                            >
                              {!smsNumberOptions.length && (
                                <option value={draftSmsProvider.config.country || ""}>
                                  {smsOptionsLoading ? "正在查询实时价格..." : "请先查询实时价格"}
                                </option>
                              )}
                              {smsNumberOptions.map((option) => (
                                <option key={option.country} value={option.country}>{formatSmsPriceOption(option)}</option>
                              ))}
                            </select>
                          </div>
                          <button
                            type="button"
                            className="price-refresh-button"
                            onClick={() => loadSmsNumberOptions()}
                            disabled={smsOptionsLoading || !draftSmsProvider.config.apiKey}
                          >
                            {smsOptionsLoading ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />}
                            {smsOptionsLoading ? "查询中" : "查询价格"}
                          </button>
                        </div>
                      ) : field.type === "textarea" ? (
                        <textarea
                          className="settings-textarea"
                          value={draftSmsProvider.config[field.key] || ""}
                          onChange={(event) => updateSmsProviderConfig(draftSmsProvider.id, { [field.key]: event.target.value })}
                          placeholder={field.placeholder}
                          rows="8"
                          autoComplete="off"
                          spellCheck="false"
                        />
                      ) : (
                        <div>
                          {field.type === "password" ? <KeyRound size={15} /> : <Settings2 size={15} />}
                          <input
                            type={field.type || "text"}
                            value={draftSmsProvider.config[field.key] || ""}
                            onChange={(event) => updateSmsProviderConfig(draftSmsProvider.id, { [field.key]: event.target.value })}
                            placeholder={field.placeholder}
                            autoComplete="off"
                            spellCheck="false"
                          />
                        </div>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {draftSmsProvider.id === "smsbazaar" && <SmsConnectionCheck token={token} config={draftSmsProvider.config} />}
            {smsSettingsError && <div className="dialog-error" role="alert"><CircleAlert size={15} />{smsSettingsError}</div>}
            <div className="dialog-footer">
              <button type="button" className="cancel-button" onClick={() => setSmsSettingsOpen(false)}>取消</button>
              <button type="submit" className="primary-button" disabled={!draftSmsProvider.definition}>
                <Check size={17} />保存配置
              </button>
            </div>
          </form>
        </div>
      )}
      {mailRequestSettingsOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !mailRequestSettingsSaving) setMailRequestSettingsOpen(false);
        }}>
          <form className="batch-dialog mail-request-settings-dialog" onSubmit={saveMailRequestSettings} role="dialog" aria-modal="true" aria-labelledby="mail-request-settings-title">
            <div className="dialog-header">
              <div>
                <h2 id="mail-request-settings-title">邮件 API 请求配置</h2>
                <span>配置保存在当前浏览器，请求内容不会写入任务日志</span>
              </div>
              <button type="button" className="icon-button" onClick={() => setMailRequestSettingsOpen(false)} disabled={mailRequestSettingsSaving} title="关闭">
                <X size={18} />
              </button>
            </div>

            <div className="provider-tabs mail-method-tabs" role="tablist" aria-label="邮件 API 请求方式">
              {["GET", "POST"].map((method) => (
                <button
                  key={method}
                  type="button"
                  role="tab"
                  aria-selected={mailRequestSettingsDraft.method === method}
                  className={mailRequestSettingsDraft.method === method ? "active" : ""}
                  onClick={() => setMailRequestSettingsDraft((current) => ({ ...current, method }))}
                >
                  {method}
                </button>
              ))}
            </div>

            <div className="provider-config-grid mail-request-config-grid">
              {mailRequestSettingsDraft.method === "POST" && (
                <label className="settings-field wide-settings-field">
                  <span className="mail-request-url-label">
                    统一 POST 请求 URL
                    <small>必填</small>
                  </span>
                  <input
                    className="mail-request-url-input"
                    type="url"
                    value={mailRequestSettingsDraft.url}
                    onChange={(event) => setMailRequestSettingsDraft((current) => ({ ...current, url: event.target.value }))}
                    placeholder="https://mail.example/api/messages"
                    autoComplete="off"
                    spellCheck="false"
                  />
                  <small>每个账号自己的请求体请在批量添加账号时一并导入</small>
                </label>
              )}
              <label className="settings-field wide-settings-field">
                <span>请求头 JSON</span>
                <textarea
                  className="settings-textarea"
                  value={mailRequestSettingsDraft.headersText}
                  onChange={(event) => setMailRequestSettingsDraft((current) => ({ ...current, headersText: event.target.value }))}
                  placeholder={'{"Authorization":"Bearer ...","Referer":"https://mail.example/"}'}
                  rows="7"
                  autoComplete="off"
                  spellCheck="false"
                />
              </label>
            </div>

            {mailRequestSettingsError && <div className="dialog-error" role="alert"><CircleAlert size={15} />{mailRequestSettingsError}</div>}
            <div className="dialog-footer">
              <button type="button" className="cancel-button" onClick={() => setMailRequestSettingsOpen(false)} disabled={mailRequestSettingsSaving}>取消</button>
              <button type="submit" className="primary-button" disabled={mailRequestSettingsSaving || !token}>
                {mailRequestSettingsSaving ? <LoaderCircle className="spin" size={17} /> : <Check size={17} />}
                保存配置
              </button>
            </div>
          </form>
        </div>
      )}

      {securityOpen && token && <AccountSecurity token={token} initialJobId={securityJobId} onClose={() => setSecurityOpen(false)} />}
      {batchOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !batchBusy) setBatchOpen(false);
        }}>
          <form className="batch-dialog" onSubmit={createBatch} role="dialog" aria-modal="true" aria-labelledby="batch-title">
            <div className="dialog-header">
              <div>
                <h2 id="batch-title">账号登录</h2>
                <span>{batchPreview.count} 个账号{batchPreview.isOrder ? " · 已识别订单" : "，超出并发上限后自动排队"}</span>
              </div>
              <button type="button" className="icon-button" onClick={() => setBatchOpen(false)} disabled={batchBusy} title="关闭">
                <X size={18} />
              </button>
            </div>
            <label className="batch-label" htmlFor="batch-input">
              {mailRequestSettings.method === "POST"
                ? "每行：邮箱----编码请求体，或 邮箱----密码----编码请求体；邮箱及可识别字段顺序不限"
                : "每行一个账号：自动识别邮箱、密码、邮件 API 和 2FA，字段顺序不限"}
            </label>
            <textarea
              id="batch-input"
              value={batchText}
              readOnly={batchBusy}
              onChange={(event) => setBatchText(event.target.value)}
              placeholder={mailRequestSettings.method === "POST"
                ? "a@example.invalid----eyJtYWlsYm94X2lkIjoiaWQtYSJ9\nb@example.invalid----账号密码----mailbox_id%3Did-b"
                : "name@example.invalid----https://mail.example/messages/name\nhttps://mail.example/messages/name2|账号密码|name2@example.invalid|BASE32二步验证密钥\nBASE32二步验证密钥::name3@example.invalid::账号密码"}
              spellCheck="false"
              autoFocus
            />
            <LoginSecurityPolicy value={loginSecurityPolicy} onChange={setLoginSecurityPolicy} disabled={batchBusy || !features.loginSecurityPolicy} />
            {!features.loginSecurityPolicy && <p className="dialog-hint" role="status">后台正在更新登录选项，请稍候再试。</p>}
            <div className="dialog-hint">填写一个或多个账号均可，也支持直接粘贴完整订单。自动提取卡密登录，并在添加到 Cockpit 时把订单编号、店铺、联系邮箱和时间写入备注，保留原备注。</div>
            {batchPreview.error && <div className="dialog-error" role="alert">{batchPreview.error}</div>}
            {batchError && <div className="dialog-error" role="alert"><CircleAlert size={15} />{batchError}</div>}
            <div className="dialog-footer">
              <button type="button" className="cancel-button" onClick={() => setBatchOpen(false)} disabled={batchBusy}>取消</button>
              <button type="submit" className="primary-button" disabled={!features.loginSecurityPolicy || !batchText.trim() || batchBusy || Boolean(batchPreview.error) || batchPreview.count > 500}>
                {batchBusy ? <LoaderCircle className="spin" size={17} /> : <ListPlus size={17} />}
                {batchBusy ? "提交中…" : `登录 ${batchPreview.count} 个账号`}
              </button>
            </div>
          </form>
        </div>
      )}
      {batchResult && (
        <div className="modal-backdrop" role="presentation">
          <section className="batch-dialog batch-result" role="dialog" aria-modal="true" aria-labelledby="batch-result-title"
            onKeyDown={(event) => { if (event.key === "Escape") setBatchResult(null); }}>
            <div className="dialog-header">
              <h2 id="batch-result-title">提交结果</h2>
              <button type="button" className="icon-button" onClick={() => setBatchResult(null)} aria-label="关闭">
                <X size={18} />
              </button>
            </div>
            <strong>新增 {batchResult.created} 条，已有 {batchResult.existing} 条</strong>
            {batchResult.orderCount > 0 && <p className="dialog-hint">已关联 {batchResult.orderCount} 笔订单。登录授权完成后，订单资料会随账号导入到 Cockpit 备注。</p>}
            {batchResult.single && (
              <div className="batch-result-row">
                {shortId(batchResult.single.id)}
                <StatusBadge status={batchResult.single.status} />
              </div>
            )}
            <div className="dialog-hint">
              {batchResult.existing > 0 && "已有邮箱沿用原任务，不会重复创建。"}
              {batchResult.existing > 0 && ["canceled", "failed", "completed"].includes(batchResult.single?.status)
                ? "本次没有重新登录。"
                : "这是提交时的状态，最新进度请查看任务列表。"}
            </div>
            <div className="dialog-footer">
              <button type="button" className="cancel-button" onClick={() => setBatchResult(null)}>完成</button>
              <button type="button" className="primary-button" autoFocus onClick={viewBatchResult}>查看本次任务</button>
            </div>
          </section>
        </div>
      )}
      {filterOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setFilterOpen(false);
        }}>
          <form className="batch-dialog filter-dialog" onSubmit={applyEmailFilter} role="dialog" aria-modal="true" aria-labelledby="filter-title">
            <div className="dialog-header">
              <div>
                <h2 id="filter-title">筛选账号</h2>
                <span>{countBatchLines(filterText)} 个邮箱</span>
              </div>
              <button type="button" className="icon-button" onClick={() => setFilterOpen(false)} title="关闭">
                <X size={18} />
              </button>
            </div>
            <label className="batch-label" htmlFor="filter-input">每行输入一个完整邮箱地址</label>
            <textarea
              id="filter-input"
              value={filterText}
              onChange={(event) => setFilterText(event.target.value)}
              placeholder={"name1@example.invalid\nname2@example.invalid"}
              spellCheck="false"
              autoFocus
            />
            {filterError && <div className="dialog-error" role="alert"><CircleAlert size={15} />{filterError}</div>}
            <div className="dialog-footer">
              <button type="button" className="cancel-button" onClick={() => setFilterOpen(false)}>取消</button>
              <button type="submit" className="primary-button" disabled={!filterText.trim() || countBatchLines(filterText) > 500}>
                <Filter size={17} />应用筛选
              </button>
            </div>
          </form>
        </div>
      )}
    </WorkbenchShell>
  );
}

function EmptyState({ filtered = false }) {
  return (
    <tr>
      <td colSpan="6">
        <div className="empty-state">
          <div><Mail size={24} /></div>
          <h3>{filtered ? "没有匹配账号" : "暂无授权任务"}</h3>
          <p>{filtered ? "请修改搜索条件或清除筛选。" : "点击右上角的“登录账号”开始登录。"}</p>
        </div>
      </td>
    </tr>
  );
}

function JobRow({ presentation = "row", link, previewed, onPreview, onOpenDetails, onOpenQualityDetails, job, token, expanded, onToggleLogs, onError, selected, onToggleSelected, selectionSupported, smsProviderAvailable, smsProvider, onUpload, onExportCurrent, cockpitUploadAvailable, totpSetupAvailable, passwordAddAvailable, forceReloginAvailable, browserLoginAvailable, accountProxyUrl, onSecurity, onDelete, deleting, deleteDisabled }) {
  const [value, setValue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [securityPolicy, setSecurityPolicy] = useState(job.loginSecurityPolicy || "inherit");
  useEffect(() => setSecurityPolicy(job.loginSecurityPolicy || "inherit"), [job.id, job.loginSecurityPolicy]);
  async function saveSecurityPolicy(next) {
    setSecurityPolicy(next); setSubmitting(true);
    try {
      await apiFetch(token, `/api/jobs/${job.id}/login-security-policy`, { method: "POST", body: JSON.stringify({ loginSecurityPolicy: next }) });
      onError("");
    } catch (error) { setSecurityPolicy(job.loginSecurityPolicy || "inherit"); onError(error.message); }
    finally { setSubmitting(false); }
  }

  useEffect(() => setValue(""), [job.status]);

  async function sendInput(action, submittedValue = value) {
    setSubmitting(true);
    try {
      await apiFetch(token, `/api/jobs/${job.id}/input`, {
        method: "POST",
        body: JSON.stringify({ action, value: submittedValue }),
      });
      setValue("");
      onError("");
    } catch (requestError) {
      onError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function cancel() {
    setSubmitting(true);
    try {
      await apiFetch(token, `/api/jobs/${job.id}/cancel`, { method: "POST" });
    } catch (requestError) {
      onError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function retry() {
    setSubmitting(true);
    try {
      await apiFetch(token, `/api/jobs/${job.id}/retry`, {
        method: "POST",
        body: JSON.stringify({ proxyUrl: accountProxyUrl.trim() }),
      });
      onError("");
    } catch (requestError) {
      onError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function regenerate() {
    setSubmitting(true);
    try {
      await apiFetch(token, `/api/jobs/${job.id}/regenerate`, {
        method: "POST",
        body: JSON.stringify({ proxyUrl: accountProxyUrl.trim() }),
      });
      onError("");
    } catch (requestError) {
      onError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function forceRelogin() {
    setSubmitting(true);
    try {
      await apiFetch(token, `/api/jobs/${job.id}/relogin`, {
        method: "POST",
        body: JSON.stringify({ proxyUrl: accountProxyUrl.trim() }),
      });
      onError("");
    } catch (requestError) {
      onError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function setupTotp() {
    setSubmitting(true);
    try {
      await apiFetch(token, `/api/jobs/${job.id}/setup-2fa`, {
        method: "POST",
        body: JSON.stringify({ proxyUrl: accountProxyUrl.trim() }),
      });
      onError("");
    } catch (requestError) {
      onError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function addPassword() {
    if (!window.confirm("确定为该账号生成并添加随机强密码吗？成功后会自动更新账号原始信息。")) return;
    setSubmitting(true);
    try {
      await apiFetch(token, `/api/jobs/${job.id}/add-password`, {
        method: "POST",
        body: JSON.stringify({ proxyUrl: accountProxyUrl.trim() }),
      });
      onError("");
    } catch (requestError) {
      onError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function copyTotpSecret() {
    try {
      await navigator.clipboard.writeText(job.totpSetupSecret || "");
      onError("");
    } catch {
      onError("无法自动复制，请手动选择 2FA 密钥");
    }
  }

  async function requestSmsNumber() {
    if (!smsProvider.ready) return;
    setSubmitting(true);
    try {
      await apiFetch(token, `/api/jobs/${job.id}/sms-number`, {
        method: "POST",
        body: JSON.stringify({ providerId: smsProvider.id, config: smsProvider.config }),
      });
      onError("");
    } catch (requestError) {
      onError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function download() {
    try {
      const response = await fetch("/api/cockpit/export", {
        method: "POST", body: JSON.stringify({ ids: [job.id] }),
        headers: { "content-type": "application/json", "x-console-token": token },
      });
      if (!response.ok) throw new Error((await response.json()).error || "下载失败");
      await saveDownloadResponse(response, `${job.email}-cockpit-codex-${localTimestamp()}.json`);
    } catch (requestError) {
      onError(requestError.message);
    }
  }

  async function openBrowser() {
    setSubmitting(true);
    try {
      await apiFetch(token, `/api/jobs/${job.id}/browser`, { method: "POST", body: JSON.stringify({}) });
      onError("");
    } catch (error) { onError(error.message); }
    finally { setSubmitting(false); }
  }

  const inputConfig = getInputConfig(job.status, job.currentPhone);
  const terminal = ["completed", "failed", "canceled", "reauth_required", "resume_available"].includes(job.status);

  const stepContents = (<div className="wb-job-step">
        <div className="prompt-line">{job.smsAutomationActive && job.smsStatus === "waiting_balance"
          ? "正在等待余额返还，余额够用后自动继续取号"
          : job.smsAutomationActive && job.smsStatus === "waiting_provider"
            ? job.smsSelectionReason || "平台返回临时取号限制，等待指定时间后重试"
          : job.smsAutomationActive && ["waiting_connection","waiting_quotes","waiting_orders"].includes(job.smsStatus)
            ? job.smsSelectionReason || "接码接口暂时无法完成请求，按取号策略自动重试"
          : job.smsAutomationActive && job.smsStatus === "waiting_route"
            ? job.smsSelectionReason || "当前候选线路暂不可用，自动重新查询后继续"
          : job.smsAutomationActive && job.status === "phone"
          ? "正在自动比价取号并尝试下一个号码，无需手动填写"
          : job.smsAutomationActive && job.status === "phone_otp"
            ? "正在自动读取并提交短信验证码，无需手动填写"
            : job.verificationIssue?.message || job.prompt}</div>
        {(job.smsAutomationActive || job.smsAutomationAttempts > 0) && (
          <div className="sms-status" role="status" title="本次自动接码流程实际向供应商发送的取号请求次数；状态检查不计入，已取到号码单独统计">
            <PhoneIncoming size={13} />
            <span>取号请求：<strong>{job.smsAutomationAttempts} 次</strong> · 已取到：<strong>{job.smsAutomationAcquired || 0} 个号码</strong></span>
          </div>
        )}
        {job.networkDetail && <div className="network-detail" role="status">{job.networkDetail}</div>}
        <VerificationNotice issue={job.verificationIssue} />
        {job.orderNote && <details className="order-note"><summary>已关联 {job.orderCount} 笔订单</summary><pre>{job.orderNote}</pre></details>}
        {job.networkRoute && <div className="network-route">{job.networkRoute.label}</div>}
        {job.smsAutomationActive && ["waiting_provider", "waiting_balance", "waiting_route","waiting_connection","waiting_quotes","waiting_orders"].includes(job.smsStatus) && (
          <div className="sms-status">状态检查：{job.smsAutomationChecks || 0} 次（检查不会增加取号请求次数）</div>
        )}
        {job.smsSelectionReason && <div className="sms-status">选号策略：{job.smsSelectionReason}</div>}
        {job.smsServiceLabel && job.smsProviderId === "smsbazaar" && <div className="sms-status">当前线路：{job.smsServiceLabel}</div>}
        {job.smsLastOutcome && <div className="sms-status">上次结果：{job.smsLastOutcome}</div>}
        {job.smsLastWait&&<div className="sms-status">上次等待原因（{new Date(job.smsLastWait.at).toLocaleString("zh-CN",{hour12:false})}）：{job.smsLastWait.message}</div>}
        {job.lastError && <div className="row-error">{extractResponseMessage(job.lastError)}</div>}
        {job.autoRepairBlocked && (
          <div className="row-error">号池监控已永久跳过：{extractResponseMessage(job.autoRepairBlockedReason || "账号已不可用")}</div>
        )}
        {job.totpSetupError && <div className="row-error">2FA：{extractResponseMessage(job.totpSetupError)}</div>}
        {job.passwordAddError && <div className="row-error">添加密码：{extractResponseMessage(job.passwordAddError)}</div>}
        {job.mailApiError && job.status === "email_otp" && <div className="mail-error">{job.mailApiError}</div>}
        {job.currentPhone && ["working", "phone", "phone_otp"].includes(job.status) && (
          <div className="phone-target"><Smartphone size={13} />当前手机号：<strong>{job.currentPhone}</strong></div>
        )}
        {job.phoneError && <div className="phone-error"><CircleAlert size={13} />{job.smsAutomationActive
          ? "上一个号码验证失败，系统将自动更换号码" : job.phoneError}</div>}
        {job.smsPendingCancellations > 0 && <div className="sms-status" role="status">{job.smsPendingCancellations} 个旧号码正在后台取消{job.smsAutomationActive ? "，不影响继续取号" : ""}</div>}
        {job.smsFailedCancellations > 0 && <div className="row-error">{job.smsFailedCancellations} 个旧号码取消未确认，请核对平台订单与退款流水</div>}
        {job.smsStatus && !["idle", "unavailable"].includes(job.smsStatus) && (
          <div className={`sms-status ${job.smsStatus === "error" ? "error" : ""}`}>
            {job.smsStatus === "error" ? <CircleAlert size={13} /> : <PhoneIncoming size={13} />}
            <span>{smsStatusText(job)}</span>
          </div>
        )}
        {job.status === "totp_setup_otp" && job.totpSetupSecret && (
          <div className="totp-setup-secret">
            <span>2FA 密钥</span>
            <code>{job.totpSetupSecret}</code>
            <button type="button" className="icon-button" onClick={copyTotpSecret} title="复制 2FA 密钥">
              <Copy size={15} />
            </button>
          </div>
        )}
        {smsProvider.id === "smsbazaar" && smsProvider.ready && ["phone", "phone_otp"].includes(job.status) && (
          <div className="sms-status" role="status">
            <PhoneIncoming size={13} />
            <span>{job.smsAutomationActive ? "自动比价、取号和收码正在运行，无需手动填写" : job.smsStatus === "error"
              ? "自动接码已暂停，请查看上方原因" : "已启用全自动接码，正在准备取号，无需手动填写"}</span>
          </div>
        )}
        {inputConfig && !(smsProvider.id === "smsbazaar" && smsProvider.ready && ["phone", "phone_otp"].includes(job.status)) && (
          <div className="inline-entry">
            <div className="compact-input">
              {inputConfig.icon}
              <input
                value={value}
                onChange={(event) => setValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && value && !submitting) sendInput(inputConfig.action);
                }}
                inputMode={inputConfig.inputMode}
                type={inputConfig.type || "text"}
                placeholder={inputConfig.placeholder}
                aria-label={inputConfig.placeholder}
                autoComplete={inputConfig.autoComplete || "one-time-code"}
              />
            </div>
            <button
              type="button"
              className="icon-button submit"
              onClick={() => sendInput(inputConfig.action)}
              disabled={!value || submitting}
              title={inputConfig.submitLabel}
            >
              {submitting ? <LoaderCircle className="spin" size={17} /> : <Send size={17} />}
            </button>
            {job.status === "email_otp" && (
              <button type="button" className="text-action" onClick={() => sendInput("resend_email", "")} disabled={submitting}>
                <RefreshCw size={14} />重发
              </button>
            )}
            {job.status === "phone_otp" && (
              <>
                <button type="button" className="text-action" onClick={() => sendInput("resend_phone", "")} disabled={submitting}>
                  <RefreshCw size={14} />重发
                </button>
                <button type="button" className="text-action" onClick={() => sendInput("change_phone", "")} disabled={submitting}>
                  <RotateCcw size={14} />换号
                </button>
              </>
            )}
            {job.status === "phone" && smsProviderAvailable && (
              <>
                <span className="input-separator" aria-hidden="true" />
                <button
                  type="button"
                  className="platform-number-button"
                  onClick={requestSmsNumber}
                  disabled={!smsProvider.ready || submitting || job.smsStatus === "requesting" || job.smsAutomationActive}
                  title={smsProvider.ready ? `使用 ${smsProvider.name} 取号` : "请先完成接码平台配置"}
                >
                  {submitting || job.smsStatus === "requesting" ? <LoaderCircle className="spin" size={15} /> : <PhoneIncoming size={15} />}
                  {job.smsAutomationActive ? `自动比价中（已取到 ${job.smsAutomationAcquired || 0} 个号码）` : `${smsProvider.name || "平台"}取号`}
                </button>
              </>
            )}
          </div>
        )}
  </div>);
  const actions = (
        <div className="row-actions">
          {browserLoginAvailable && !job.browserActive && <button type="button" className="relogin-button" onClick={openBrowser} disabled={submitting}>浏览器接管</button>}
          {browserLoginAvailable && <a href="http://127.0.0.1:4401/#browser-handoff" target="_blank" rel="noreferrer" title="监听或粘贴 Cockpit 登录链接">接管登录链接</a>}
          {onSecurity && <button type="button" className="icon-button" title="查询账号与登录设备" onClick={onSecurity}><ShieldCheck size={16} /></button>}
          {job.canDownload && (
            <button type="button" className="download-button" onClick={download}>
              <Download size={16} />下载
            </button>
          )}
          {onExportCurrent && <button type="button" className="secondary-button" onClick={onExportCurrent} disabled={submitting || deleteDisabled}
            title="导出邮箱----密码----最新生效的2FA密钥"><KeyRound size={16} />导出最新信息</button>}
          {job.canDownload && cockpitUploadAvailable && (
            <button type="button" className="secondary-button" onClick={onUpload} disabled={submitting} title="同步到 Cockpit Codex 池">
              <Send size={16} />上传
            </button>
          )}
          {job.canRegenerate && (
            <button type="button" className="regenerate-button" onClick={regenerate} disabled={submitting} title="重新授权：优先使用刷新令牌，失效后自动重新登录">
              {submitting ? <LoaderCircle className="spin" size={16} /> : <RefreshCw size={16} />}
              重新授权
            </button>
          )}
          {forceReloginAvailable && job.canForceRelogin && (
            <button type="button" className="relogin-button" onClick={forceRelogin} disabled={submitting} title="跳过刷新令牌和旧检查点，完整重新登录后自动授权">
              {submitting ? <LoaderCircle className="spin" size={16} /> : <LogIn size={16} />}
              重新登录并授权
            </button>
          )}
          {totpSetupAvailable && job.canSetupTotp && (
            <button type="button" className="icon-button" onClick={setupTotp} disabled={submitting} title="设置 2FA">
              {submitting ? <LoaderCircle className="spin" size={16} /> : <ShieldCheck size={16} />}
            </button>
          )}
          {passwordAddAvailable && job.canAddPassword && (
            <button type="button" className="icon-button" onClick={addPassword} disabled={submitting} title="添加密码">
              {submitting ? <LoaderCircle className="spin" size={16} /> : <KeyRound size={16} />}
            </button>
          )}
          {job.canRetry && (
            <button type="button" className="retry-button" onClick={retry} disabled={submitting}>
              {submitting ? <LoaderCircle className="spin" size={16} /> : <RefreshCw size={16} />}
              {job.securityCheckRequired ? "手动重试" : job.canResume ? "继续流程" : "重新授权"}
            </button>
          )}
          <button type="button" className="icon-button" onClick={onToggleLogs} title={expanded ? "收起日志" : "查看日志"}>
            <FileText size={17} />
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
          {!terminal && (
            <button type="button" className="icon-button danger" onClick={cancel} disabled={submitting} title="取消任务">
              <Ban size={17} />
            </button>
          )}
          {onDelete && (
            <button type="button" className="delete-button" onClick={onDelete} disabled={submitting || deleteDisabled || deleting} title="删除任务" aria-label={"删除任务 " + job.email}>
              {deleting ? <LoaderCircle className="spin" size={16} /> : <Trash2 size={16} />}
              {deleting ? "删除中…" : "删除"}
            </button>
          )}
        </div>
  );
  if (presentation === "detail") return <div className="wb-job-detail"><div className="wb-inline"><StatusBadge status={job.status} /><span className="wb-muted">第 {job.attempt || 1} 次登录</span></div><JobProgress progress={job.progress} />
    <div className="wb-detail-times"><span>开始：{formatDateTime(job.createdAt)}</span><span>最近更新：{formatDateTime(job.lastOperationAt || job.updatedAt)}</span></div>
    {stepContents}<LoginSecurityPolicy value={securityPolicy} onChange={saveSecurityPolicy} disabled={submitting || job.loginSecurityPolicyEditable !== true} label="此账号登录后的 2FA 处理" /><h3 className="wb-detail-title">账号操作</h3>{actions}</div>;
  const updated = latestTime(job);
  return <tr id={"job-" + job.id} className={"job-row status-" + job.status + (previewed ? " ws-previewed" : "")}
    onClick={e => {
      if (e.currentTarget.contains(e.target) && !e.target.closest("button,input,a,.select-cell,.wb-row-actions")) onPreview();
    }}>
    <td className="select-cell"><input type="checkbox" checked={selected} onChange={onToggleSelected} disabled={!selectionSupported} aria-label={"选择 " + job.email} /></td>
    <td><button className="wb-account-link ws-person" title={job.email} aria-pressed={previewed} onClick={onPreview}>
      <AccountAvatar email={job.email} /><span>{job.email}</span>
    </button></td>
    <td className="ws-group-col" title={link?.groupName}>{link?.groupName || "—"}</td>
    <td className="ws-status-col"><Tone tone={jobTone(job)}>{jobLabel(job)}</Tone></td>
    <td className="ws-time-col"><time title={date(updated)}>{displayTime(updated, false, true)}</time></td>
    <td><div className="wb-row-actions"><Button variant="ghost" size="sm" onClick={onOpenDetails}>详情<ChevronRight /></Button><DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={job.email + " 的更多操作"}><MoreHorizontal /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
      <DropdownMenuItem onSelect={onOpenDetails}><FileText />账号详情</DropdownMenuItem>
      <DropdownMenuItem onSelect={onOpenQualityDetails}><ShieldCheck />检测记录</DropdownMenuItem>
      {job.canDownload && <DropdownMenuItem onSelect={() => void download()}><Download />下载授权文件</DropdownMenuItem>}
      {onExportCurrent && <DropdownMenuItem onSelect={onExportCurrent} disabled={submitting || deleteDisabled}><KeyRound />导出最新信息</DropdownMenuItem>}
      {job.canDownload && cockpitUploadAvailable && <DropdownMenuItem onSelect={onUpload} disabled={submitting}><Send />同步到 Cockpit</DropdownMenuItem>}
      {job.canRegenerate && <DropdownMenuItem onSelect={() => void regenerate()} disabled={submitting}><RefreshCw />重新授权</DropdownMenuItem>}
      {forceReloginAvailable && job.canForceRelogin && <DropdownMenuItem onSelect={() => void forceRelogin()} disabled={submitting}><LogIn />重新登录并授权</DropdownMenuItem>}
      {job.canRetry && <DropdownMenuItem onSelect={() => void retry()} disabled={submitting}><RefreshCw />{job.canResume ? "继续流程" : "重新授权"}</DropdownMenuItem>}
      {onSecurity && <DropdownMenuItem onSelect={onSecurity}><ShieldCheck />账号与登录设备</DropdownMenuItem>}
      <DropdownMenuItem onSelect={onToggleLogs}><FileText />查看日志</DropdownMenuItem>
      {!terminal && <DropdownMenuItem variant="destructive" onSelect={() => void cancel()} disabled={submitting}><Ban />取消任务</DropdownMenuItem>}
      {onDelete && <><DropdownMenuSeparator /><DropdownMenuItem variant="destructive" onSelect={onDelete} disabled={submitting || deleteDisabled || deleting}><Trash2 />{deleting ? "删除中…" : "删除任务"}</DropdownMenuItem></>}
    </DropdownMenuContent></DropdownMenu></div></td>
  </tr>;
}

function JobLogs({ token, jobId }) {
  const [logs, setLogs] = useState("正在读取日志...");

  useEffect(() => {
    let stopped = false;
    const load = async () => {
      try {
        const data = await apiFetch(token, `/api/jobs/${jobId}/logs?display=cockpit`);
        if (!stopped) setLogs(data.logs || "暂无日志");
      } catch (error) {
        if (!stopped) setLogs(`日志读取失败：${error.message}`);
      }
    };
    load();
    const timer = window.setInterval(load, 1_200);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [jobId, token]);

  return (
    <div className="log-panel">
      <div className="log-title"><FileText size={15} />协议日志</div>
      <pre>{logs}</pre>
    </div>
  );
}

function JobProgress({ progress }) {
  if (!progress) return null;
  const percent = Math.max(0, Math.min(100, Number(progress.percent) || 0));
  const note = { waiting: "等待你完成验证", failed: "已暂停，可重试", canceled: "已取消", paused: "等待继续" }[progress.state];
  return (
    <div className={`job-progress progress-${progress.state}`}>
      <div className="progress-caption"><span>{progress.label}</span><strong>{percent}%</strong></div>
      <progress max="100" value={percent} aria-label={`${progress.label}，${percent}%`} />
      {note && <small>{note}</small>}
    </div>
  );
}

function StatusBadge({ status }) {
  const config = {
    queued: ["排队中", <LoaderCircle size={14} />],
    starting: ["启动中", <LoaderCircle className="spin" size={14} />],
    working: ["处理中", <LoaderCircle className="spin" size={14} />],
    password: ["待密码", <KeyRound size={14} />],
    mfa_otp: ["待 2FA", <ShieldCheck size={14} />],
    totp_starting: ["准备 2FA", <LoaderCircle className="spin" size={14} />],
    password_add_starting: ["准备密码", <LoaderCircle className="spin" size={14} />],
    totp_setup_otp: ["激活 2FA", <ShieldCheck size={14} />],
    email_otp: ["待邮箱码", <Mail size={14} />],
    phone: ["待手机号", <Smartphone size={14} />],
    phone_otp: ["待手机码", <Smartphone size={14} />],
    finalizing: ["生成中", <LoaderCircle className="spin" size={14} />],
    refreshing: ["刷新授权", <RefreshCw className="spin" size={14} />],
    completed: ["已完成", <Check size={14} />],
    failed: ["失败", <CircleAlert size={14} />],
    canceled: ["已取消", <Ban size={14} />],
    reauth_required: ["待重新授权", <RefreshCw size={14} />],
    resume_available: ["可继续", <RotateCcw size={14} />],
  }[status] || [status, null];
  return <span className={`status-badge ${status}`}>{config[1]}{config[0]}</span>;
}

function LoginMethodBadge({ job }) {
  if (job.status === "email_otp") {
    return <span className="mail-mode"><Mail size={12} />需邮箱验证</span>;
  }
  if (job.loginPolicy === "password_first") {
    return (
      <span className="mail-mode password-mode" title="优先使用密码；只有登录服务明确要求时才切换邮箱验证">
        <KeyRound size={12} />密码优先{job.hasTotpKey ? " + 2FA" : ""}
      </span>
    );
  }
  if (job.loginMode === "password") {
    const methods = ["密码", job.autoEmailOtp ? "自动收码" : "", job.hasTotpKey ? "2FA" : ""].filter(Boolean);
    return (
      <span className="mail-mode password-mode">
        {job.hasTotpKey ? <ShieldCheck size={12} /> : <KeyRound size={12} />}
        {methods.join(" + ")}
      </span>
    );
  }
  if (job.autoEmailOtp) {
    return (
      <span className={`mail-mode ${["error", "timeout"].includes(job.mailStatus) ? "error" : ""}`}>
        {job.hasTotpKey ? <ShieldCheck size={12} /> : <MailCheck size={12} />}
        {job.hasTotpKey ? "自动收码 + 2FA" : "自动收码"}
      </span>
    );
  }
  if (job.loginMode === "manual") {
    return (
      <span className="mail-mode unknown-mode">
        <CircleAlert size={12} />旧任务资料未记录
      </span>
    );
  }
  if (!job.hasTotpKey) return null;
  return (
    <span className="mail-mode">
      <ShieldCheck size={12} />邮箱码 + 2FA
    </span>
  );
}

function getInputConfig(status, currentPhone) {
  if (status === "password") {
    return { action: "password", placeholder: "输入账号密码", submitLabel: "提交密码", inputMode: "text", type: "password", autoComplete: "current-password", icon: <KeyRound size={15} /> };
  }
  if (status === "mfa_otp") {
    return { action: "mfa_otp", placeholder: "6 位 2FA 验证码", submitLabel: "提交 2FA 验证码", inputMode: "numeric", icon: <ShieldCheck size={15} /> };
  }
  if (status === "totp_setup_otp") {
    return { action: "totp_setup_otp", placeholder: "新 2FA 的 6 位验证码", submitLabel: "激活新的 2FA", inputMode: "numeric", icon: <ShieldCheck size={15} /> };
  }
  if (status === "email_otp") {
    return { action: "email_otp", placeholder: "6 位邮箱验证码", submitLabel: "提交邮箱验证码", inputMode: "numeric", icon: <Mail size={15} /> };
  }
  if (status === "phone") {
    return { action: "phone", placeholder: "+12025550123", submitLabel: "发送手机验证码", inputMode: "tel", icon: <Smartphone size={15} /> };
  }
  if (status === "phone_otp") {
    return { action: "phone_otp", placeholder: currentPhone ? `${currentPhone} 的验证码` : "手机验证码", submitLabel: "提交手机验证码", inputMode: "numeric", icon: <Smartphone size={15} /> };
  }
  return null;
}

function smsStatusText(job) {
  if (job.smsStatus === "waiting_provider") return "等待接码平台解除临时限制，自动流程保持运行";
  if (job.smsStatus === "waiting_connection") return "接码平台接口暂时异常，按取号策略自动重试";
  if (job.smsStatus === "waiting_quotes") return "报价或汇率暂时不可用，按取号策略自动重试";
  if (job.smsStatus === "waiting_orders") return "等待后台取消释放平台订单名额";
  if (job.smsStatus === "waiting_route") return "等待预算内可用线路，按取号策略自动重新评估";
  const providerName = job.smsProviderName || "接码平台";
  if (job.smsError) return `${providerName}：${job.smsError}`;
  return {
    waiting_balance: `${providerName}：等待退款或补充余额，按取号策略自动重试`,
    requesting: `${providerName}：正在获取手机号`,
    number_acquired: `${providerName}：已获取手机号，正在发送验证码`,
    waiting_sms: `${providerName}：验证码已发送，正在等待短信`,
    submitting: `${providerName}：已收到验证码，正在自动提交`,
    submitted: `${providerName}：验证码已自动提交`,
    manual_submitted: `${providerName}：已停止自动读取，正在验证手动输入的验证码`,
    completed: `${providerName}：手机验证已通过，订单已完成`,
  }[job.smsStatus] || `${providerName}：处理中`;
}

async function saveDownloadResponse(response, fallbackName) {
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = downloadFilename(response.headers.get("content-disposition")) || fallbackName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
}

function downloadFilename(contentDisposition) {
  if (!contentDisposition) return "";
  const encodedMatch = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(contentDisposition);
  const plainMatch = /filename\s*=\s*(?:"([^"]+)"|([^;]+))/i.exec(contentDisposition);
  const rawName = encodedMatch?.[1] || plainMatch?.[1] || plainMatch?.[2] || "";
  try {
    return decodeURIComponent(rawName.trim().replace(/^"|"$/g, "")).replace(/[\\/]/g, "_");
  } catch {
    return rawName.trim().replace(/^"|"$/g, "").replace(/[\\/]/g, "_");
  }
}

function localTimestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function formatMonitorResult(result) {
  if (!result || typeof result !== "object") return "号池巡检已完成";
  const parts = [`检查 ${Number(result.checked || 0)} 条异常记录`];
  if (result.started) parts.push(`已启动自动修复 ${result.started} 条`);
  if (result.updated) parts.push(`已更新 ${result.updated} 条`);
  if (result.blocked) parts.push(`永久跳过 ${result.blocked} 条`);
  if (result.ineligible) parts.push(`需人工 ${result.ineligible} 条`);
  if (result.missingTask) parts.push(`本地无任务 ${result.missingTask} 条`);
  if (result.busy) parts.push(`正在运行 ${result.busy} 条`);
  if (result.cooldown) parts.push(`冷却中 ${result.cooldown} 条`);
  return parts.join("，");
}

function formatRelativeMonitorTime(value) {
  const elapsed = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(elapsed) || elapsed < 0) return "刚刚检查";
  if (elapsed < 60_000) return "刚刚检查";
  if (elapsed < 60 * 60_000) return `${Math.floor(elapsed / 60_000)} 分钟前检查`;
  return `${Math.floor(elapsed / (60 * 60_000))} 小时前检查`;
}

async function apiFetch(token, url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "content-type": "application/json",
      "x-console-token": token,
      ...(options.headers || {}),
    },
  });
  return readResponse(response);
}

async function readResponse(response) {
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `请求失败：HTTP ${response.status}`);
  return data;
}

function shortId(id) {
  return `任务 ${id.slice(0, 8)}`;
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  const now = new Date();
  const isToday = date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate();
  return new Intl.DateTimeFormat("zh-CN", {
    ...(isToday ? {} : { month: "2-digit", day: "2-digit" }),
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

function operationLabel(type) {
  return ({
    initial_authorization: "首次授权",
    reauthorize: "重新授权",
    relogin: "重新登录并授权",
    automatic_relogin: "号池自动重登并授权",
    resume: "继续中断流程",
    setup_2fa: "设置 2FA",
    add_password: "添加密码",
    account_update: "更新账号资料",
    proxy_update: "更新代理 IP",
  })[type] || "账号操作";
}

function countBatchLines(value) {
  return String(value || "").split(/\r?\n/).filter((line) => line.trim()).length;
}

function parseEmailFilter(value) {
  const lines = String(value || "")
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter(Boolean);
  if (!lines.length) throw new Error("请至少输入一个筛选邮箱");
  if (lines.length > 500) throw new Error("一次最多筛选 500 个邮箱");
  lines.forEach((email, index) => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw new Error(`第 ${index + 1} 行邮箱格式错误`);
    }
  });
  return [...new Set(lines)];
}

function extractResponseMessage(value) {
  const text = String(value || "").trim();
  const jsonAt = text.indexOf("{");
  if (jsonAt >= 0) {
    try {
      const payload = JSON.parse(text.slice(jsonAt));
      const message = payload?.error?.message || payload?.message;
      if (typeof message === "string" && message.trim()) return message.trim();
    } catch {}
  }
  const match = text.match(/"message"\s*:\s*"((?:\\.|[^"\\])*)"/i);
  if (match) {
    try {
      return JSON.parse(`"${match[1]}"`).trim();
    } catch {
      return match[1].replace(/\\"/g, '"').replace(/\\n/g, "\n").trim();
    }
  }

  return text;
}

function readLocalSetting(key) {
  try {
    return window.localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

function readLocalTextSetting(key) {
  let value = readLocalSetting(key).trim();
  for (let attempt = 0; attempt < 4 && value; attempt += 1) {
    if (!(value.startsWith('"') && value.endsWith('"'))) return value;
    try {
      const decoded = JSON.parse(value);
      if (typeof decoded !== "string") return value;
      value = decoded.trim();
    } catch {
      return value;
    }
  }
  return value;
}

function readSmsProviderSettings() {
  try {
    const stored = JSON.parse(window.localStorage.getItem(SMS_PROVIDER_SETTINGS_KEY) || "null");
    if (stored && typeof stored === "object" && stored.configs && typeof stored.configs === "object") {
      return stored;
    }
  } catch {}
  return {
    selectedProviderId: "luban",
    configs: {
      luban: {
        apiKey: readLocalSetting(LUBAN_API_KEY_STORAGE_KEY),
        serviceId: readLocalSetting(LUBAN_SERVICE_ID_STORAGE_KEY),
      },
    },
  };
}

function normalizeMailRequestSettings(value) {
  const stored = value && typeof value === "object" ? value : {};
  let headersText = typeof stored.headersText === "string" ? stored.headersText : "";
  if (!headersText && stored.headers && typeof stored.headers === "object" && !Array.isArray(stored.headers)) {
    headersText = JSON.stringify(stored.headers, null, 2);
  }
  return {
    method: String(stored.method || "GET").toUpperCase() === "POST" ? "POST" : "GET",
    url: typeof stored.url === "string" ? stored.url.trim() : "",
    headersText: headersText.trim() || "{}",
  };
}

function readMailRequestSettings(value) {
  try {
    const stored = value || JSON.parse(window.localStorage.getItem(MAIL_REQUEST_SETTINGS_KEY) || "null");
    return normalizeMailRequestSettings(stored);
  } catch {
    return normalizeMailRequestSettings({});
  }
}

function buildMailRequestConfig(settings) {
  const normalized = normalizeMailRequestSettings(settings);
  let headers;
  try {
    headers = JSON.parse(normalized.headersText || "{}");
  } catch {
    throw new Error("请求头必须是有效的 JSON 对象");
  }
  if (!headers || typeof headers !== "object" || Array.isArray(headers)) {
    throw new Error("请求头必须是 JSON 对象，例如 {\"Authorization\":\"Bearer ...\"}");
  }
  if (normalized.method === "POST") {
    try {
      const parsedUrl = new URL(normalized.url);
      if (!["http:", "https:"].includes(parsedUrl.protocol)) throw new Error();
    } catch {
      throw new Error("POST 模式必须填写有效的 HTTP 或 HTTPS 请求 URL");
    }
  }
  return {
    method: normalized.method,
    url: normalized.method === "POST" ? normalized.url : "",
    headers,
  };
}

function formatMailRequestSummary(settings) {
  try {
    const config = buildMailRequestConfig(settings);
    const headerCount = Object.keys(config.headers).length;
    return `${config.method === "POST" ? "已配置统一 URL · " : ""}${headerCount} 个请求头`;
  } catch {
    return "配置需要检查";
  }
}

function withSmsProviderDefaults(definitions, settings) {
  const configs = { ...(settings?.configs || {}) };
  definitions.forEach((provider) => {
    const current = { ...(configs[provider.id] || {}) };
    provider.fields.forEach((field) => {
      if (!String(current[field.key] || "").trim() && field.defaultValue) current[field.key] = field.defaultValue;
    });
    configs[provider.id] = current;
  });
  const selectedProviderId = definitions.some((provider) => provider.id === settings?.selectedProviderId)
    ? settings.selectedProviderId
    : definitions[0]?.id || settings?.selectedProviderId || "luban";
  return { selectedProviderId, configs };
}

function resolveSmsProvider(definitions, settings) {
  const normalized = withSmsProviderDefaults(definitions, settings || {});
  const definition = definitions.find((provider) => provider.id === normalized.selectedProviderId) || null;
  const config = definition ? normalized.configs[definition.id] || {} : {};
  const requiredFieldsReady = Boolean(definition) && definition.fields.every((field) => (
    field.required === false || String(config[field.key] || "").trim()
  ));
  const customEntries = definition?.id === "custom" ? inspectCustomSmsEntries(config.entries) : null;
  const ready = requiredFieldsReady && !customEntries?.error && (definition?.id !== "smsbazaar"
    || definition.fields.some((field) => field.type === "password" && String(config[field.key] || "").trim()));
  const summary = definition?.id === "custom"
    ? (customEntries?.count ? `${customEntries.count} 个号码` : "")
    : definition
    ? definition.fields
      .filter((field) => field.summary || field.summaryKey)
      .map((field) => config[field.summaryKey || field.key])
      .filter(Boolean)
      .join(" / ")
    : "";
  return {
    id: definition?.id || "",
    name: definition?.name || "",
    definition,
    config,
    ready,
    summary,
  };
}

function inspectCustomSmsEntries(value) {
  const lines = String(value || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return { count: 0, error: "请粘贴至少一条手机号和接码 API" };
  if (lines.length > 500) return { count: 0, error: "自定义接码一次最多导入 500 条" };
  const phones = new Set();
  for (let index = 0; index < lines.length; index += 1) {
    const delimiterAt = lines[index].indexOf("----");
    if (delimiterAt < 0) return { count: 0, error: `第 ${index + 1} 行格式错误，请使用 手机号----接码API` };
    const phone = lines[index].slice(0, delimiterAt).trim();
    const apiUrl = lines[index].slice(delimiterAt + 4).trim();
    if (!/^\+[1-9]\d{6,14}$/.test(phone)) {
      return { count: 0, error: `第 ${index + 1} 行手机号必须使用 +12025550123 这种国际格式` };
    }
    try {
      const parsed = new URL(apiUrl);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("invalid protocol");
    } catch {
      return { count: 0, error: `第 ${index + 1} 行接码 API 必须是有效的 HTTP 或 HTTPS 地址` };
    }
    phones.add(phone);
  }
  return { count: phones.size, error: "" };
}

function formatSmsCountryName(option) {
  if (option.iso && REGION_NAMES) {
    try {
      return REGION_NAMES.of(option.iso) || option.title;
    } catch {}
  }
  return option.title || `国家 ${option.country}`;
}

function formatSmsPriceOption(option) {
  const name = formatSmsCountryName(option);
  return `${name} | 价格 ${option.price} | 库存 ${option.count}`;
}

function writeLocalJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing modes may disable localStorage; the current tab still works.
  }
}

function writeLocalTextSetting(key, value) {
  try {
    window.localStorage.setItem(key, String(value || ""));
  } catch {
    // Private browsing modes may disable localStorage; the current tab still works.
  }
}

const appRoot = globalThis.__chatgptOnboardingRoot || createRoot(document.getElementById("root"));
globalThis.__chatgptOnboardingRoot = appRoot;
appRoot.render(<App />);

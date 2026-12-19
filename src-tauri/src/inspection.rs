//! Only the main window may read the two loopback services. Never forward raw
//! responses, request errors, labels, questions or bootstrap credentials to JS.
use reqwest::{redirect::Policy, Client, RequestBuilder};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::time::Duration;
use uuid::Uuid;

mod projection;
mod orders;
mod backend;
pub(crate) use backend::schedule_sync;
mod personal;
mod sms;
mod recovery;
mod tasks;
static WRITE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
#[cfg(test)]
mod tests;

const OFFLINE: &str = "offline";
const INCOMPATIBLE: &str = "incompatible";
type Result<T> = std::result::Result<T, &'static str>;

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Query {
    Pool {},
    Transfers {},
    Backend {action:String,confirmed:bool},
    AppendOrder {account:String,version:String,order:orders::Order,confirmed:bool},
    CreateJob {email:String,confirmed:bool},
    JobAction {id:Uuid,action:String,updated:i64,confirmed:bool},
    SmsProvider {provider:String,action:String,key:Option<String>,confirmed:bool},
    Judge { version:String, source:String, model:String, test:bool, confirmed:bool },
    Recovery {original:Value,settings: recovery::Settings, enabled:bool,check:bool, confirmed:bool},
    Jobs {
        page: u16,
    },
    Detail {
        id: Uuid,
    },
    SmsSettings {},
    SmsPolicy {original:sms::Strategy, policy:sms::Strategy, confirmed:bool},
    RestrictSms {
        original: sms::Limits,
        limits: sms::Limits,
        confirmed: bool,
    },
    StopSms {
        confirmed: bool,
    },
    PreviewPlan {version:String,plan:Value,interval:u16},
    Configure {
        plan: Option<Value>,
        version: String,
        edit: Edit,
        enabled: bool,
        confirmed: bool,
        policy: InspectionPolicy,
    },
    Check {
        version: String,
        account: String,
        previous: Option<Uuid>,
        confirmed: bool,
    },
    Reconcile {
        version: String,
        account: String,
        previous: Uuid,
        confirmed: bool,
    },
    Authorize {
        version: String,
        account: String,
        confirmed: bool,
    },
    RetryImport {
        version: String,
        account: String,
        ticket: String,
        confirmed: bool,
    },
    Image {
        account: String,
        #[serde(rename = "runId")]
        run_id: Uuid,
    },
    Save {
        original: Value,
        edit: Edit,
        enabled: bool,
        confirmed: bool,
    },
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Edit {
    model: String,
    effort: String,
    interval_minutes: u16,
    concurrency: u8,
    bank_mode: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InspectionPolicy {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    benchmark: Option<String>,
    mode: String,
    vision: bool,
    isolate: bool,
    restore: bool,
    threshold: u8,
    max_retests: u8,
    confirm_minutes: u16,
    degrade_threshold: u8,
    recover_threshold: u8,
    recovery_minutes: u16,
    question_timeout_seconds: u16,
}
const BENCHMARKS: &str = "cockpitMixed ifeval1075 simple1 simple4 livezebra5 cockpitMathExactV1 cockpitCodeTraceV1 cockpitContextLedgerV1 cockpitMultiStepV1";

fn benchmark(id: &str) -> bool {
    BENCHMARKS.split_ascii_whitespace().any(|key| key == id)
}

impl InspectionPolicy {
    fn valid(&self) -> bool {
        matches!(self.mode.as_str(), "objective" | "drawing" | "both")
            && self.benchmark.as_deref().map_or(true, |id| {
                benchmark(id) && self.mode != "drawing"
                    && (id == "cockpitMixed" || (!self.isolate && !self.restore))
            })
            && (1..=10).contains(&self.threshold)
            && (1..=10).contains(&self.max_retests)
            && (1..=1440).contains(&self.confirm_minutes)
            && (2..=20).contains(&self.degrade_threshold)
            && (2..=20).contains(&self.recover_threshold)
            && (1..=1440).contains(&self.recovery_minutes)
            && (10..=1800).contains(&self.question_timeout_seconds)
            && !(self.mode == "objective" && self.vision)
            && !(self.isolate && (self.mode == "drawing" || (self.mode == "both" && !self.vision)))
    }
}

fn code<'a>(field: &'a Value, choices: &str) -> &'a str {
    field
        .as_str()
        .filter(|v| choices.split_ascii_whitespace().any(|s| s == *v))
        .unwrap_or("unknown")
}

fn time(field: &Value) -> Option<i64> {
    field
        .as_i64()
        .or_else(|| {
            chrono::DateTime::parse_from_rfc3339(field.as_str()?)
                .ok()
                .map(|v| v.timestamp_millis())
        })
        .filter(|t| (1..=8_640_000_000_000_000).contains(t))
}

fn job_view(job: &Value, detail: bool) -> Result<Value> {
    let id = Uuid::parse_str(job["id"].as_str().ok_or(INCOMPATIBLE)?).map_err(|_| INCOMPATIBLE)?;
    let label = job["email"]
        .as_str()
        .and_then(|s| s.chars().next())
        .filter(|c| c.is_ascii_alphanumeric())
        .unwrap_or('*');
    let mut safe = json!({
        "id":id, "label":format!("{}*** · {}",label,&id.to_string()[..8]),
        "status":code(&job["status"], "queued starting working password email_otp mfa_otp totp_setup_otp phone phone_otp completed failed canceled reauth_required resume_available finalizing refreshing"),
        "started":time(&job["createdAt"]), "updated":time(&job["updatedAt"])
    });
    safe["smsAcquired"]=json!(job["smsAutomationAcquired"].as_u64());
    safe["pendingCancellations"]=json!(job["smsPendingCancellations"].as_u64());
    safe["failedCancellations"]=json!(job["smsFailedCancellations"].as_u64());
    if detail {
        let error = job["smsError"].as_str().unwrap_or_default();
        let status = job["smsStatus"].as_str().unwrap_or_default();
        let sms = match status {
            "error" if error.contains("短信超时") || error.contains("等待短信超时") => {
                "等待短信超时"
            }
            "error" if error.contains("未通过验证") || error.contains("已提交过") => {
                "验证码未通过"
            }
            "error" if error.contains("读取") || error.contains("查询") => "读取异常",
            "error" => "接码异常",
            "waiting_sms" | "polling" if !error.is_empty() => "读取异常，正在重试",
            "waiting_sms" | "polling" => "等待短信",
            "waiting_balance" => "等待余额恢复",
            "waiting_provider" => "等待平台恢复",
            "waiting_connection" => "平台连接异常",
            "waiting_quotes" => "平台报价异常",
            "waiting_orders" => "等待订单名额",
            "waiting_route" => "等待可用渠道",
            "requesting" => "请求中",
            "number_acquired" => "等待发送",
            "submitted" | "manual_submitted" => "已提交",
            "submitting" => "正在提交",
            "completed" => "已完成",
            "" | "idle" => "暂无接码记录",
            _ => "接码状态未知",
        };
        safe["automation"] = json!(job["smsAutomationActive"].as_bool());
        safe["provider"] = json!(sms::provider(&job["smsProviderId"]));
        safe["sms"] = json!(sms);
        safe["smsAt"] = json!(time(&job["smsUpdatedAt"]));
        safe["attempt"] = json!(job["attempt"].as_u64());
        safe["accepted"] = json!(job["smsSendAccepted"] == true);
        safe["delivery"] = json!(if matches!(status, "submitting" | "submitted") {
            "助手已读取"
        } else {
            "送达情况未知"
        });
        safe["issue"] = json!(if job["securityCheckRequired"] == true {
            "请本人在原流程确认安全验证"
        } else if job["lastError"].as_str().is_some_and(|s| !s.is_empty()) {
            "登录未完成，请在本机工作台核对"
        } else {
            ""
        });
    }
    Ok(safe)
}

fn valid_model(s: &str) -> bool {
    (1..=101).contains(&s.len())
        && s.as_bytes()[0].is_ascii_alphanumeric()
        && s.bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
}

fn model(v: &Value) -> &str {
    v.as_str().filter(|s| valid_model(s)).unwrap_or("")
}
const EFFORT: &str = "low medium high xhigh max";
const BANK: &str = "builtin combined custom";
const REASONS: &str = "correct wrong_answer format_error matcher_error request_failed invalid_answer auth_required quota access_denied upstream_error network_error timeout incomplete cancelled model_mismatch model_capacity rate_limit stale_result manual_pause manual_removed policy_changed no_objective account_unavailable unsupported_account unsupported_storage unsupported_pool_proxy";
fn metric(v: &Value) -> Option<u64> {
    v.as_u64().filter(|n| *n <= 9_007_199_254_740_991)
}
fn round(v: &Value) -> Value {
    let questions:Vec<_> = v["questions"].as_array().into_iter().flatten().take(23).map(|q| json!({
        "benchmark":q["benchmark"].as_str().filter(|id| benchmark(id)),
        "questionRef":projection::digest(&q["questionRef"]),
        "reason":code(&q["reason"],REASONS),"result":code(&q["result"],"passed failed ungraded")
    })).collect();
    json!({"questions":questions,"bankVersion":projection::digest(&v["bankVersion"]),
        "runId":projection::uuid(&v["runId"]),"parent":projection::uuid(&v["parent"]),
        "basis":projection::digest(&v["basis"]),"trigger":code(&v["trigger"],"scheduled manual retest"),
        "benchmark":v["benchmark"].as_str().filter(|id| benchmark(id)),
        "bank":code(&v["bank"],BANK),"mode":code(&v["mode"],"objective both drawing"),
        "startedAt":time(&v["startedAt"]),"plannedAt":time(&v["plannedAt"]),
        "tokens":metric(&v["tokens"]).or_else(|| metric(&v["usage"]["total_tokens"])),
        "probeMs":metric(&v["probeMs"]),
        "action":code(&v["action"],"isolate restore isolate_pending restore_pending"),
        "visual":projection::visual(&v["visual"]), "at":time(&v["at"]), "model":model(&v["model"]), "effort":code(&v["effort"],EFFORT),
        "result":code(&v["result"],"passed failed ungraded"), "reason":code(&v["reason"],REASONS),
        "plannedCount":v["plannedCount"].as_u64(), "passedCount":v["passedCount"].as_u64(), "completedCount":v["completedCount"].as_u64()})
}

fn account_key(row: &Value) -> Result<String> {
    let id = row["accountId"]
        .as_str()
        .filter(|v| !v.is_empty() && v.len() <= 180)
        .ok_or(INCOMPATIBLE)?;
    Ok(format!("{:x}", Sha256::digest(id.as_bytes())))
}

fn quality_record(row: &Value) -> Result<Value> {
    let history = row["history"].as_array().ok_or(INCOMPATIBLE)?;
    Ok(
        json!({"id":account_key(row)?, "phase":code(&row["phase"],"active isolated confirming restore_pending remove_pending manual_pause manual_removed deleted review"),
        "lastRunId":projection::uuid(&row["lastRunId"]), "canCheck":row["canCheck"]==true,"canReconcile":row["canReconcile"]==true,
        "inspectionStatus":code(&row["inspectionStatus"],"retest suggested isolated recovered review observing ungraded"),
        "passStreak":row["passStreak"].as_u64(),"reason":code(&row["reason"],REASONS), "failStreak":row["failStreak"].as_u64().unwrap_or_default(),
        "lastCheckedAt":time(&row["lastCheckedAt"]), "nextDueAt":time(&row["nextDueAt"]),
        "checking":row["checking"]==true, "queued":row["queued"]==true, "scheduled":row["scheduled"]==true,
        "checkStartedAt":time(&row["checkStartedAt"]),
        "skipReason":code(&row["skipReason"],"authorization protected group unconfirmed pending isolated unavailable"),
        "history":history.iter().rev().take(12).rev().map(round).collect::<Vec<_>>() }),
    )
}

fn auth_record(row: &Value) -> Result<Value> {
    Ok(
        json!({"id":account_key(row)?, "observedAt":time(&row["observedAt"]),
        "startedAt":time(&row["startedAt"]),"attempts":row["attempts"].as_u64(),"nextRetryAt":time(&row["nextRetryAt"]),
        "recoveredAt":time(&row["recoveredAt"]),"ticket":projection::digest(&row["ticket"]),
        "canAuthorize":row["canAuthorize"]==true,"jobStatus":code(&row["jobStatus"],"completed failed canceled"),
        "jobId":row["jobId"].as_str().and_then(|id|Uuid::parse_str(id).ok()),
        "stage":code(&row["stage"],"dispatching running waiting syncing cooldown exhausted deferred recovered healthy failed blocked unmanaged import_error paused not_in_pool waiting_pool waiting_connection"),
        "reason":code(&row["reason"],"upstream_unauthorized refresh_token_expired refresh_token_reused refresh_token_revoked token_expired token_revoked token_invalidated invalid_token invalid_grant authentication_error login_required reauthentication_required account_disabled")}),
    )
}

fn monitor(v: &Value, project: fn(&Value) -> Result<Value>) -> Result<Value> {
    let records = v["records"].as_array().ok_or(INCOMPATIBLE)?;
    Ok(
        json!({"enabled":v["enabled"].as_bool().ok_or(INCOMPATIBLE)?, "running":v["running"].as_bool().ok_or(INCOMPATIBLE)?,
        "lastCheckAt":time(&v["lastCheckAt"]), "nextCheckAt":time(&v["nextCheckAt"]),
        "error":!v["lastError"].is_null() && v["lastError"]!="",
        "records":records.iter().map(project).collect::<Result<Vec<_>>>()?}),
    )
}

fn pool_view(pool: &Value) -> Result<Value> {
    let q = &pool["qualityMonitor"];
    let s = &q["settings"];
    let mut quality = monitor(q, quality_record)?;
    let settings = json!({
        "model":model(&s["model"]), "effort":code(&s["effort"],EFFORT),
        "intervalMinutes":s["intervalMinutes"].as_u64().ok_or(INCOMPATIBLE)?,
        "concurrency":s["concurrency"].as_u64().ok_or(INCOMPATIBLE)?,
        "bankMode":code(&s["bankMode"],BANK), "scheduleType":code(&s["scheduleType"],"interval daily cron"),
        "actionEnabled":s["actionEnabled"].as_bool().ok_or(INCOMPATIBLE)?,
        "recoveryMaxMinutes":s["recoveryMaxMinutes"].as_u64(),
        "customCount":s["questions"].as_array().ok_or(INCOMPATIBLE)?.iter().filter(|row|row["enabled"]==true).count(),
        "errorPolicy":code(&s["errorPolicy"],"record fail"), "degradeThreshold":s["degradeThreshold"].as_u64().ok_or(INCOMPATIBLE)?,
        "hasHistory":time(&q["lastCheckAt"]).is_some() || q["records"].as_array().is_some_and(|rows| rows.iter().any(|row|
            row["history"].as_array().is_some_and(|items| !items.is_empty()) || row["phase"] != "active"))
    });
    if settings["model"] == ""
        || settings
            .as_object()
            .unwrap()
            .values()
            .any(|v| v == "unknown")
    {
        return Err(INCOMPATIBLE);
    }
    quality["settings"] = settings;
    quality["inspection"] = json!(projection::extension(&q["inspection"]));
    let mut auth = monitor(&pool["authMonitor"], auth_record)?;
    recovery::project(&pool["authMonitor"], &mut auth);
    auth["checkedMembers"]=json!(pool["authMonitor"]["checkedMembers"].as_u64());
    auth["maxAttempts"] = json!(pool["authMonitor"]["settings"]["maxAttempts"].as_u64());
    Ok(
        json!({"connected":pool["connected"].as_bool().ok_or(INCOMPATIBLE)?,
        "quality":quality, "auth":auth}),
    )
}

fn valid_plan(v:&Value)->bool{
    v["questions"].as_array().is_some_and(|qs|qs.len()<=20)
        && code(&v["scheduleType"],"interval daily cron")!="unknown"
        && v.to_string().len()<=512*1024
}

fn save_body(
    view: &Value,
    original: &Value,
    edit: &Edit,
    enabled: bool,
    confirmed: bool,
) -> Result<Value> {
    let current = &view["quality"];
    if current["settings"] != *original || current["running"] == true {
        return Err("changed");
    }
    if enabled && !confirmed {
        return Err("consent");
    }
    if !valid_model(&edit.model)
        || !EFFORT.split_whitespace().any(|s| s == edit.effort)
        || !BANK.split_whitespace().any(|s| s == edit.bank_mode)
        || !(1..=10080).contains(&edit.interval_minutes)
        || !(1..=16).contains(&edit.concurrency)
        || (edit.bank_mode != "builtin" && original["customCount"] == 0)
        || (original["scheduleType"] != "interval"
            && original["intervalMinutes"] != edit.interval_minutes)
    {
        return Err("invalid");
    }
    let mut settings = json!(edit);
    if enabled && current["enabled"] == false && original["hasHistory"] == false {
        settings["actionEnabled"] = json!(false);
        settings["errorPolicy"] = json!("record");
    }
    Ok(json!({"enabled":enabled,"settings":settings}))
}

async fn read(request: RequestBuilder, limit: usize) -> Result<Value> {
    let mut response = request.send().await.map_err(|_| OFFLINE)?;
    if !response.status().is_success() {
        return Err(if response.status().as_u16() == 409 {
            "changed"
        } else if response.status().is_client_error() {
            INCOMPATIBLE
        } else {
            OFFLINE
        });
    }
    let mut bytes = Vec::new();
    while let Some(part) = response.chunk().await.map_err(|_| OFFLINE)? {
        if part.len() > limit - bytes.len() {
            return Err(INCOMPATIBLE);
        }
        bytes.extend_from_slice(&part);
    }
    serde_json::from_slice(&bytes).map_err(|_| INCOMPATIBLE)
}

impl Query {
    fn service(&self) -> (&'static str, &'static str) {
        match self {
            Self::CreateJob { .. } | Self::JobAction { .. } | Self::SmsProvider { .. } | Self::Jobs { .. } | Self::Detail { .. } | Self::SmsSettings {} | Self::SmsPolicy {..}
            | Self::RestrictSms { .. } | Self::StopSms { .. } => ("http://127.0.0.1:4399", "x-console-token"),
            _ => ("http://127.0.0.1:4401", "x-assistant-token"),
        }
    }
}

async fn execute(query: Query, origin: &str) -> Result<Value> {
    let client = Client::builder()
        .no_proxy()
        .redirect(Policy::none())
        .timeout(Duration::from_secs(5))
        .build()
        .map_err(|_| OFFLINE)?;
    let bootstrap = read(client.get(format!("{origin}/api/bootstrap")), 128 * 1024).await?;
    let token = bootstrap["token"]
        .as_str()
        .filter(|t| !t.is_empty() && t.len() <= 256)
        .ok_or(INCOMPATIBLE)?;
    let (_, header) = query.service();
    let get = |path: &str| {
        read(
            client.get(format!("{origin}{path}")).header(header, token),
            16 * 1024 * 1024,
        )
    };
    match query {
        action @ (Query::CreateJob{..}|Query::JobAction{..}|Query::SmsProvider{..})=>{
           tasks::execute(action,&client,origin,token).await
        }
        Query::Judge {version,source,model,test,confirmed} => {
            let _guard = WRITE.try_lock().map_err(|_| "changed")?;
            if !confirmed {return Err("consent")}
            if !matches!(source.as_str(),"local"|"preset") || !valid_model(&model) || model.len()>96 {return Err("invalid")}
            let view=pool_view(&get("/api/pool").await?)?;
            let ext=&view["quality"]["inspection"];
            if ext["judge"].is_null() || ext["version"]!=version {return Err("changed")}
            let body=json!({"type":if test {"testJudge"} else {"saveJudge"},"source":source,"model":model,"confirmed":true,"version":version});
            let reply=read(client.post(format!("{origin}/api/inspection")).header(header,token)
                    .timeout(Duration::from_secs(45)).json(&body),16*1024*1024).await?;
            if test {Ok(projection::visual(&reply))} else {pool_view(&reply)}
        }
        Query::Recovery {original,settings,enabled,check,confirmed} => {
            let _guard = WRITE.try_lock().map_err(|_| "changed")?;
            let view=pool_view(&get("/api/pool").await?)?;
            let body=recovery::body(&view,&original,settings,enabled,check,confirmed)?;
            // The host forces a tick on enabled POST. Manual checks must preserve the entire plan.
            let response=read(client.post(format!("{origin}/api/pool/auth-monitor")).header(header,token)
                .timeout(Duration::from_secs(90)).json(&body),16*1024*1024).await?;
            pool_view(&response)
        }
        Query::Backend {..} | Query::AppendOrder {..} => Err("denied"),
        Query::PreviewPlan {version,plan,interval} => {
            let view=pool_view(&get("/api/pool").await?)?;
            let ext=&view["quality"]["inspection"];
            if ext["version"]!=version || ext["plan"].is_null() || !valid_plan(&plan) || !(1..=10080).contains(&interval){return Err("invalid")}
            let body=json!({"type":"previewPlan","version":version,"plan":plan,"intervalMinutes":interval,"confirmed":true});
            let reply=read(client.post(format!("{origin}/api/inspection")).header(header,token).json(&body),4096).await?;
            Ok(json!({"targets":reply["targets"].as_u64().ok_or(INCOMPATIBLE)?,"next":time(&reply["next"]).ok_or(INCOMPATIBLE)?}))
        }
        Query::Transfers {} => projection::transfers(&get("/api/status").await?),
        Query::Pool {} => pool_view(&get("/api/pool").await?),
        action @ (Query::SmsSettings {} | Query::SmsPolicy {..} | Query::RestrictSms { .. } | Query::StopSms { .. }) => {
            sms::execute(action, &client, origin, token, &bootstrap).await
        }
        Query::Jobs { page } => {
            let response = get(&format!("/api/jobs?page={}", page.max(1))).await?;
            let rows = response["jobs"].as_array().ok_or(INCOMPATIBLE)?;
            let pagination = &response["pagination"];
            Ok(
                json!({"jobs":rows.iter().map(|j|job_view(j,false)).collect::<Result<Vec<_>>>()?,
                "total":pagination["total"].as_u64(),"page":pagination["page"].as_u64().ok_or(INCOMPATIBLE)?, "pages":pagination["totalPages"].as_u64().ok_or(INCOMPATIBLE)?}),
            )
        }
        Query::Detail { id } => {
            let response = get(&format!("/api/jobs/{id}")).await?;
            let detail = job_view(&response["job"], true)?;
            if detail["id"] != id.to_string() {
                return Err(INCOMPATIBLE);
            }
            Ok(detail)
        }
        Query::Image { account, run_id } => {
            let pool = get("/api/pool").await?;
            let row = projection::account(&pool, "qualityMonitor", &account)?;
            if !row["history"].as_array().is_some_and(|v| {
                v.iter().any(|r| {
                    projection::uuid(&r["runId"]) == Some(run_id) && r["visual"]["hasImage"] == true
                })
            }) {
                return Err("changed");
            }
            let body = json!({"type":"image","accountId":row["accountId"],"runId":run_id});
            projection::png(
                &read(
                    client
                        .post(format!("{origin}/api/inspection"))
                        .header(header, token)
                        .json(&body),
                    360000,
                )
                .await?,
            )
        }
        action @ (Query::Check { .. }
        | Query::Configure { .. }
        | Query::RetryImport { .. }
        | Query::Reconcile { .. }
        | Query::Authorize { .. }) => {
            let _guard = WRITE.try_lock().map_err(|_| "changed")?;
            let pool = get("/api/pool").await?;
            let view = pool_view(&pool)?;
            let ext = &view["quality"]["inspection"];
            let body = match action {
                Query::Configure {
                    plan,
                    version,
                    edit,
                    enabled,
                    policy,
                    confirmed: true,
                } if ext["version"] == version
                    && policy.valid()
                    && policy.benchmark.as_deref().map_or(true, |id| {
                        edit.bank_mode == "builtin" && ext["benchmarks"].as_array()
                            .is_some_and(|choices| choices.iter().any(|choice| choice == id))
                    })
                    && (!policy.vision || ext["provider"].is_string()) =>
                {
                    let mut next=view.clone();
                    if let Some(ref draft)=plan{
                        if ext["plan"].is_null() || !valid_plan(draft) || !draft["targets"].is_u64(){return Err("invalid")}
                        let settings=&mut next["quality"]["settings"];
                        settings["customCount"]=json!(draft["questions"].as_array().ok_or("invalid")?.iter().filter(|q|q["enabled"]==true).count());
                        settings["scheduleType"]=draft["scheduleType"].clone();
                    }
                    if edit.bank_mode == "custom" && (policy.isolate || policy.restore)
                        && next["quality"]["settings"]["customCount"].as_u64().unwrap_or(0) <= 1 {
                        return Err("invalid");
                    }
                    save_body(&next, &next["quality"]["settings"], &edit, enabled, true)?;
                    let mut body=json!({"type":"configure","settings":edit,"enabled":enabled,"version":version,"confirmed":true,"policy":policy});
                    if let Some(draft)=plan{body["plan"]=draft;}
                    body
                }
                Query::Check {
                    version,
                    account,
                    previous,
                    confirmed: true,
                } if ext["version"] == version => {
                    let row = projection::account(&pool, "qualityMonitor", &account)?;
                    if row["canCheck"] != true || projection::uuid(&row["lastRunId"]) != previous {
                        return Err("changed");
                    }
                    json!({"type":"check","version":version,"confirmed":true,"accountId":row["accountId"],"previous":previous})
                }
                Query::Authorize {
                    version,
                    account,
                    confirmed: true,
                } if ext["version"] == version => {
                    let row = projection::account(&pool, "authMonitor", &account)?;
                    if row["canAuthorize"] != true || !row["jobId"].is_null() {
                        return Err("changed");
                    }
                    json!({"type":"authorize","version":version,"confirmed":true,"accountId":row["accountId"]})
                }
                Query::Reconcile {
                    version,
                    account,
                    previous,
                    confirmed: true,
                } if ext["version"] == version => {
                    let row = projection::account(&pool, "qualityMonitor", &account)?;
                    if row["canReconcile"] != true
                        || projection::uuid(&row["lastRunId"]) != Some(previous)
                    {
                        return Err("changed");
                    }
                    json!({"type":"reconcile","version":version,"confirmed":true,"accountId":row["accountId"],"previous":previous})
                }
                Query::RetryImport {
                    version,
                    account,
                    ticket,
                    confirmed: true,
                } if ext["version"] == version => {
                    let row = projection::account(&pool, "authMonitor", &account)?;
                    if projection::digest(&row["ticket"]) != Some(ticket.as_str()) {
                        return Err("changed");
                    }
                    json!({"type":"retryImport","version":version,"confirmed":true,"accountId":row["accountId"],"ticket":ticket})
                }
                _ => return Err("changed"),
            };
            let reply = read(
                client
                    .post(format!("{origin}/api/inspection"))
                    .header(header, token)
                    .json(&body),
                16 * 1024 * 1024,
            )
            .await?;
            pool_view(&reply)
        }
        Query::Save {
            original,
            edit,
            enabled,
            confirmed,
        } => {
            static SAVE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
            let _guard = SAVE.try_lock().map_err(|_| "changed")?;
            let view = pool_view(&get("/api/pool").await?)?;
            if !view["quality"]["inspection"].is_null()
                || original["enabled"] != view["quality"]["enabled"]
            {
                return Err("changed");
            }
            if enabled && edit.bank_mode=="custom" && original["settings"]["actionEnabled"]==true
                && original["settings"]["customCount"].as_u64().unwrap_or(0)<=1 {
                return Err("invalid");
            }
            let body = save_body(&view, &original["settings"], &edit, enabled, confirmed)?;
            let response = read(
                client
                    .post(format!("{origin}/api/pool/quality-monitor"))
                    .header(header, token)
                    .json(&body),
                16 * 1024 * 1024,
            )
            .await?;
            pool_view(&response)
        }
    }
}

pub(crate) fn managed_dir() -> Option<std::path::PathBuf> {
    let root = std::path::PathBuf::from(std::env::var_os("LOCALAPPDATA")?)
        .join("CockpitInspection").join("full-v1");
    let exe = std::env::current_exe().ok()?;
    let version = exe.parent()?;
    if !root.is_absolute() || version.parent()? != root.join("versions")
        || !version.file_name()?.to_str()?.bytes().all(|v| v.is_ascii_digit())
        || std::env::var_os("COCKPIT_MANAGED_FULL").as_deref() != Some(std::ffi::OsStr::new("1"))
    {
        return None;
    }
    Some(root)
}

#[tauri::command]
pub fn inspection_update_status(window: tauri::WebviewWindow, check: bool) -> &'static str {
    if window.label() != "main" { return "unavailable"; }
    let Some(root) = managed_dir() else { return "unavailable" };
    if check {
        match std::fs::File::create_new(root.join("check.request")) {
            Ok(_) => (),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => (),
            Err(_) => return "unavailable",
        }
    }
    if root.join("check.request").exists() { return "checking"; }
    let Ok(raw) = std::fs::read_to_string(root.join("update-status.json")) else {
        return "unavailable";
    };
    let Ok(status) = serde_json::from_str::<Value>(&raw) else { return "unavailable" };
    match status["state"].as_str() {
        Some("checking") => "checking",
        Some("current") => "current",
        Some("staged") => "staged",
        Some("blocked") => "blocked",
        _ => "unavailable",
    }
}

#[tauri::command]
pub async fn codex_inspection(
    window: tauri::WebviewWindow,
    query: Query,
) -> std::result::Result<Value, &'static str> {
    if window.label() != "main" {
        return Err("denied");
    }
    if let Some(root) = std::env::var_os("COCKPIT_INSPECTION_BRIDGE") {
        return personal::read(query, std::path::Path::new(&root)).await;
    }
    if let Query::Backend {action,confirmed}=&query {
        if action=="auto" {return Err("denied");}
        return backend::handle(action,*confirmed).await;
    }
    if let Query::AppendOrder {account,version,order,confirmed} = &query {
        if !*confirmed { return Err("invalid"); }
        let _guard=WRITE.try_lock().map_err(|_|"changed")?;
        return orders::append(account,version,order);
    }
    let (origin, _) = query.service();
    execute(query, origin).await
}

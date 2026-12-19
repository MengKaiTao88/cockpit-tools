use super::*;

const ID: &str = "00000000-0000-4000-8000-000000000001";

#[test]
fn projects_separate_probe_and_judge_counts_without_exposing_usage_payloads() {
    let row = quality_record(&json!({"accountId":"sample","checking":true,"checkStartedAt":1234,
        "history":[{"tokens":56,"probeMs":1200,"visual":{"tokens":123,"durationMs":345}},
        {"usage":{"total_tokens":0,"private":"CANARY"},"visual":{"tokens":-1,"durationMs":"CANARY"}}]})).unwrap();
    assert_eq!(row["checkStartedAt"], 1234);
    let rounds = &row["history"];
    assert_eq!(rounds[0]["tokens"], 56);
    assert_eq!(rounds[0]["probeMs"], 1200);
    assert_eq!(rounds[0]["visual"]["tokens"], 123);
    assert_eq!(rounds[0]["visual"]["durationMs"], 345);
    assert_eq!(rounds[1]["tokens"], 0);
    assert!(rounds[1]["visual"]["tokens"].is_null());
    assert!(!row.to_string().contains("CANARY"));
}

#[tokio::test]
async fn reads_only_the_mock_assistant_and_rejects_redirects() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let origin = format!("http://{}", listener.local_addr().unwrap());
    let server = tokio::spawn(async move {
        for i in 0..3 {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut bytes = vec![];
            while !bytes.ends_with(b"\r\n\r\n") {
                assert!(bytes.len() < 4096);
                bytes.push(socket.read_u8().await.unwrap());
            }
            let request = String::from_utf8(bytes).unwrap().to_lowercase();
            let body = match i {
                0 => {
                    assert!(request.starts_with("get /api/bootstrap "));
                    json!({"token":"mock-only"}).to_string()
                }
                1 => {
                    assert!(request.starts_with("get /api/pool "));
                    assert!(request.contains("x-assistant-token: mock-only"));
                    fixture().to_string()
                }
                _ => {
                    socket.write_all(b"HTTP/1.1 302 Found\r\nLocation: /never-follow\r\nContent-Length: 0\r\n\r\n").await.unwrap();
                    break;
                }
            };
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            socket.write_all(response.as_bytes()).await.unwrap();
        }
    });
    let pool = execute(Query::Pool {}, &origin).await.unwrap();
    assert_eq!(pool["auth"]["records"][0]["stage"], "import_error");
    assert!(!pool.to_string().contains("CANARY"));
    assert!(execute(Query::Pool {}, &origin).await.is_err());
    server.await.unwrap();
}

#[test]
fn no_secrets_or_unconfirmed_delivery() {
    let mut job = json!({"id":ID, "status":"phone_otp", "email":"demo@example.invalid",
        "smsStatus":"error", "smsError":"等待平台短信超时 CANARY_SECRET", "lastError":"CANARY_SECRET",
        "smsProviderId":"custom","smsProviderName":"CANARY_SECRET","smsAutomationActive":true,
        "smsPendingCancellations":1,"smsFailedCancellations":"CANARY_SECRET",
        "totpSetupSecret":"CANARY_SECRET", "currentPhone":"CANARY_SECRET",
        "createdAt":"2026-01-01T01:00:00Z","updatedAt":"2026-01-01T02:00:00Z",
        "lastOperationAt":"2026-01-01T01:30:00Z"});
    let list = job_view(&job, false).unwrap();
    assert!(list.get("sms").is_none());
    assert!(list.get("automation").is_none());
    assert!(list.get("provider").is_none());
    let detail = job_view(&job, true).unwrap();
    assert_eq!(detail["provider"], "自定义平台");
    assert_eq!(detail["automation"], true);
    assert_eq!(detail["pendingCancellations"], 1);
    assert!(detail["failedCancellations"].is_null());
    assert_eq!(detail["delivery"], "送达情况未知");
    assert_eq!(detail["sms"], "等待短信超时");
    assert_ne!(detail["updated"], detail["started"]);
    assert_eq!(detail["started"], json!(time(&job["createdAt"])));
    assert!(!detail.to_string().contains("CANARY"));
    assert!(!detail.to_string().contains("@"));
    job["smsError"] = json!("读取失败 CANARY_SECRET");
    assert_eq!(job_view(&job, true).unwrap()["sms"], "读取异常");
    job["smsStatus"] = json!("submitted");
    job["smsError"] = Value::Null;
    assert_eq!(job_view(&job, true).unwrap()["delivery"], "助手已读取");
    job["smsStatus"] = json!("waiting_balance");
    job["smsAutomationActive"] = Value::Null;
    let waiting = job_view(&job, true).unwrap();
    assert_eq!(waiting["sms"], "等待余额恢复");
    assert!(waiting["automation"].is_null());
    assert_eq!(waiting["delivery"], "送达情况未知");
}

fn fixture() -> Value {
    json!({"connected":true, "qualityMonitor":{"running":false,"enabled":false,"settings":{
        "actionEnabled":true, "errorPolicy":"record", "degradeThreshold":3, "model":"mock", "effort":"high",
        "bankMode":"builtin","scheduleType":"interval","intervalMinutes":30,"concurrency":1,
        "questions":[{"answer":"CANARY_SECRET","enabled":true}]},
        "records":[{"accountId":"sample","label":"CANARY_SECRET","phase":"active","history":[]}]},
        "authMonitor":{"running":false,"enabled":false,"records":[{"accountId":"sample","email":"CANARY_SECRET","jobId":ID,"stage":"import_error"}]}})
}

#[test]
fn pool_is_projected_and_unsupported_contracts_fail_closed() {
    let view = pool_view(&fixture()).unwrap();
    assert!(!view.to_string().contains("CANARY"));
    assert_eq!(
        view["quality"]["records"][0]["id"],
        view["auth"]["records"][0]["id"]
    );
    assert_eq!(view["auth"]["records"][0]["jobId"], ID);
    assert!(pool_view(&json!({})).is_err());
    assert!(serde_json::from_value::<Query>(
        json!({"kind":"pool","url":"https://example.invalid"})
    )
    .is_err());
    assert!(serde_json::from_value::<Query>(json!({"kind":"detail","id":"../../other"})).is_err());
}

#[test]
fn starting_requires_consent_and_defaults_to_observation() {
    let view = pool_view(&fixture()).unwrap();
    let settings = &view["quality"]["settings"];
    let edit: Edit = serde_json::from_value(json!({"model":"mock","effort":"high","bankMode":"custom","intervalMinutes":60,"concurrency":2})).unwrap();
    assert!(save_body(&view, settings, &edit, true, false).is_err());
    assert!(save_body(&view, &json!({}), &edit, true, true).is_err());
    let body = save_body(&view, settings, &edit, true, true).unwrap();
    assert_eq!(body["settings"]["actionEnabled"], false);
    assert!(body["settings"].get("questions").is_none());
    let mut paused = fixture();
    paused["qualityMonitor"]["lastCheckAt"] = json!(1000);
    let paused = pool_view(&paused).unwrap();
    assert!(
        save_body(&paused, &paused["quality"]["settings"], &edit, true, true).unwrap()["settings"]
            .get("actionEnabled")
            .is_none()
    );
    let mut active = view.clone();
    active["quality"]["enabled"] = json!(true);
    assert!(
        save_body(&active, settings, &edit, true, true).unwrap()["settings"]
            .get("actionEnabled")
            .is_none()
    );
}

#[test]
fn extended_policy_and_visual_results_are_projected_without_raw_fields() {
    let mut pool = fixture();
    let version = "a".repeat(64);
    pool["qualityMonitor"]["inspection"] = json!({"schema":2,"version":version,"initialized":true,
        "benchmarks":["simple1","CANARY"],"targets":1,"provider":"mock.invalid / test","policy":{"benchmark":"simple1","mode":"both","vision":true,
        "threshold":6,"isolate":false,"restore":false,"confirmMinutes":5,"maxRetests":2,
        "degradeThreshold":2,"recoverThreshold":3,"recoveryMinutes":30,"questionTimeoutSeconds":120}});
    let row = &mut pool["qualityMonitor"]["records"][0];
    row["history"] = json!([{"runId":ID,"basis":version,"benchmark":"simple1","visual":{"reason":"scored","parts":[2,3,1,2],"score":8,
        "findings":["wheel_missing"],"source":"mock.invalid / test","raw":"CANARY"}}]);
    let view = pool_view(&pool).unwrap();
    assert_eq!(view["quality"]["inspection"]["policy"]["mode"], "both");
    assert_eq!(view["quality"]["inspection"]["benchmarks"], json!(["simple1"]));
    assert_eq!(view["quality"]["records"][0]["history"][0]["benchmark"], "simple1");
    let mut policy = view["quality"]["inspection"]["policy"].clone();
    policy["isolate"] = json!(true);
    assert!(!serde_json::from_value::<InspectionPolicy>(policy).unwrap().valid());
    assert_eq!(
        view["quality"]["records"][0]["history"][0]["visual"]["score"],
        8
    );
    assert!(!view.to_string().contains("CANARY"));
    pool["qualityMonitor"]["records"][0]["history"][0]["visual"]["score"] = json!(9);
    assert!(
        pool_view(&pool).unwrap()["quality"]["records"][0]["history"][0]["visual"]["score"]
            .is_null()
    );
    assert!(projection::png(&json!({"png":"CANARY"})).is_err());
    assert!(serde_json::from_value::<Query>(
        json!({"kind":"check","account":"abc","version":version,"confirmed":true,"url":"CANARY"})
    )
    .is_err());
}

#[tokio::test]
async fn synthetic_helper_receives_one_confirmed_run_and_projects_its_png() {
    use std::io::{BufRead, BufReader};
    use std::process::{Command, Stdio};
    if std::env::var("INSPECTION_MOCK_BRIDGE").as_deref() != Ok("1") {
        return;
    }
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../.github/inspection/mock-helper.mjs");
    let mut server = Command::new("node")
        .arg(path)
        .stdout(Stdio::piped())
        .stdin(Stdio::piped())
        .spawn()
        .unwrap();
    let mut line = String::new();
    BufReader::new(server.stdout.take().unwrap())
        .read_line(&mut line)
        .unwrap();
    let port = line.trim().parse::<u16>().unwrap();
    let origin = format!("http://127.0.0.1:{port}");
    let sms = execute(Query::SmsSettings {}, &origin).await.unwrap();
    assert_eq!(sms, json!({"providers":["自定义平台"],"limits":{"cents":45,"attempts":null}}));
    let restrict = json!({"kind":"restrictSms","confirmed":true,"original":sms["limits"],
        "limits":{"cents":45,"attempts":2}});
    let updated = execute(serde_json::from_value(restrict.clone()).unwrap(), &origin).await.unwrap();
    assert_eq!(updated["limits"]["attempts"], 2);
    assert!(!updated.to_string().contains("CANARY"));
    assert_eq!(execute(serde_json::from_value(restrict).unwrap(), &origin).await, Err("changed"));
    assert_eq!(execute(Query::StopSms { confirmed: false }, &origin).await, Err("invalid"));
    assert_eq!(execute(Query::StopSms { confirmed: true }, &origin).await.unwrap(), json!({"stopped":true}));
    let pool = execute(Query::Pool {}, &origin).await.unwrap();
    let ext = &pool["quality"]["inspection"];
    let create = json!({"kind":"createJob","confirmed":true,"email":"demo@example.invalid"});
    let job = execute(serde_json::from_value(create).unwrap(), &origin).await.unwrap();
    assert_eq!(job["status"],"queued");
    assert!(!job.to_string().contains("@") && !job.to_string().contains("CANARY"));
    assert_eq!(pool["auth"]["settings"]["intervalSeconds"],30);
    let test = json!({"kind":"judge","version":ext["version"],"source":"preset","model":"demo","test":true,"confirmed":true});
    let result=execute(serde_json::from_value(test).unwrap(),&origin).await.unwrap();
    assert_eq!(result["score"],7);
    assert!(!result.to_string().contains("CANARY"));
    let save = json!({"kind":"configure","version":ext["version"],"confirmed":true,"enabled":false,
        "edit":{"model":"mock","effort":"high","intervalMinutes":60,"bankMode":"builtin","concurrency":1},
        "policy":{"mode":"both","vision":true,"isolate":false,"restore":false,"threshold":6,"maxRetests":2,
        "confirmMinutes":5,"degradeThreshold":2,"recoverThreshold":2,"recoveryMinutes":10,"questionTimeoutSeconds":45}});
    let saved = execute(serde_json::from_value(save).unwrap(), &origin)
        .await
        .unwrap();
    let key = saved["quality"]["records"][0]["id"].as_str().unwrap();
    let version = &saved["quality"]["inspection"]["version"];
    let check =
        json!({"kind":"check","account":key,"previous":null,"version":version,"confirmed":true});
    let result = execute(serde_json::from_value(check.clone()).unwrap(), &origin)
        .await
        .unwrap();
    assert!(!result.to_string().contains("CANARY"));
    let round = &result["quality"]["records"][0]["history"][0];
    assert_eq!(round["passedCount"], 3);
    assert_eq!(round["visual"]["score"], 8);
    assert!(execute(serde_json::from_value(check).unwrap(), &origin)
        .await
        .is_err());
    let image = json!({"kind":"image","account":key,"runId":round["runId"]});
    let data = execute(serde_json::from_value(image).unwrap(), &origin)
        .await
        .unwrap();
    assert!(data["png"].as_str().unwrap().starts_with("iVBOR"));
    drop(server.stdin.take());
    assert!(server.wait().unwrap().success());
}

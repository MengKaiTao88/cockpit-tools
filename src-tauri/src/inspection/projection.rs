use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};

pub(super) fn digest(v: &Value) -> Option<&str> {
    v.as_str()
        .filter(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()))
}

pub(super) fn uuid(v: &Value) -> Option<Uuid> {
    Uuid::parse_str(v.as_str()?).ok()
}

fn source(v: &Value) -> Option<&str> {
    let value = v.as_str()?;
    let (host, name) = value.split_once(" / ")?;
    (host.len() <= 253
        && !host.is_empty()
        && host
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b".:-".contains(&c))
        && valid_model(name))
    .then_some(value)
}

fn plan(v: &Value) -> Option<Value> {
    let token = |v: &Value, max: usize| -> Option<String> {
        let text = v.as_str()?;
        (!text.is_empty()
            && text.len() <= max
            && text
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"_-".contains(&c)))
        .then(|| text.to_owned())
    };
    let questions = v["questions"]
        .as_array()?
        .iter()
        .map(|q| Some(json!({"id":token(&q["id"],80)?,"enabled":q["enabled"].as_bool()?})))
        .collect::<Option<Vec<_>>>()?;
    let groups = v["groups"]
        .as_array()?
        .iter()
        .enumerate()
        .map(|(i, g)| Some(json!({"id":token(&g["id"],80)?,"label":format!("助手分组 {}",i+1)})))
        .collect::<Option<Vec<_>>>()?;
    let daily = v["dailyTime"].as_str()?;
    let cron = v["cron"].as_str()?;
    let zone = v["timezone"].as_str()?;
    if daily.len() != 5
        || !daily.bytes().all(|c| c.is_ascii_digit() || c == b':')
        || cron.len() > 160
        || !cron
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b" ,-*/#?".contains(&c))
        || zone.len() > 80
        || !zone
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"_+-/".contains(&c))
        || questions.len() > 20
    {
        return None;
    }
    Some(
        json!({"questions":questions,"groups":groups,"scheduleType":code(&v["scheduleType"],"interval daily cron"),
      "dailyTime":daily,"cron":cron,"timezone":zone,"scheduleGroupId":token(&v["scheduleGroupId"],80)?}),
    )
}

pub(super) fn extension(v: &Value) -> Option<Value> {
    if v["schema"] != 2 {
        return None;
    }
    let policy: InspectionPolicy = serde_json::from_value(v["policy"].clone()).ok()?;
    if !policy.valid() {
        return None;
    }
    Some(
        json!({"version":digest(&v["version"])?,"initialized":v["initialized"].as_bool()?,
        "backendRun":v["backendRun"].as_str().filter(|s| super::backend::valid_run(s)),
        "plan":plan(&v["plan"]),
        "benchmarks":v["benchmarks"].as_array().into_iter().flatten()
            .filter_map(Value::as_str).filter(|id| benchmark(id)).take(32).collect::<Vec<_>>(),
        "judge": match v["judge"]["source"].as_str() {
            Some(choice @ ("local"|"preset"))=>json!({"source":choice,"preset":source(&v["judge"]["preset"])}),
            _=>Value::Null
        },
        "policy":policy, "provider":source(&v["provider"]), "needsReview":v["needsReview"]==true,
        "scopeChanged":v["scopeChanged"]==true,"targets":v["targets"].as_u64()?}),
    )
}

pub(super) fn visual(v: &Value) -> Value {
    if !v.is_object() {
        return Value::Null;
    }
    let mut safe = json!({"reason":code(&v["reason"],"missing_image unsafe_image vision_off invalid_score vision_error timeout auth_required quota rate_limit network_error incomplete model_capacity upstream_error"),
        "source":source(&v["source"]), "at":time(&v["at"]), "hasImage":v["hasImage"]==true,
        "tokens":metric(&v["tokens"]), "durationMs":metric(&v["durationMs"]),
        "rubric":code(&v["rubric"],"pelican-static-v1")});
    if v["reason"] != "scored" {
        return safe;
    }
    safe["reason"] = json!("invalid_score");
    if let (Some(parts), Some(findings)) = (v["parts"].as_array(), v["findings"].as_array()) {
        let codes=findings.iter().map(|f|code(f,"subject_clear subject_unclear wheels_correct wheel_missing frame_wrong posture_wrong posture_natural cropped complete")).collect::<Vec<_>>();
        let values = parts.iter().filter_map(Value::as_u64).collect::<Vec<_>>();
        if parts.len() == 4
            && values.len() == 4
            && values.iter().zip([3, 3, 2, 2]).all(|(p, max)| *p <= max)
            && Some(values.iter().sum::<u64>()) == v["score"].as_u64()
            && (1..=8).contains(&codes.len())
            && !codes.contains(&"unknown")
        {
            safe["reason"] = json!("scored");
            safe["score"] = v["score"].clone();
            safe["parts"] = json!(values);
            safe["findings"] = json!(codes);
        }
    }
    safe
}

pub(super) fn png(v: &Value) -> Result<Value> {
    let encoded = v["png"]
        .as_str()
        .filter(|s| s.len() <= 350000)
        .ok_or(INCOMPATIBLE)?;
    let bytes = STANDARD.decode(encoded).map_err(|_| INCOMPATIBLE)?;
    if bytes.len() < 32
        || !bytes.starts_with(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR")
        || bytes[16..20] != 480u32.to_be_bytes()
        || !(1..=960).contains(&u32::from_be_bytes(bytes[20..24].try_into().unwrap()))
    {
        return Err(INCOMPATIBLE);
    }
    Ok(json!({"png":encoded}))
}

pub(super) fn account<'a>(pool: &'a Value, kind: &str, key: &str) -> Result<&'a Value> {
    let mut rows = pool[kind]["records"]
        .as_array()
        .ok_or(INCOMPATIBLE)?
        .iter()
        .filter(|r| account_key(r).is_ok_and(|v| v == key));
    let row = rows.next().ok_or("changed")?;
    if rows.next().is_some() {
        return Err("changed");
    }
    Ok(row)
}

pub(super) fn transfers(status: &Value) -> Result<Value> {
    let jobs = status["jobs"].as_array().ok_or(INCOMPATIBLE)?;
    let rows = jobs
        .iter()
        .filter_map(|job| {
            let transfer = &job["transfer"];
            Some(json!({
                "job": uuid(&job["id"])?,
                "account": account_key(transfer).ok(),
                "status": code(&transfer["status"],"imported importing error"),
                "at": time(&transfer["updatedAt"])
            }))
        })
        .collect::<Vec<_>>();
    Ok(json!({"rows":rows,"ready":status["sourceReady"]==true}))
}

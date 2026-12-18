use super::*;
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Settings {
    interval_seconds: u16,
    cooldown_seconds: u32,
    max_attempts: u16,
    request_timeout_seconds: u16,
    login_timeout_seconds: u32,
}
impl Settings {
    fn valid(&self) -> bool {
        (5..=3600).contains(&self.interval_seconds)
            && self.cooldown_seconds <= 86400
            && self.max_attempts <= 1000
            && (1..=300).contains(&self.request_timeout_seconds)
            && self.login_timeout_seconds <= 86400
    }
}
pub(super) fn project(raw: &Value, auth: &mut Value) {
    if let Ok(s) = serde_json::from_value::<Settings>(raw["settings"].clone()) {
        if s.valid() {
            auth["settings"] = json!(s);
        }
    }
    let Some(history) = raw["history"].as_array() else {
        return;
    };
    if let (Some(rows), Some(views)) = (raw["records"].as_array(), auth["records"].as_array_mut()) {
        for (row, view) in rows.iter().zip(views) {
            let last = history
                .iter()
                .filter(|e| {
                    e["action"] == "started"
                        && e["accountId"] == row["accountId"]
                        && (row["jobId"].is_null() || e["jobId"] == row["jobId"])
                })
                .filter_map(|e| time(&e["at"]))
                .max();
            view["lastLoginAt"] = json!(last);
        }
    }
}
pub(super) fn body(
    view: &Value,
    original: &Value,
    settings: Settings,
    enabled: bool,
    check: bool,
    confirmed: bool,
) -> Result<Value> {
    if !confirmed {
        return Err("consent");
    }
    if !settings.valid() {
        return Err("invalid");
    }
    let current = &view["auth"];
    if current["running"] != false
        || (enabled && view["connected"] != true)
        || current["settings"].is_null()
        || original["settings"] != current["settings"]
        || original["enabled"] != current["enabled"]
        || (check
            && (!enabled || current["enabled"] != true || json!(settings) != current["settings"]))
    {
        return Err("changed");
    }
    Ok(json!({"enabled":enabled,"settings":settings}))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn matching_start_only_and_no_silent_enable() {
        let s = json!({"intervalSeconds":30,"cooldownSeconds":300,"maxAttempts":3,"requestTimeoutSeconds":20,"loginTimeoutSeconds":180});
        let mut auth = json!({"records":[{}],"running":false,"enabled":false});
        project(
            &json!({"settings":s,"records":[{"accountId":"A","jobId":"1"}],"history":[
            {"accountId":"A","jobId":"1","at":12,"action":"started"},{"accountId":"A","jobId":"2","at":14,"action":"started"},
            {"accountId":"B","jobId":"1","at":16,"action":"started"},{"accountId":"A","jobId":"1","at":18,"action":"failed"}]}),
            &mut auth,
        );
        assert_eq!(auth["records"][0]["lastLoginAt"], 12);
        let view = json!({"auth":auth,"connected":true});
        let settings = || serde_json::from_value(s.clone()).unwrap();
        assert!(body(&view, &auth, settings(), true, true, true).is_err());
        assert!(body(&view, &auth, settings(), true, false, false).is_err());
        assert!(body(&view, &auth, settings(), true, false, true).is_ok());
    }
}

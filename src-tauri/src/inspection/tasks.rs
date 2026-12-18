use super::*;
const KEY_SERVICE: &str = "CockpitInspection.desktop.sms.v1";
pub(super) fn address(email: &str) -> bool {
    let Some((name, domain)) = email.split_once('@') else {
        return false;
    };
    !name.is_empty()
        && name.len() <= 64
        && email.len() <= 254
        && domain.contains('.')
        && name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._+-".contains(&c))
        && domain
            .split('.')
            .all(|s| !s.is_empty() && s.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-'))
}
fn eligible(action: &str, current: &Value, updated: i64) -> bool {
    let prompt = matches!(
        current["status"].as_str(),
        Some("phone" | "phone_otp" | "email_otp" | "password" | "mfa_otp" | "reauth_required")
    );
    current["updated"] == updated
        && updated > 0
        && match action {
            "browser" => prompt,
            "cancel" => {
                prompt
                    || matches!(
                        current["status"].as_str(),
                        Some(
                            "queued"
                                | "starting"
                                | "working"
                                | "finalizing"
                                | "refreshing"
                                | "totp_setup_otp"
                        )
                    )
            }
            _ => false,
        }
}
fn valid_key(key: &str) -> bool {
    (8..=256).contains(&key.len())
        && key
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
}
pub(super) async fn execute(
    query: Query,
    client: &Client,
    origin: &str,
    token: &str,
) -> Result<Value> {
    static TASK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let _guard = TASK.try_lock().map_err(|_| "changed")?;
    let (_, header) = query.service();
    let post = |path: &str, body: Value| {
        read(
            client
                .post(format!("{origin}{path}"))
                .header(header, token)
                .timeout(Duration::from_secs(35))
                .json(&body),
            2 * 1024 * 1024,
        )
    };
    match query {
        Query::CreateJob {
            email,
            confirmed: true,
        } if address(&email) => {
            let result = post("/api/jobs", json!({"email":email})).await?;
            job_view(&result["job"], false)
        }
        Query::JobAction {
            id,
            action,
            updated,
            confirmed: true,
        } => {
            let path = format!("/api/jobs/{id}");
            let job = read(
                client.get(format!("{origin}{path}")).header(header, token),
                2 * 1024 * 1024,
            )
            .await?;
            let current = job_view(&job["job"], false)?;
            if current["id"] != id.to_string() || !eligible(&action, &current, updated) {
                return Err("changed");
            }
            let result = post(&format!("{path}/{action}"), json!({})).await?;
            let next = job_view(&result["job"], false)?;
            if next["id"] != id.to_string() {
                return Err(INCOMPATIBLE);
            }
            Ok(next)
        }
        Query::SmsProvider {
            provider,
            action,
            key,
            confirmed,
        } if matches!(provider.as_str(), "smsbower" | "hero-sms" | "grizzlysms") => {
            if !confirmed && action != "status" {
                return Err("consent");
            }
            let entry = keyring::Entry::new(KEY_SERVICE, &provider).map_err(|_| "storage")?;
            match action.as_str() {
                "save" => {
                    let value = key.filter(|k| valid_key(k)).ok_or("invalid")?;
                    entry.set_password(&value).map_err(|_| "storage")?;
                    Ok(json!({"saved":true}))
                }
                "delete" => {
                    entry.delete_credential().map_err(|_| "storage")?;
                    Ok(json!({"saved":false}))
                }
                "status" => match entry.get_password() {
                    Ok(value) => Ok(json!({"saved":valid_key(&value)})),
                    Err(keyring::Error::NoEntry) => Ok(json!({"saved":false})),
                    Err(_) => Err("storage"),
                },
                "test" => {
                    let credential = entry.get_password().map_err(|_| "storage")?;
                    if !valid_key(&credential) {
                        return Err("invalid");
                    }
                    let result = post(
                        "/api/sms-providers/smsbazaar/check",
                        json!({"config":{(provider.clone()):credential}}),
                    )
                    .await?;
                    let items = result["providers"].as_array().ok_or(INCOMPATIBLE)?;
                    if items.len() != 1
                        || items[0]["id"] != provider
                        || result["purchasesMade"] != 0
                    {
                        return Err(INCOMPATIBLE);
                    }
                    Ok(json!({"saved":true,"connected":items[0]["status"]=="ok"}))
                }
                _ => Err("invalid"),
            }
        }
        _ => Err("invalid"),
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn one_address_and_current_pending_task_only() {
        assert!(address("one+demo@example.invalid"));
        assert!(!address("one@example.invalid,two@example.invalid"));
        assert!(!address("a@example.invalid\n"));
        let row = json!({"updated":42,"status":"email_otp"});
        assert!(eligible("browser", &row, 42));
        assert!(!eligible("browser", &row, 41));
        assert!(!eligible("relogin", &row, 42));
        assert!(!eligible(
            "browser",
            &json!({"updated":42,"status":"completed"}),
            42
        ));
        assert!(!valid_key("example.invalid/redirect"));
    }
}

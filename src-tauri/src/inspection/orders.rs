use super::*;
use crate::modules::{codex_account, secure_account_storage as storage};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Order {
    id: String,
    shop: Option<String>,
    contact: Option<String>,
    ordered: Option<String>,
    paid: Option<String>,
    shipped: Option<String>,
}

fn digest(text: &str) -> String {
    format!("{:x}", Sha256::digest(text.as_bytes()))
}

fn merge(note: &str, version: &str, order: &Order) -> Result<Option<String>> {
    if !(3..=100).contains(&order.id.len())
        || !order
            .id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"_-".contains(&c))
    {
        return Err("invalid");
    }
    let mut lines = vec!["【订单信息】".to_owned(), format!("订单编号：{}", order.id)];
    if let Some(shop) = &order.shop {
        if shop.is_empty()
            || shop.chars().count() > 100
            || !shop
                .chars()
                .all(|c| c.is_alphanumeric() || " ._()（）·-".contains(c))
        {
            return Err("invalid");
        }
        lines.push(format!("店铺：{shop}"));
    }
    let identity = lines.join("\n");
    if let Some(email) = &order.contact {
        if !super::tasks::address(email) {
            return Err("invalid");
        }
        lines.push(format!("联系邮箱：{email}"));
    }
    for (label, at) in [
        ("下单时间", &order.ordered),
        ("付款时间", &order.paid),
        ("发货时间", &order.shipped),
    ] {
        if let Some(at) = at {
            let val = at.replace('T', " ");
            if ![16, 19].contains(&at.len())
                || at.chars().any(char::is_control)
                || chrono::NaiveDateTime::parse_from_str(
                    &val,
                    if val.len() == 16 {
                        "%Y-%m-%d %H:%M"
                    } else {
                        "%Y-%m-%d %H:%M:%S"
                    },
                )
                .is_err()
            {
                return Err("invalid");
            }
            lines.push(format!("{label}：{at}"));
        }
    }
    let section = lines.join("\n");
    let normalized_note = note.replace("\r\n", "\n");
    for normalized in normalized_note
        .split("\n\n")
        .map(|p| p.trim_start_matches('\n'))
    {
        if normalized == section {
            return Ok(None);
        }
        if normalized == identity || normalized.starts_with(&(identity.clone() + "\n")) {
            // A missing shop is distinct from an explicitly named source.
            if order.shop.is_some()
                || !normalized
                    .lines()
                    .nth(2)
                    .is_some_and(|l| l.starts_with("店铺："))
            {
                return Err("conflict");
            }
        }
    }
    if digest(note) != version {
        return Err("changed");
    }
    let next = if note.is_empty() {
        section
    } else {
        format!("{note}\n\n{section}")
    };
    if next.len() > 32768 {
        return Err("invalid");
    }
    Ok(Some(next))
}

pub(super) fn append(key: &str, version: &str, order: &Order) -> Result<Value> {
    let index = codex_account::load_account_index();
    let id = &index
        .accounts
        .iter()
        .find(|a| digest(&a.id) == key)
        .ok_or("changed")?
        .id;
    if !(1..=180).contains(&id.len())
        || !id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"_-".contains(&c))
    {
        return Err("invalid");
    }
    let root = crate::modules::account::get_data_dir().map_err(|_| "changed")?;
    let path = root.join("codex_accounts").join(format!("{id}.json"));
    let vault = storage::local_vault_key_path(&root);
    let original: Value =
        storage::read_account_file_readonly(&path, &vault).map_err(|_| "changed")?;
    let account = codex_account::load_account(id).ok_or("changed")?;
    if account.id != *id
        || original["id"].as_str() != Some(id.as_str())
        || account.official_registration_id.is_some()
        || account.authorization_status.as_deref() == Some("pending")
        || account.is_api_key_auth()
        || account.is_web_session_auth()
    {
        return Err("invalid");
    }
    let note = account.account_note.as_deref().unwrap_or_default();
    if original["account_note"].as_str() != account.account_note.as_deref() {
        return Err("changed");
    }
    let Some(next) = merge(note, version, order)? else {
        return Ok(json!({"result":"existing","version":version}));
    };
    // Compare the entire durable record inside the official file lock. Keep unknown fields intact.
    let mut updated = original.clone();
    updated["account_note"] = json!(next);
    storage::write_account_with_switch_time_check(&path, "codex", &updated, |previous| {
        if previous == Some(&original) {
            Ok(())
        } else {
            Err("changed".to_string())
        }
    })
    .map_err(|e| if e == "changed" { "changed" } else { "unknown" })?;
    let saved: Value = storage::read_account_file_readonly(&path, &vault).map_err(|_| "unknown")?;
    if saved["account_note"].as_str() != Some(next.as_str()) {
        return Err("unknown");
    }
    Ok(json!({"result":"saved","version":digest(&next)}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preserve_and_deduplicate() {
        let old = "第一行\n第二行";
        let order: Order = serde_json::from_value(json!({"id":"demo-01","shop":"测试"})).unwrap();
        let next = merge(old, &digest(old), &order).unwrap().unwrap();
        assert_eq!(
            next,
            "第一行\n第二行\n\n【订单信息】\n订单编号：demo-01\n店铺：测试"
        );
        assert_eq!(merge(&next, &digest(old), &order), Ok(None));
        let spaced = "  手写\r\n\r\n";
        let result = merge(spaced, &digest(spaced), &order).unwrap().unwrap();
        assert!(result.starts_with(spaced));
        assert_eq!(merge(&result, &digest(spaced), &order), Ok(None));
        assert_eq!(merge("不同", &digest(old), &order), Err("changed"));
    }
}

//! The personal launcher gives the sandbox two directories. Only the broker
//! writes replies. The request is entirely encoded in the filename: no file
//! contents, paths, origins or credentials are accepted from the client.
use super::*;
use std::path::Path;

fn request_name(query: &Query) -> Result<String> {
    match query {
        Query::Pool {} => Ok("pool".into()),
        Query::Jobs { page } => Ok(format!("jobs-{}", page.max(&1))),
        Query::Detail { id } => Ok(format!("detail-{id}")),
        Query::Image { account, run_id } if account.len() == 64
            && account.bytes().all(|b| b.is_ascii_hexdigit()) =>
            Ok(format!("image-{account}-{run_id}")),
        _ => Err("read_only"),
    }
}

fn project(query: Query, response: &Value) -> Result<Value> {
    let mut view = match query {
        Query::Pool {} => {
            let mut pool = pool_view(response)?;
            for row in pool["quality"]["records"].as_array_mut().ok_or(INCOMPATIBLE)? {
                row["canCheck"] = json!(false);
                row["canReconcile"] = json!(false);
            }
            for row in pool["auth"]["records"].as_array_mut().ok_or(INCOMPATIBLE)? {
                row["canAuthorize"] = json!(false);
                row["ticket"] = Value::Null;
            }
            pool
        }
        Query::Jobs { page } => {
            let rows = response["jobs"].as_array().ok_or(INCOMPATIBLE)?;
            let pagination = &response["pagination"];
            if pagination["page"] != json!(page.max(1)) { return Err(INCOMPATIBLE); }
            json!({"jobs":rows.iter().map(|j|job_view(j,false)).collect::<Result<Vec<_>>>()?,
                "total":pagination["total"].as_u64(),"page":pagination["page"], "pages":pagination["totalPages"].as_u64().ok_or(INCOMPATIBLE)?})
        }
        Query::Detail { id } => {
            let job = job_view(&response["job"], true)?;
            if job["id"] != id.to_string() { return Err(INCOMPATIBLE); }
            job
        }
        Query::Image { .. } => return projection::png(response),
        _ => return Err("read_only"),
    };
    view["readOnly"] = json!(true);
    Ok(view)
}

pub(super) async fn read(query: Query, root: &Path) -> Result<Value> {
    use std::fs;
    let op = request_name(&query)?;
    if !root.is_absolute() { return Err(OFFLINE); }
    let nonce = Uuid::new_v4();
    let ticket = root.join("requests").join(format!("{nonce}_{op}"));
    let reply = root.join("responses").join(format!("{nonce}.json"));
    fs::File::create_new(&ticket).map_err(|_| OFFLINE)?;
    let result = async {
        for _ in 0..130 {
            tokio::time::sleep(Duration::from_millis(50)).await;
            match fs::metadata(&reply) {
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
                Ok(m) if m.is_file() && m.len() <= 16 * 1024 * 1024 => {}
                _ => return Err(OFFLINE),
            }
            let bytes = fs::read(&reply).map_err(|_| OFFLINE)?;
            let doc: Value = serde_json::from_slice(&bytes).map_err(|_| INCOMPATIBLE)?;
            if doc["error"] == true { return Err(OFFLINE); }
            let mut result = project(query, &doc)?;
            result["updateState"] = json!(code(&doc["updateState"], "current checking staged unavailable blocked"));
            return Ok(result);
        }
        Err(OFFLINE)
    }.await;
    let _ = fs::remove_file(ticket);
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn read_only_protocol_blocks_changes_and_masks_details() {
        let id = Uuid::new_v4();
        let mutation = Query::Check { version: "v".into(), account: "sample".into(), confirmed: true, previous: None };
        assert_eq!(request_name(&mutation), Err("read_only"));
        assert_eq!(request_name(&Query::SmsSettings {}), Err("read_only"));
        assert_eq!(request_name(&Query::StopSms { confirmed: true }), Err("read_only"));
        assert!(request_name(&Query::Image { account: "../".into(), run_id: id }).is_err());
        let value = project(Query::Detail { id }, &json!({"job":{"id":id,
            "email":"d@example.invalid","smsStatus":"error","smsError":"短信超时 CANARY"}})).unwrap();
        assert_eq!(value["readOnly"], true);
        assert_eq!(value["delivery"], "送达情况未知");
        assert!(!value.to_string().contains("CANARY"));
        assert!(!value.to_string().contains("example.invalid"));
    }
}

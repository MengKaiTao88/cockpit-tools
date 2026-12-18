use super::*;
const BUNDLE: &str = include_str!(concat!(env!("OUT_DIR"), "/inspection.json"));

pub(super) async fn handle(action: &str, confirmed: bool) -> Result<Value> {
    if managed_dir().is_none() || BUNDLE == "{}" || !cfg!(windows) {
        return Err("unavailable");
    }
    let root = std::path::PathBuf::from(std::env::var_os("LOCALAPPDATA").ok_or("unavailable")?)
        .join("toSub2");
    let state = root.join("inspection-transitions");
    if action == "status" {
        let mode = if state.join("transition.lock").exists() {
            "pending"
        } else if state.join("unified.flag").exists() {
            "merged"
        } else {
            "original"
        };
        return Ok(json!({"state":mode}));
    }
    if !confirmed || !matches!(action, "backup" | "merge" | "restore") {
        return Err("invalid");
    }
    let _guard = WRITE.try_lock().map_err(|_| "changed")?;
    let config = std::fs::read_to_string(root.join("deployment.json")).map_err(|_| OFFLINE)?;
    let config: Value =
        serde_json::from_str(config.trim_start_matches('\u{feff}')).map_err(|_| INCOMPATIBLE)?;
    let node = std::path::Path::new(config["node"].as_str().ok_or(INCOMPATIBLE)?);
    if !node.is_absolute() || node.file_name().and_then(|s| s.to_str()) != Some("node.exe") {
        return Err(INCOMPATIBLE);
    }
    let base = root
        .join("cockpit-addon")
        .join("inspection")
        .join("managed");
    let folder = base.join(Uuid::new_v4().to_string());
    let files: std::collections::BTreeMap<String, String> =
        serde_json::from_str(BUNDLE).map_err(|_| INCOMPATIBLE)?;
    std::fs::create_dir_all(&base).map_err(|_| OFFLINE)?;
    std::fs::create_dir(&folder).map_err(|_| OFFLINE)?;
    for (name, text) in files {
        if name.starts_with('.')
            || !name
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
        {
            return Err(INCOMPATIBLE);
        }
        std::fs::write(folder.join(name), text).map_err(|_| OFFLINE)?;
    }
    let mut worker = tokio::process::Command::new(node);
    #[cfg(windows)]
    worker.creation_flags(0x08000000);
    let result = worker
        .current_dir(&folder)
        .arg(folder.join("windows.mjs"))
        .arg(action)
        .arg(std::env::current_exe().map_err(|_| OFFLINE)?)
        .env_remove("NODE_OPTIONS")
        .env_remove("NODE_PATH")
        .output()
        .await
        .map_err(|_| OFFLINE)?;
    if !result.status.success() {
        return Err("unconfirmed");
    }
    Ok(json!({"state":"complete"}))
}

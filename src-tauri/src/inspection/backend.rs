use super::*;
const BUNDLE: &str = include_str!(concat!(env!("OUT_DIR"), "/inspection.json"));

use std::path::{Path, PathBuf};
pub(super) fn valid_run(run: &str) -> bool {
    !run.is_empty()
        && run.len() <= 15
        && !run.starts_with('0')
        && run.bytes().all(|b| b.is_ascii_digit())
}
fn desktop_run() -> Option<String> {
    let exe = std::env::current_exe().ok()?;
    let id = exe.parent()?.file_name()?.to_str()?;
    valid_run(id).then(|| id.to_owned())
}
fn paths() -> Option<(PathBuf, PathBuf, String)> {
    if !cfg!(windows) || BUNDLE == "{}" || std::env::var_os("COCKPIT_INSPECTION_BRIDGE").is_some() {
        return None;
    }
    let managed = managed_dir()?;
    let root = std::path::PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("toSub2");
    Some((managed, root, desktop_run()?))
}
fn last_run(state: &Path) -> Option<String> {
    let run = std::fs::read_to_string(state.join("unified.flag")).ok()?;
    valid_run(run.trim()).then(|| run.trim().to_owned())
}
fn failed(state: &Path, run: &str) -> PathBuf {
    state.join(format!("sync-{run}.failed"))
}
fn needs_update(state: &Path, run: &str) -> bool {
    !state.join("transition.lock").exists()
        && !failed(state, run).exists()
        && last_run(state).is_some_and(|old| old.parse::<u64>().ok() < run.parse::<u64>().ok())
}
pub(crate) fn schedule_sync() {
    let Some((managed, root, run)) = paths() else {
        return;
    };
    let state = root.join("inspection-transitions");
    if !needs_update(&state, &run) {
        return;
    }
    // Let the launcher finish its trial and commit its signed receipt before touching the backend.
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(30)).await;
        while needs_update(&state, &run) {
            if !managed.join("active.flag").exists() || managed.join("maintenance.flag").exists() {
                return;
            }
            if !managed.join("trial.json").exists() {
                match handle("auto", true).await {
                    Ok(_) => return,
                    Err("waiting" | "changed") => {}
                    Err(_) => {
                        let _ = std::fs::write(failed(&state, &run), b"review");
                        return;
                    }
                }
            }
            tokio::time::sleep(Duration::from_secs(120)).await;
        }
    });
}
pub(super) async fn handle(action: &str, confirmed: bool) -> Result<Value> {
    let (managed, root, run) = paths().ok_or("unavailable")?;
    let state = root.join("inspection-transitions");
    if action == "status" {
        let mode = if state.join("transition.lock").exists() {
            "pending"
        } else if state.join("unified.flag").exists() {
            "merged"
        } else {
            "original"
        };
        let live = if mode == "merged" {
            execute(Query::Pool {}, "http://127.0.0.1:4401")
                .await
                .ok()
                .and_then(|p| {
                    p["quality"]["inspection"]["backendRun"]
                        .as_str()
                        .map(str::to_owned)
                })
        } else {
            None
        };
        return Ok(
            json!({"state":mode,"desktop":run,"number":option_env!("GITHUB_RUN_NUMBER"),"backend":live,"last":last_run(&state),
            "paused":failed(&state,&run).exists(),"scheduled":needs_update(&state,&run)}),
        );
    }
    if !confirmed || !matches!(action, "backup" | "merge" | "restore" | "auto") {
        return Err("invalid");
    }
    let _guard = WRITE.try_lock().map_err(|_| "changed")?;
    if managed.join("trial.json").exists()
        || managed.join("maintenance.flag").exists()
        || state.join("transition.lock").exists()
    {
        return Err("changed");
    }
    if action == "auto" && !needs_update(&state, &run) {
        return Ok(json!({"state":"current"}));
    }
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
    // These outcomes occur before any process is stopped or pointed at this directory.
    let outcome = std::str::from_utf8(&result.stdout).unwrap_or("").trim();
    if (result.status.code() == Some(2) && outcome == "waiting")
        || (result.status.success() && outcome == "current")
    {
        let _ = std::fs::remove_dir_all(&folder);
        if outcome == "waiting" {
            return Err("waiting");
        }
        return Ok(json!({"state":"current"}));
    }
    if !result.status.success() {
        return Err("unconfirmed");
    }
    if matches!(action, "auto" | "merge" | "restore") {
        let _ = std::fs::remove_file(failed(&state, &run));
    }
    Ok(json!({"state":"complete"}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_upgrade_an_existing_older_unified_service() {
        let dir = std::env::temp_dir().join(Uuid::new_v4().to_string());
        std::fs::create_dir(&dir).unwrap();
        assert!(!needs_update(&dir, "100"));
        for value in ["", "012", "bad", "100", "101", "1234567890123456"] {
            std::fs::write(dir.join("unified.flag"), value).unwrap();
            assert!(!needs_update(&dir, "100"));
        }
        std::fs::write(dir.join("unified.flag"), "99").unwrap();
        assert!(needs_update(&dir, "100"));
        std::fs::write(dir.join("transition.lock"), "pending").unwrap();
        assert!(!needs_update(&dir, "100"));
        std::fs::remove_file(dir.join("transition.lock")).unwrap();
        std::fs::write(failed(&dir, "100"), "review").unwrap();
        assert!(!needs_update(&dir, "100"));
        assert!(needs_update(&dir, "101"));
        std::fs::remove_dir_all(dir).unwrap();
    }
}

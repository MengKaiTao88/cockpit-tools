// Included in codex_local_access so port updates use the same leases, ownership
// checks, rollback and atomic writes as an explicit API service port change.
async fn ensure_gateway_matches_runtime_locked() -> Result<(), String> {
    let previous = gateway_runtime()
        .lock()
        .await
        .collection
        .as_ref()
        .map(|c| c.port);
    // Windows may briefly deny a loopback bind during an upgrade. Retry only
    // bind conflicts and leave the normal fallback and active-request guard intact.
    if cfg!(windows) && previous.is_some() {
        for delay in [250, 750, 1500] {
            match ensure_gateway_matches_runtime_once_locked().await {
                Err(e) if is_retryable_sidecar_bind_error(&e) => {
                    if !e.contains("os error 10013") && !e.contains("os error 10048") {
                        break;
                    }
                    tokio::time::sleep(std::time::Duration::from_millis(delay)).await;
                }
                result => return result,
            }
        }
    }
    ensure_gateway_with_fallback_locked().await?;
    if let Some(old) = previous {
        let runtime = gateway_runtime().lock().await;
        if runtime.actual_port.is_some_and(|port| port != old) && runtime.running {
            schedule_owned_port_sync(old);
            schedule_t3_port_sync(old);
        }
    }
    Ok(())
}

fn schedule_t3_port_sync(previous_port: u16) {
    if account::is_dev_profile() {
        return;
    }
    static SYNC: TokioMutex<()> = TokioMutex::const_new(());
    tauri::async_runtime::spawn(async move {
        let _guard = SYNC.lock().await;
        for delay in [0, 500, 2000] {
            tokio::time::sleep(std::time::Duration::from_millis(delay)).await;
            let current = {
                let runtime = gateway_runtime().lock().await;
                runtime
                    .collection
                    .clone()
                    .filter(|c| runtime.running && c.enabled && runtime.actual_port == Some(c.port))
            };
            let Some(current) = current else { return };
            let done = tokio::task::spawn_blocking(move || {
                use crate::modules::{t3code_account, t3code_instance};
                let mut states: Vec<_> = t3code_account::default_state_dir().into_iter().collect();
                if let Ok(store) = t3code_instance::load_instance_store() {
                    states.extend(store.instances.iter().map(|instance| {
                        t3code_account::state_dir_for_instance_root(Path::new(
                            &instance.user_data_dir,
                        ))
                    }));
                }
                let mut complete = true;
                for state in states {
                    if sync_t3_gateway_ports(&state, previous_port, &current).is_err() {
                        complete = false;
                    }
                }
                complete
            })
            .await;
            if matches!(done, Ok(true)) {
                emit_local_access_state_updated();
                return;
            }
        }
        logger::log_codex_api_warn(
            "[NativeAPI] T3 port sync deferred. Check managed provider settings.",
        );
    });
}

// T3 has its own active provider list. Only update a provider's exact managed
// home, never a shadow, a custom home or an old detached binding.
fn sync_t3_gateway_ports(
    state: &Path,
    previous_port: u16,
    current: &CodexLocalAccessCollection,
) -> Result<(), String> {
    use crate::modules::t3code_provider_bindings as t3;
    let _write = t3::reserve_provider_write(state)?;
    let settings = t3::read_t3_settings_json(state)?;
    let Some(entries) = settings.get("providerInstances").and_then(Value::as_object) else {
        return Ok(());
    };
    let root = state.join("providers").join("codex");
    let mut result = Ok(());
    for (id, entry) in entries {
        if entry["driver"].as_str() != Some(t3::DRIVER_CODEX)
            || entry["enabled"].as_bool() != Some(true)
            || id.is_empty()
            || !id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        {
            continue;
        }
        let Some(home) = entry["config"]["homePath"].as_str() else {
            continue;
        };
        let profile = root.join(id).join("cockpit-home");
        if normalize_profile_dir_key(&t3::effective_codex_home(Some(home), None))
            != normalize_profile_dir_key(&profile)
            || !profile.join(TAKEOVER_OWNERSHIP_FILE).is_file()
            || !fs::canonicalize(&profile).is_ok_and(|actual| {
                fs::canonicalize(state).is_ok_and(|base| {
                    actual
                        == base
                            .join("providers")
                            .join("codex")
                            .join(id)
                            .join("cockpit-home")
                })
            })
        {
            continue;
        }
        if let Err(error) = sync_owned_profile_port(&profile, previous_port, current) {
            result = Err(error);
        }
    }
    result
}

#[cfg(test)]
mod port_inspection {
    use super::*;

    #[test]
    fn sync_enabled_owned_t3_homes_only() {
        let temp = tempfile::tempdir().unwrap();
        let state = temp.path();
        let root = state.join("providers").join("codex");
        let current: CodexLocalAccessCollection = serde_json::from_value(json!({
            "enabled": true, "port": 2456, "apiKey": "fixture", "accountIds": [],
            "createdAt": 1, "updatedAt": 1,
        }))
        .unwrap();
        let provider = CODEX_LOCAL_ACCESS_RUNTIME_PROVIDER_ID;
        let old = format!("model_provider = '{provider}'\n[model_providers.{provider}]\nbase_url = 'http://127.0.0.1:1455/v1'\nexperimental_bearer_token = 'fixture'\n");
        let mut settings = json!({"providerInstances": {}});
        let ids = [
            "codex",
            "disabled",
            "custom",
            "edited",
            "unmarked",
            "another_key",
        ];
        for id in ids {
            let profile = root.join(id).join("cockpit-home");
            fs::create_dir_all(&profile).unwrap();
            let path = profile_config_path(&profile);
            fs::write(
                &path,
                old.replace(
                    "fixture",
                    if id == "another_key" {
                        "other"
                    } else {
                        "fixture"
                    },
                ),
            )
            .unwrap();
            if id != "unmarked" {
                remember_takeover_ownership(&profile).unwrap();
            }
            if id == "edited" {
                fs::write(&path, old.replace("1455", "3555")).unwrap();
            }
            settings["providerInstances"][id] = json!({
                "driver": "codex", "enabled": id != "disabled",
                "config": { "homePath": if id == "custom" { state.join("custom") } else { profile } }
            });
        }
        fs::write(
            crate::modules::t3code_account::settings_path_for_state_dir(state),
            settings.to_string(),
        )
        .unwrap();
        sync_t3_gateway_ports(state, 1455, &current).unwrap();
        for id in ids {
            let config =
                fs::read_to_string(profile_config_path(&root.join(id).join("cockpit-home")))
                    .unwrap();
            assert_eq!(
                config.contains(&build_collection_base_url(&current)),
                id == "codex",
                "{id}"
            );
            if id == "edited" {
                assert!(config.contains("3555"));
            }
        }
    }
}

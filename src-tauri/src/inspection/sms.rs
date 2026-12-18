//! The console owns provider credentials. Only project known labels and limits.
use super::*;

pub(super) fn provider(id: &Value) -> Option<&'static str> {
    match id.as_str()? {
        "smsbazaar" => Some("SMSBazaar"),
        "luban" => Some("LubanSMS"),
        "smsbower" => Some("SMSBower"),
        "custom" => Some("自定义平台"),
        _ => None,
    }
}

fn providers(bootstrap: &Value) -> Vec<&'static str> {
    let mut labels = vec![];
    if let Some(items) = bootstrap["features"]["smsProviders"].as_array() {
        for label in items.iter().filter_map(|p| provider(&p["id"])) {
            if !labels.contains(&label) {
                labels.push(label);
            }
        }
    }
    labels
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Limits {
    cents: u16,
    attempts: Option<u16>,
}

impl Limits {
    fn parse(doc: &Value) -> Result<Self> {
        let price = doc["maxPriceCny"].as_f64().ok_or(INCOMPATIBLE)? * 100.;
        let cents = price.round() as u16;
        if !(1..=10000).contains(&cents) || (price - f64::from(cents)).abs() > 1e-7 {
            return Err(INCOMPATIBLE);
        }
        let attempts = match doc.get("maxAttempts").ok_or(INCOMPATIBLE)? {
            Value::Null => None,
            value => Some(
                value
                    .as_u64()
                    .filter(|n| (1..=10000).contains(n))
                    .ok_or(INCOMPATIBLE)? as u16,
            ),
        };
        Ok(Self { cents, attempts })
    }

    fn patch(self, next: Self) -> Result<Value> {
        if next == self || !(1..=self.cents).contains(&next.cents) {
            return Err("invalid");
        }
        let mut patch = json!({});
        if next.cents != self.cents {
            patch["maxPriceCny"] = json!(f64::from(next.cents) / 100.);
        }
        if next.attempts != self.attempts {
            let n = next.attempts.ok_or("invalid")?;
            if !(1..=self.attempts.unwrap_or(10000)).contains(&n) {
                return Err("invalid");
            }
            patch["maxAttempts"] = json!(n);
        }
        Ok(patch)
    }
}

#[derive(Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Strategy {
    balance_retry_seconds: u16,
    memory_failure_limit: u16,
    price_order: String,
}
impl Strategy {
    fn parse(value: &Value) -> Option<Self> {
        serde_json::from_value::<Self>(value.clone())
            .ok()
            .filter(|s| {
                (1..=3600).contains(&s.balance_retry_seconds)
                    && (1..=1000).contains(&s.memory_failure_limit)
                    && matches!(s.price_order.as_str(), "asc" | "desc")
            })
    }
}
pub(super) async fn execute(
    query: Query,
    client: &Client,
    origin: &str,
    token: &str,
    bootstrap: &Value,
) -> Result<Value> {
    static WRITE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let (_, header) = query.service();
    let url = format!("{origin}/api/sms-policy");
    let current = || read(client.get(&url).header(header, token), 4096);
    match query {
        Query::SmsSettings {} => {
            let settings = current().await?;
            let mut result =
                json!({"providers": providers(bootstrap), "limits": Limits::parse(&settings)?});
            if let Some(policy) = Strategy::parse(&settings) {
                result["policy"] = json!(policy);
            }
            Ok(result)
        }
        Query::SmsPolicy {
            original,
            policy,
            confirmed: true,
        } => {
            let _guard = WRITE.try_lock().map_err(|_| "changed")?;
            let before = current().await?;
            if Strategy::parse(&before) != Some(original)
                || Strategy::parse(&json!(policy)).as_ref() != Some(&policy)
            {
                return Err("changed");
            }
            let after = read(client.post(&url).header(header, token).json(&policy), 4096).await?;
            if Strategy::parse(&after).as_ref() != Some(&policy)
                || Limits::parse(&before)? != Limits::parse(&after)?
            {
                return Err("changed");
            }
            Ok(
                json!({"providers": providers(bootstrap), "limits":Limits::parse(&after)?,"policy":policy}),
            )
        }
        Query::RestrictSms {
            original,
            limits,
            confirmed: true,
        } => {
            let _guard = WRITE.try_lock().map_err(|_| "changed")?;
            if Limits::parse(&current().await?)? != original {
                return Err("changed");
            }
            let patch = original.patch(limits)?;
            let response = read(client.post(&url).header(header, token).json(&patch), 4096).await?;
            if Limits::parse(&response)? != limits {
                return Err("changed");
            }
            Ok(json!({"limits": limits, "providers": providers(bootstrap)}))
        }
        Query::StopSms { confirmed: true } => {
            let _guard = WRITE.try_lock().map_err(|_| "changed")?;
            let reply = read(
                client
                    .post(format!("{origin}/api/sms-automation"))
                    .header(header, token)
                    .json(&json!({"enabled":false})),
                4096,
            )
            .await?;
            if reply["enabled"] != false {
                return Err(INCOMPATIBLE);
            }
            Ok(json!({"stopped": true}))
        }
        _ => Err("invalid"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_known_platform_names_and_valid_limits_are_projected() {
        let bootstrap = json!({"features":{"smsProviders":[
            {"id":"custom","name":"CANARY","fields":["CANARY"]},{"id":"CANARY"},{"id":"custom"}
        ]}});
        assert_eq!(providers(&bootstrap), vec!["自定义平台"]);
        for invalid in [
            json!({}),
            json!({"maxPriceCny":1}),
            json!({"maxPriceCny":0.001,"maxAttempts":null}),
            json!({"maxPriceCny":1,"maxAttempts":0}),
            json!({"maxPriceCny":1,"maxAttempts":1.5}),
        ] {
            assert!(Limits::parse(&invalid).is_err());
        }
    }

    #[test]
    fn patches_cannot_raise_or_remove_limits() {
        let base =
            Limits::parse(&json!({"maxPriceCny":0.29,"maxAttempts":null,"key":"CANARY"})).unwrap();
        let reduced = Limits {
            cents: 29,
            attempts: Some(2),
        };
        assert_eq!(base.patch(reduced).unwrap(), json!({"maxAttempts":2}));
        assert_eq!(
            reduced
                .patch(Limits {
                    cents: 19,
                    ..reduced
                })
                .unwrap(),
            json!({"maxPriceCny":0.19})
        );
        for invalid in [
            base,
            reduced,
            Limits {
                cents: 30,
                ..reduced
            },
            Limits {
                cents: 0,
                ..reduced
            },
            Limits {
                attempts: Some(0),
                ..reduced
            },
            Limits {
                attempts: Some(3),
                ..reduced
            },
        ] {
            assert!(reduced.patch(invalid).is_err());
        }
        assert!(serde_json::from_value::<Query>(
            json!({"kind":"stopSms","confirmed":true,"enabled":true})
        )
        .is_err());
    }
}

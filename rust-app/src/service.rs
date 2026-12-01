use crate::demo::DemoProvider;
use crate::grpc_client::{
    bool_field, f32_list, f64_field, f64_list, i64_field, msg_field, str_field, str_list,
    StarlinkGrpcClient,
};
use crate::types::{
    AlignmentInfo, AppSettings, ConnectionState, DataSourceMode, DishAction, DishAlert, GpsInfo,
    HistorySeries, MeshNodeInfo, ObstructionMapData, OutageEvent, ReadyStates, RouterInfo,
    SnowMeltMode, SpeedTestPhase, SpeedTestProgress, SpeedTestResult, SpeedTestTarget,
    StarlinkSnapshot, UsageStats, UsageTracker, WifiClientInfo,
};
use prost_reflect::{DynamicMessage, ReflectMessage, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::{mpsc, watch, Mutex};

pub enum ServiceCommand {
    UpdateSettings(AppSettings),
    DishAction(DishAction, tokio::sync::oneshot::Sender<Result<(), String>>),
    ResetUsage(String),
}

fn unwrap_ring_f64(arr: Vec<f64>, current: i64) -> Vec<f64> {
    if arr.is_empty() {
        return arr;
    }
    let len = arr.len() as i64;
    let idx = (((current % len) + len) % len) as usize;
    let mut out = Vec::with_capacity(arr.len());
    out.extend_from_slice(&arr[idx..]);
    out.extend_from_slice(&arr[..idx]);
    if out.len() > 300 {
        out.split_off(out.len() - 300)
    } else {
        out
    }
}

pub fn spawn_telemetry_service(
    initial_settings: AppSettings,
) -> (
    watch::Receiver<StarlinkSnapshot>,
    mpsc::UnboundedSender<ServiceCommand>,
) {
    let mut demo = DemoProvider::new();
    let initial = demo.next_snapshot(None);
    let (tx, rx) = watch::channel(initial);
    let (cmd_tx, mut cmd_rx) = mpsc::unbounded_channel::<ServiceCommand>();

    tokio::spawn(async move {
        let mut settings = initial_settings;
        let mut dish_client = StarlinkGrpcClient::new(settings.dish_address.clone());
        let mut router_client = StarlinkGrpcClient::new("192.168.1.1:9000");

        let mut last_history = HistorySeries::default();
        let mut last_obs_map: Option<ObstructionMapData> = None;
        let mut last_self_test = "UNKNOWN".to_string();
        let mut last_router: Option<RouterInfo> = None;
        let mut usage = UsageTracker::load();
        let mut client_prev: HashMap<String, (u64, u64, Instant)> = HashMap::new();
        let mut last_tick_at = Instant::now();
        let mut tick: u64 = 0;

        loop {
            while let Ok(cmd) = cmd_rx.try_recv() {
                match cmd {
                    ServiceCommand::UpdateSettings(next) => {
                        dish_client.set_address(&next.dish_address);
                        settings = next;
                    }
                    ServiceCommand::ResetUsage(scope) => {
                        usage.reset(&scope);
                    }
                    ServiceCommand::DishAction(action, reply) => {
                        let is_demo = tx.borrow().is_demo;
                        let res = handle_dish_action(
                            &action,
                            is_demo,
                            &mut dish_client,
                            &mut router_client,
                            &mut demo,
                            &mut last_obs_map,
                        )
                        .await;
                        let _ = reply.send(res);
                    }
                }
            }

            tick += 1;

            let mut snap = if settings.data_source == DataSourceMode::Demo {
                demo.next_snapshot(None)
            } else {
                match dish_client.call_field("get_status", None, 2200).await {
                    Ok(resp) => {
                        if tick % 3 == 1 || last_history.downlink_bps.is_empty() {
                            if let Ok(h_resp) =
                                dish_client.call_field("get_history", None, 3000).await
                            {
                                if let Some(ref h) = msg_field(&h_resp, "dish_get_history") {
                                    let current = i64_field(h, "current");
                                    let outages = match h.get_field_by_name("outages").as_deref() {
                                        Some(Value::List(list)) => list
                                            .iter()
                                            .filter_map(|v| match v {
                                                Value::Message(m) => Some(OutageEvent {
                                                    cause: str_field(m, "cause"),
                                                    start_timestamp_ns: i64_field(m, "start_timestamp_ns"),
                                                    duration_ns: i64_field(m, "duration_ns")
                                                        .max(0)
                                                        as u64,
                                                    did_switch: bool_field(m, "did_switch"),
                                                }),
                                                _ => None,
                                            })
                                            .rev()
                                            .take(25)
                                            .collect(),
                                        _ => Vec::new(),
                                    };
                                    last_history = HistorySeries {
                                        downlink_bps: unwrap_ring_f64(
                                            f64_list(h, "downlink_throughput_bps"),
                                            current,
                                        ),
                                        uplink_bps: unwrap_ring_f64(
                                            f64_list(h, "uplink_throughput_bps"),
                                            current,
                                        ),
                                        ping_latency_ms: unwrap_ring_f64(
                                            f64_list(h, "pop_ping_latency_ms"),
                                            current,
                                        ),
                                        ping_drop_rate: unwrap_ring_f64(
                                            f64_list(h, "pop_ping_drop_rate"),
                                            current,
                                        ),
                                        power_watts: unwrap_ring_f64(
                                            f64_list(h, "power_in"),
                                            current,
                                        ),
                                        outages,
                                    };
                                }
                            }
                        }

                        if tick % 15 == 1 || last_obs_map.is_none() {
                            if let Ok(m_resp) = dish_client
                                .call_field("dish_get_obstruction_map", None, 3500)
                                .await
                            {
                                if let Some(ref m) = msg_field(&m_resp, "dish_get_obstruction_map") {
                                    let snr = f32_list(m, "snr");
                                    if !snr.is_empty() {
                                        last_obs_map = Some(ObstructionMapData {
                                            num_rows: i64_field(m, "num_rows").max(1) as usize,
                                            num_cols: i64_field(m, "num_cols").max(1) as usize,
                                            snr,
                                        });
                                    }
                                }
                            }
                        }

                        if tick % 30 == 1 || last_self_test == "UNKNOWN" {
                            if let Ok(d_resp) =
                                dish_client.call_field("get_diagnostics", None, 3000).await
                            {
                                if let Some(ref d) = msg_field(&d_resp, "dish_get_diagnostics") {
                                    let st = str_field(d, "hardware_self_test");
                                    if !st.is_empty() {
                                        last_self_test = st;
                                    }
                                }
                            }
                        }

                        if tick % 5 == 1 || last_router.is_none() {
                            if let Ok(w_resp) =
                                router_client.call_field("get_status", None, 1800).await
                            {
                                if let Some(ref w) = msg_field(&w_resp, "wifi_get_status") {
                                    if let Some(ref dev) = msg_field(w, "device_info") {
                                        let now_inst = Instant::now();
                                        let mut mesh_nodes: Vec<MeshNodeInfo> = Vec::new();
                                        let main_id = str_field(dev, "id");
                                        mesh_nodes.push(MeshNodeInfo {
                                            device_id: if main_id.is_empty() {
                                                "Main Router".to_string()
                                            } else {
                                                main_id
                                            },
                                            display_name: "Main Router".to_string(),
                                            hardware_version: str_field(dev, "hardware_version"),
                                            role: "CONTROLLER".to_string(),
                                            last_seen: "Online".to_string(),
                                        });

                                        let clients = match w.get_field_by_name("clients").as_deref()
                                        {
                                            Some(Value::List(list)) => list
                                                .iter()
                                                .filter_map(|v| match v {
                                                    Value::Message(cl) => {
                                                        let mac = str_field(cl, "mac_address");
                                                        let name = {
                                                            let n = str_field(cl, "name");
                                                            if !n.is_empty() {
                                                                n
                                                            } else {
                                                                let g = str_field(cl, "given_name");
                                                                if !g.is_empty() {
                                                                    g
                                                                } else {
                                                                    mac.clone()
                                                                }
                                                            }
                                                        };
                                                        let sig = if cl
                                                            .get_field_by_name("signal_strength")
                                                            .is_some()
                                                        {
                                                            Some(f64_field(cl, "signal_strength"))
                                                        } else {
                                                            None
                                                        };
                                                        let snr = if cl.get_field_by_name("snr").is_some() {
                                                            Some(f64_field(cl, "snr"))
                                                        } else {
                                                            None
                                                        };
                                                        let role = str_field(cl, "role");
                                                        let client_id = cl
                                                            .get_field_by_name("client_id")
                                                            .map(|_| i64_field(cl, "client_id"))
                                                            .filter(|&x| x > 0);
                                                        let assoc_s = cl
                                                            .get_field_by_name("associated_time_s")
                                                            .map(|_| i64_field(cl, "associated_time_s"))
                                                            .filter(|&x| x > 0);

                                                        let rx_stats = msg_field(cl, "rx_stats");
                                                        let tx_stats = msg_field(cl, "tx_stats");
                                                        let rx_bytes = rx_stats
                                                            .as_ref()
                                                            .map(|r| i64_field(r, "bytes").max(0) as u64)
                                                            .unwrap_or(0);
                                                        let tx_bytes = tx_stats
                                                            .as_ref()
                                                            .map(|t| i64_field(t, "bytes").max(0) as u64)
                                                            .unwrap_or(0);
                                                        let bw = rx_stats
                                                            .as_ref()
                                                            .map(|r| i64_field(r, "bandwidth_mhz"))
                                                            .filter(|&b| b > 0)
                                                            .or_else(|| {
                                                                tx_stats
                                                                    .as_ref()
                                                                    .map(|t| i64_field(t, "bandwidth_mhz"))
                                                                    .filter(|&b| b > 0)
                                                            });

                                                        let (rx_bps, tx_bps) = if !mac.is_empty() {
                                                            if let Some((prx, ptx, pt)) = client_prev.get(&mac) {
                                                                let dt = now_inst.duration_since(*pt).as_secs_f64();
                                                                if dt > 0.2 {
                                                                    let drx = rx_bytes.saturating_sub(*prx) as f64 * 8.0 / dt;
                                                                    let dtx = tx_bytes.saturating_sub(*ptx) as f64 * 8.0 / dt;
                                                                    (drx, dtx)
                                                                } else {
                                                                    (0.0, 0.0)
                                                                }
                                                            } else {
                                                                (0.0, 0.0)
                                                            }
                                                        } else {
                                                            (0.0, 0.0)
                                                        };
                                                        if !mac.is_empty() && (rx_bytes > 0 || tx_bytes > 0) {
                                                            client_prev.insert(mac.clone(), (rx_bytes, tx_bytes, now_inst));
                                                        }

                                                        let connected_to = {
                                                            let up = str_field(cl, "upstream_mac");
                                                            if up.is_empty() {
                                                                "Main Router".to_string()
                                                            } else {
                                                                up
                                                            }
                                                        };

                                                        if role.contains("MESH") || role.contains("REPEATER") {
                                                            mesh_nodes.push(MeshNodeInfo {
                                                                device_id: mac.clone(),
                                                                display_name: name.clone(),
                                                                hardware_version: str_field(cl, "iface"),
                                                                role: role.clone(),
                                                                last_seen: "Online".to_string(),
                                                            });
                                                        }

                                                        Some(WifiClientInfo {
                                                            name,
                                                            mac_address: mac,
                                                            ip_address: str_field(cl, "ip_address"),
                                                            iface: str_field(cl, "iface"),
                                                            signal_strength: sig,
                                                            client_id,
                                                            role,
                                                            connected_to,
                                                            snr,
                                                            channel_width_mhz: bw,
                                                            rx_bytes,
                                                            tx_bytes,
                                                            rx_bps,
                                                            tx_bps,
                                                            associated_time_s: assoc_s,
                                                        })
                                                    }
                                                    _ => None,
                                                })
                                                .collect(),
                                            _ => Vec::new(),
                                        };
                                        last_router = Some(RouterInfo {
                                            hardware_version: str_field(dev, "hardware_version"),
                                            software_version: str_field(dev, "software_version"),
                                            public_ipv4: str_field(w, "public_ipv4"),
                                            wan_ipv4: str_field(w, "ipv4_wan_address"),
                                            clients,
                                            mesh_nodes,
                                        });
                                    }
                                }
                            }
                        }

                        map_status_to_snapshot(
                            &resp,
                            &last_history,
                            last_obs_map.clone(),
                            last_self_test.clone(),
                            last_router.clone(),
                        )
                    }
                    Err(err) => {
                        let mut prev = tx.borrow().clone();
                        prev.is_demo = false;
                        prev.reachable = false;
                        prev.state = ConnectionState::Disconnected;
                        prev.downlink_bps = 0.0;
                        prev.uplink_bps = 0.0;
                        prev.pop_ping_latency_ms = 0.0;
                        prev.error_message = Some(format!(
                            "Unable to reach Starlink dish ({err})"
                        ));
                        prev
                    }
                }
            };

            let dt_s = last_tick_at.elapsed().as_secs_f64().clamp(0.1, 10.0);
            last_tick_at = Instant::now();
            usage.record_uptime(
                dt_s,
                matches!(snap.state, ConnectionState::Online | ConnectionState::Demo),
            );
            if snap.reachable {
                usage.record(dt_s, snap.downlink_bps, snap.uplink_bps, snap.power_watts);
                if tick % 5 == 0 {
                    usage.save();
                }
            }
            snap.usage = usage.snapshot();

            let _ = tx.send(snap);
            let sleep_ms = if settings.gaming_mode {
                settings.poll_interval_ms.max(3000)
            } else {
                settings.poll_interval_ms.max(500)
            };
            tokio::time::sleep(Duration::from_millis(sleep_ms)).await;
        }
    });

    (rx, cmd_tx)
}

async fn handle_dish_action(
    action: &DishAction,
    is_demo: bool,
    client: &mut StarlinkGrpcClient,
    router_client: &mut StarlinkGrpcClient,
    demo: &mut DemoProvider,
    last_obs_map: &mut Option<ObstructionMapData>,
) -> Result<(), String> {
    if is_demo {
        match action {
            DishAction::Stow(s) => demo.set_stowed(*s),
            DishAction::SetSnowMelt(m) => demo.set_snow_melt(*m),
            DishAction::ClearObstructionMap => demo.reset_map(),
            _ => {}
        }
        return Ok(());
    }

    match action {
        DishAction::Stow(stow) => {
            let mut sub = client
                .req_submessage("dish_stow")
                .ok_or("Missing dish_stow")?;
            if let Some(f) = sub.descriptor().get_field_by_name("unstow") {
                sub.set_field(&f, Value::Bool(!*stow));
            }
            client.call_field("dish_stow", Some(sub), 5000).await?;
        }
        DishAction::Reboot => {
            client.call_field("reboot", None, 5000).await?;
        }
        DishAction::RebootRouter => {
            router_client.call_field("reboot", None, 5000).await?;
        }
        DishAction::FactoryResetRouter => {
            router_client.call_field("factory_reset", None, 5000).await?;
        }
        DishAction::ClearObstructionMap => {
            client
                .call_field("dish_clear_obstruction_map", None, 5000)
                .await?;
            *last_obs_map = None;
        }
        DishAction::SetSnowMelt(mode) => {
            let mut sub = client
                .req_submessage("dish_set_config")
                .ok_or("Missing dish_set_config")?;
            let cfg_field = sub
                .descriptor()
                .get_field_by_name("dish_config")
                .ok_or("Missing dish_config")?;
            let cfg_desc = cfg_field
                .kind()
                .as_message()
                .ok_or("dish_config not message")?
                .clone();
            let mut cfg = DynamicMessage::new(cfg_desc);
            let mode_val = match mode {
                SnowMeltMode::Auto => 0,
                SnowMeltMode::AlwaysOn => 1,
                SnowMeltMode::AlwaysOff => 2,
            };
            if let Some(f) = cfg.descriptor().get_field_by_name("snow_melt_mode") {
                cfg.set_field(&f, Value::EnumNumber(mode_val));
            }
            if let Some(f) = cfg.descriptor().get_field_by_name("apply_snow_melt_mode") {
                cfg.set_field(&f, Value::Bool(true));
            }
            sub.set_field(&cfg_field, Value::Message(cfg));
            client.call_field("dish_set_config", Some(sub), 5000).await?;
        }
        DishAction::SetDishUpdateConfig {
            reboot_hour,
            defer_updates,
        } => {
            let mut sub = client
                .req_submessage("dish_set_config")
                .ok_or("Missing dish_set_config")?;
            let cfg_field = sub
                .descriptor()
                .get_field_by_name("dish_config")
                .ok_or("Missing dish_config")?;
            let cfg_desc = cfg_field
                .kind()
                .as_message()
                .ok_or("dish_config not message")?
                .clone();
            let mut cfg = DynamicMessage::new(cfg_desc);
            if let Some(hour) = reboot_hour {
                if let Some(f) = cfg.descriptor().get_field_by_name("swupdate_reboot_hour") {
                    cfg.set_field(&f, Value::I32(*hour));
                }
                if let Some(f) = cfg
                    .descriptor()
                    .get_field_by_name("apply_swupdate_reboot_hour")
                {
                    cfg.set_field(&f, Value::Bool(true));
                }
            }
            if let Some(defer) = defer_updates {
                if let Some(f) = cfg
                    .descriptor()
                    .get_field_by_name("swupdate_three_day_deferral_enabled")
                {
                    cfg.set_field(&f, Value::Bool(*defer));
                }
                if let Some(f) = cfg
                    .descriptor()
                    .get_field_by_name("apply_swupdate_three_day_deferral_enabled")
                {
                    cfg.set_field(&f, Value::Bool(true));
                }
            }
            sub.set_field(&cfg_field, Value::Message(cfg));
            client.call_field("dish_set_config", Some(sub), 5000).await?;
        }
        DishAction::SetDishPowerSave {
            enabled,
            start_minutes,
            duration_minutes,
        } => {
            let mut sub = client
                .req_submessage("dish_set_config")
                .ok_or("Missing dish_set_config")?;
            let cfg_field = sub
                .descriptor()
                .get_field_by_name("dish_config")
                .ok_or("Missing dish_config")?;
            let cfg_desc = cfg_field
                .kind()
                .as_message()
                .ok_or("dish_config not message")?
                .clone();
            let mut cfg = DynamicMessage::new(cfg_desc);
            if let Some(f) = cfg.descriptor().get_field_by_name("power_save_mode") {
                cfg.set_field(&f, Value::Bool(*enabled));
            }
            if let Some(f) = cfg.descriptor().get_field_by_name("apply_power_save_mode") {
                cfg.set_field(&f, Value::Bool(true));
            }
            if let Some(f) = cfg.descriptor().get_field_by_name("power_save_start_minutes") {
                cfg.set_field(&f, Value::U32((*start_minutes).max(0) as u32));
            }
            if let Some(f) = cfg.descriptor().get_field_by_name("apply_power_save_start_minutes") {
                cfg.set_field(&f, Value::Bool(true));
            }
            if let Some(f) = cfg.descriptor().get_field_by_name("power_save_duration_minutes") {
                cfg.set_field(&f, Value::U32((*duration_minutes).max(0) as u32));
            }
            if let Some(f) = cfg.descriptor().get_field_by_name("apply_power_save_duration_minutes") {
                cfg.set_field(&f, Value::Bool(true));
            }
            sub.set_field(&cfg_field, Value::Message(cfg));
            client.call_field("dish_set_config", Some(sub), 5000).await?;
        }
        DishAction::SetRouterDns { nameservers } => {
            let cur_resp = router_client
                .call_field("wifi_get_config", None, 4000)
                .await?;
            let cur_cfg = msg_field(&cur_resp, "wifi_get_config")
                .and_then(|w| msg_field(&w, "wifi_config"))
                .ok_or("Router did not return wifi_config")?;

            let mut sub = router_client
                .req_submessage("wifi_set_config")
                .ok_or("Missing wifi_set_config")?;
            let cfg_field = sub
                .descriptor()
                .get_field_by_name("wifi_config")
                .ok_or("Missing wifi_config")?;
            let mut new_cfg = cur_cfg;
            if let Some(f) = new_cfg.descriptor().get_field_by_name("nameservers") {
                let vals = nameservers
                    .iter()
                    .filter(|s| !s.trim().is_empty())
                    .map(|s| Value::String(s.trim().to_string()))
                    .collect();
                new_cfg.set_field(&f, Value::List(vals));
            }
            if let Some(f) = new_cfg.descriptor().get_field_by_name("apply_nameservers") {
                new_cfg.set_field(&f, Value::Bool(true));
            }
            sub.set_field(&cfg_field, Value::Message(new_cfg));
            router_client
                .call_field("wifi_set_config", Some(sub), 5000)
                .await?;
        }
        DishAction::SetRouterWifi { ssids } => {
            let cur_resp = router_client
                .call_field("wifi_get_config", None, 4000)
                .await?;
            let cur_cfg = msg_field(&cur_resp, "wifi_get_config")
                .and_then(|w| msg_field(&w, "wifi_config"))
                .ok_or("Router did not return wifi_config")?;

            let mut sub = router_client
                .req_submessage("wifi_set_config")
                .ok_or("Missing wifi_set_config")?;
            let cfg_field = sub
                .descriptor()
                .get_field_by_name("wifi_config")
                .ok_or("Missing wifi_config")?;
            let mut new_cfg = cur_cfg;

            if let Some(nets_field) = new_cfg.descriptor().get_field_by_name("networks") {
                if let Some(Value::List(mut nets)) = new_cfg.get_field(&nets_field).into_owned().into() {
                    for net_val in nets.iter_mut() {
                        if let Value::Message(net_msg) = net_val {
                            if let Some(bss_field) = net_msg.descriptor().get_field_by_name("basic_service_sets") {
                                if let Value::List(mut bss_list) = net_msg.get_field(&bss_field).into_owned() {
                                    for bss_val in bss_list.iter_mut() {
                                        if let Value::Message(bss_msg) = bss_val {
                                            let band = str_field(bss_msg, "band");
                                            let bssid = str_field(bss_msg, "bssid");
                                            for (key, new_ssid) in ssids {
                                                if (key == &band || key == &bssid) && !new_ssid.trim().is_empty() {
                                                    if let Some(sf) = bss_msg.descriptor().get_field_by_name("ssid") {
                                                        bss_msg.set_field(&sf, Value::String(new_ssid.trim().to_string()));
                                                    }
                                                }
                                            }
                                        }
                                    }
                                    net_msg.set_field(&bss_field, Value::List(bss_list));
                                }
                            }
                        }
                    }
                    new_cfg.set_field(&nets_field, Value::List(nets));
                }
            }
            if let Some(f) = new_cfg.descriptor().get_field_by_name("apply_networks") {
                new_cfg.set_field(&f, Value::Bool(true));
            }
            sub.set_field(&cfg_field, Value::Message(new_cfg));
            router_client
                .call_field("wifi_set_config", Some(sub), 5000)
                .await?;
        }
        DishAction::SetRouterBypass { enabled } => {
            let cur_resp = router_client
                .call_field("wifi_get_config", None, 4000)
                .await?;
            let cur_cfg = msg_field(&cur_resp, "wifi_get_config")
                .and_then(|w| msg_field(&w, "wifi_config"))
                .ok_or("Router did not return wifi_config")?;

            let mut sub = router_client
                .req_submessage("wifi_set_config")
                .ok_or("Missing wifi_set_config")?;
            let cfg_field = sub
                .descriptor()
                .get_field_by_name("wifi_config")
                .ok_or("Missing wifi_config")?;
            let mut new_cfg = cur_cfg;
            if let Some(f) = new_cfg.descriptor().get_field_by_name("bypass_mode") {
                new_cfg.set_field(&f, Value::Bool(*enabled));
            }
            if let Some(f) = new_cfg.descriptor().get_field_by_name("apply_bypass_mode") {
                new_cfg.set_field(&f, Value::Bool(true));
            }
            sub.set_field(&cfg_field, Value::Message(new_cfg));
            router_client
                .call_field("wifi_set_config", Some(sub), 5000)
                .await?;
        }
    }
    Ok(())
}

fn map_status_to_snapshot(
    resp: &DynamicMessage,
    history: &HistorySeries,
    obstruction_map: Option<ObstructionMapData>,
    self_test: String,
    router: Option<RouterInfo>,
) -> StarlinkSnapshot {
    let status = msg_field(resp, "dish_get_status");
    let Some(ref s) = status else {
        return DemoProvider::new().next_snapshot(Some("Empty dish_get_status".to_string()));
    };

    let dev_opt = msg_field(s, "device_info");
    let dev_state_opt = msg_field(s, "device_state");
    let obs_opt = msg_field(s, "obstruction_stats");
    let align_opt = msg_field(s, "alignment_stats");
    let gps_opt = msg_field(s, "gps_stats");
    let ready_opt = msg_field(s, "ready_states");
    let alerts_opt = msg_field(s, "alerts");
    let cfg_opt = msg_field(s, "config");

    let dev = dev_opt.as_ref();
    let dev_state = dev_state_opt.as_ref();
    let obs = obs_opt.as_ref();
    let align = align_opt.as_ref();
    let gps = gps_opt.as_ref();
    let ready = ready_opt.as_ref();
    let alerts_msg = alerts_opt.as_ref();
    let cfg = cfg_opt.as_ref();

    let uptime_seconds = dev_state
        .map(|d| i64_field(d, "uptime_s").max(0) as u64)
        .unwrap_or(0);

    let ready_states = ReadyStates {
        scp: ready.map(|r| bool_field(r, "scp")).unwrap_or(false),
        l1l2: ready.map(|r| bool_field(r, "l1l2")).unwrap_or(false),
        xphy: ready.map(|r| bool_field(r, "xphy")).unwrap_or(false),
        aap: ready.map(|r| bool_field(r, "aap")).unwrap_or(false),
        rf: ready.map(|r| bool_field(r, "rf")).unwrap_or(false),
    };

    let stowed = bool_field(s, "stow_requested");
    let ping_drop = f64_field(s, "pop_ping_drop_rate");
    let obs_pct = obs.map(|o| f64_field(o, "fraction_obstructed")).unwrap_or(0.0);
    let currently_obs = obs
        .map(|o| bool_field(o, "currently_obstructed"))
        .unwrap_or(false);

    let state = if stowed {
        ConnectionState::Stowed
    } else if uptime_seconds < 60 && !ready_states.rf {
        ConnectionState::Booting
    } else if ping_drop >= 0.9 || (!ready_states.scp && !ready_states.l1l2) {
        ConnectionState::Searching
    } else if currently_obs || obs_pct > 0.08 {
        ConnectionState::Obstructed
    } else {
        ConnectionState::Online
    };

    let mut alerts = Vec::new();
    if let Some(a) = alerts_msg {
        let checks = [
            ("motors_stuck", "Motors stuck"),
            ("thermal_throttle", "Thermal throttling"),
            ("thermal_shutdown", "Thermal shutdown"),
            ("mast_not_near_vertical", "Mast not vertical"),
            ("unexpected_location", "Unexpected location"),
            ("slow_ethernet_speeds", "Slow Ethernet link (<1 Gbps)"),
            ("roaming", "Roaming active"),
            ("install_pending", "Software update ready"),
            ("is_heating", "Snow melt heating active"),
        ];
        for (k, lbl) in checks {
            if bool_field(a, k) {
                alerts.push(DishAlert {
                    key: k.to_string(),
                    label: lbl.to_string(),
                });
            }
        }
    }

    let snow_str = cfg.map(|c| str_field(c, "snow_melt_mode")).unwrap_or_default();
    let snow_melt_mode = match snow_str.as_str() {
        "ALWAYS_ON" => SnowMeltMode::AlwaysOn,
        "ALWAYS_OFF" => SnowMeltMode::AlwaysOff,
        _ => SnowMeltMode::Auto,
    };

    let power_watts = history.power_watts.last().copied().unwrap_or(0.0);

    StarlinkSnapshot {
        is_demo: false,
        reachable: true,
        state,
        error_message: None,
        dish_id: dev.map(|d| str_field(d, "id")).unwrap_or_default(),
        hardware_version: dev
            .map(|d| str_field(d, "hardware_version"))
            .unwrap_or_default(),
        software_version: dev
            .map(|d| str_field(d, "software_version"))
            .unwrap_or_default(),
        country_code: dev
            .map(|d| str_field(d, "country_code"))
            .unwrap_or_else(|| "--".to_string()),
        bootcount: dev.map(|d| i64_field(d, "bootcount")).unwrap_or(0),
        uptime_seconds,
        downlink_bps: f64_field(s, "downlink_throughput_bps"),
        uplink_bps: f64_field(s, "uplink_throughput_bps"),
        pop_ping_latency_ms: f64_field(s, "pop_ping_latency_ms"),
        pop_ping_drop_rate: ping_drop,
        power_watts,
        hardware_self_test: self_test,
        is_snr_above_noise_floor: bool_field(s, "is_snr_above_noise_floor"),
        eth_speed_mbps: i64_field(s, "eth_speed_mbps"),
        class_of_service: str_field(s, "class_of_service"),
        connected_routers: str_list(s, "connected_routers"),
        snow_melt_mode,
        fraction_obstructed: obs_pct,
        obs_valid_seconds: obs
            .map(|o| i64_field(o, "valid_s").max(0) as u64)
            .unwrap_or(0),
        obs_patches_valid: obs.map(|o| i64_field(o, "patches_valid")).unwrap_or(0),
        obs_map_valid: obs.map(|o| bool_field(o, "map_valid")).unwrap_or(false),
        alignment: AlignmentInfo {
            has_actuators: align
                .map(|a| str_field(a, "has_actuators") == "HAS_ACTUATORS_YES")
                .unwrap_or(false),
            tilt_angle_deg: align.map(|a| f64_field(a, "tilt_angle_deg")).unwrap_or(0.0),
            boresight_azimuth_deg: align
                .map(|a| f64_field(a, "boresight_azimuth_deg"))
                .unwrap_or_else(|| f64_field(s, "boresight_azimuth_deg")),
            boresight_elevation_deg: align
                .map(|a| f64_field(a, "boresight_elevation_deg"))
                .unwrap_or_else(|| f64_field(s, "boresight_elevation_deg")),
            desired_azimuth_deg: align
                .map(|a| f64_field(a, "desired_boresight_azimuth_deg"))
                .unwrap_or(0.0),
            desired_elevation_deg: align
                .map(|a| f64_field(a, "desired_boresight_elevation_deg"))
                .unwrap_or(0.0),
            attitude_uncertainty_deg: align
                .map(|a| f64_field(a, "attitude_uncertainty_deg"))
                .unwrap_or(0.0),
            attitude_estimation_state: align
                .map(|a| str_field(a, "attitude_estimation_state"))
                .unwrap_or_default(),
            actuator_state: align
                .map(|a| str_field(a, "actuator_state"))
                .filter(|x| !x.is_empty())
                .unwrap_or_else(|| "ACTUATOR_STATE_IDLE".to_string()),
            mobility_class: {
                let m = str_field(s, "mobility_class");
                if m.is_empty() { "STATIONARY".to_string() } else { m }
            },
        },
        gps: GpsInfo {
            valid: gps.map(|g| bool_field(g, "gps_valid")).unwrap_or(false),
            sats: gps.map(|g| i64_field(g, "gps_sats")).unwrap_or(0),
        },
        ready_states,
        alerts,
        history: history.clone(),
        obstruction_map,
        router,
        usage: UsageStats::default(),
        seconds_until_swupdate_reboot_possible: s
            .get_field_by_name("seconds_until_swupdate_reboot_possible")
            .map(|_| i64_field(s, "seconds_until_swupdate_reboot_possible")),
    }
}

pub struct SpeedTestManager {
    pub progress: Arc<Mutex<SpeedTestProgress>>,
    pub history: Arc<Mutex<Vec<SpeedTestResult>>>,
    cancel_flag: Arc<AtomicBool>,
}

impl SpeedTestManager {
    pub fn new() -> Self {
        Self {
            progress: Arc::new(Mutex::new(SpeedTestProgress::default())),
            history: Arc::new(Mutex::new(Vec::new())),
            cancel_flag: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn cancel(&self) {
        self.cancel_flag.store(true, Ordering::Relaxed);
    }

    pub fn start(
        &self,
        target: SpeedTestTarget,
        is_demo: bool,
        dish_rx: watch::Receiver<StarlinkSnapshot>,
    ) {
        let progress = self.progress.clone();
        let history = self.history.clone();
        let cancel_flag = self.cancel_flag.clone();
        cancel_flag.store(false, Ordering::Relaxed);

        tokio::spawn(async move {
            {
                let mut p = progress.lock().await;
                if p.running {
                    return;
                }
                *p = SpeedTestProgress {
                    running: true,
                    target,
                    phase: SpeedTestPhase::Latency,
                    progress_pct: 5.0,
                    ..Default::default()
                };
            }

            let dish_rx_for_bloat = dish_rx.clone();
            let res = if is_demo {
                run_demo_speedtest(target, &progress, &cancel_flag).await
            } else {
                match target {
                    SpeedTestTarget::Router => {
                        run_router_speedtest(&progress, &cancel_flag, dish_rx).await
                    }
                    SpeedTestTarget::Mlab => run_mlab_speedtest(&progress, &cancel_flag).await,
                    SpeedTestTarget::Fast => run_fast_speedtest(&progress, &cancel_flag).await,
                    SpeedTestTarget::Cloudflare => {
                        run_device_speedtest(&progress, &cancel_flag).await
                    }
                }
            };

            match res {
                Ok((lat, dl, ul)) => {
                    let loaded_lat = {
                        let p_lat = progress.lock().await.loaded_latency_ms;
                        let dish_lat = dish_rx_for_bloat.borrow().pop_ping_latency_ms;
                        p_lat.unwrap_or_else(|| if dish_lat > 0.0 { dish_lat } else { lat })
                    };
                    let grade = compute_bufferbloat_grade(lat, loaded_lat);
                    let mut p = progress.lock().await;
                    *p = SpeedTestProgress {
                        running: false,
                        target,
                        phase: SpeedTestPhase::Complete,
                        progress_pct: 100.0,
                        current_mbps: 0.0,
                        latency_ms: Some(lat),
                        loaded_latency_ms: Some(loaded_lat),
                        bufferbloat_grade: Some(grade),
                        download_mbps: Some(dl),
                        upload_mbps: Some(ul),
                        error: None,
                    };
                    let mut h = history.lock().await;
                    h.insert(
                        0,
                        SpeedTestResult {
                            timestamp_label: current_hms(),
                            target,
                            latency_ms: lat,
                            download_mbps: dl,
                            upload_mbps: ul,
                        },
                    );
                    h.truncate(12);
                }
                Err(err) => {
                    let mut p = progress.lock().await;
                    p.running = false;
                    p.phase = SpeedTestPhase::Error;
                    p.error = Some(err);
                }
            }
        });
    }
}

fn compute_bufferbloat_grade(idle_ms: f64, loaded_ms: f64) -> String {
    let delta = (loaded_ms - idle_ms).max(0.0);
    if delta <= 15.0 {
        "A+".to_string()
    } else if delta <= 35.0 {
        "A".to_string()
    } else if delta <= 60.0 {
        "B".to_string()
    } else if delta <= 100.0 {
        "C".to_string()
    } else if delta <= 180.0 {
        "D".to_string()
    } else {
        "F".to_string()
    }
}

fn current_hms() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let s = secs % 60;
    let m = (secs / 60) % 60;
    let h = (secs / 3600) % 24;
    format!("{h:02}:{m:02}:{s:02} UTC")
}

async fn run_demo_speedtest(
    target: SpeedTestTarget,
    progress: &Arc<Mutex<SpeedTestProgress>>,
    cancel: &Arc<AtomicBool>,
) -> Result<(f64, f64, f64), String> {
    let lat = 33.4;
    tokio::time::sleep(Duration::from_millis(450)).await;
    let mut dl = 0.0;
    for i in 1..=10 {
        if cancel.load(Ordering::Relaxed) {
            return Err("Speed test cancelled".to_string());
        }
        dl = 122.0 + (i as f64 * 0.5).sin() * 18.0;
        let mut p = progress.lock().await;
        p.phase = SpeedTestPhase::Download;
        p.progress_pct = 12.0 + (i as f32 / 10.0) * 43.0;
        p.latency_ms = Some(lat);
        p.current_mbps = dl;
        p.download_mbps = Some(dl);
        drop(p);
        tokio::time::sleep(Duration::from_millis(80)).await;
    }
    let mut ul = 0.0;
    for i in 1..=8 {
        if cancel.load(Ordering::Relaxed) {
            return Err("Speed test cancelled".to_string());
        }
        ul = 19.5 + (i as f64 * 0.6).cos() * 3.5;
        let mut p = progress.lock().await;
        p.phase = SpeedTestPhase::Upload;
        p.progress_pct = 56.0 + (i as f32 / 8.0) * 42.0;
        p.current_mbps = ul;
        p.upload_mbps = Some(ul);
        drop(p);
        tokio::time::sleep(Duration::from_millis(80)).await;
    }
    let _ = target;
    Ok((lat, dl, ul))
}

async fn run_router_speedtest(
    progress: &Arc<Mutex<SpeedTestProgress>>,
    cancel: &Arc<AtomicBool>,
    dish_rx: watch::Receiver<StarlinkSnapshot>,
) -> Result<(f64, f64, f64), String> {
    let mut client = StarlinkGrpcClient::new("192.168.1.1:9000");
    let mut rpc_fut = Box::pin(client.call_field("speed_test", None, 45000));
    let start = Instant::now();
    let mut peak_dl = 0.0f64;
    let mut peak_ul = 0.0f64;

    let resp = loop {
        if cancel.load(Ordering::Relaxed) {
            return Err("Speed test cancelled".to_string());
        }
        tokio::select! {
            res = &mut rpc_fut => {
                break res.map_err(|e| format!("Router speed test unavailable ({e}). Try Cloudflare mode."))?;
            }
            _ = tokio::time::sleep(Duration::from_millis(300)) => {
                let snap = dish_rx.borrow().clone();
                let dl_mbps = snap.downlink_bps / 1_000_000.0;
                let ul_mbps = snap.uplink_bps / 1_000_000.0;
                if dl_mbps > peak_dl { peak_dl = dl_mbps; }
                if ul_mbps > peak_ul { peak_ul = ul_mbps; }

                let elapsed = start.elapsed().as_secs_f32();
                let pct = (10.0 + (elapsed / 20.0).min(1.0) * 85.0).min(95.0);
                let is_uploading = ul_mbps > dl_mbps && elapsed > 6.0;

                let mut p = progress.lock().await;
                p.phase = if is_uploading { SpeedTestPhase::Upload } else { SpeedTestPhase::Download };
                p.progress_pct = pct;
                p.current_mbps = if is_uploading { ul_mbps } else { dl_mbps };
                if snap.pop_ping_latency_ms > 0.0 {
                    p.latency_ms = Some(snap.pop_ping_latency_ms);
                }
                if peak_dl > 0.0 { p.download_mbps = Some(peak_dl); }
                if is_uploading && peak_ul > 0.0 { p.upload_mbps = Some(peak_ul); }
            }
        }
    };
    let st_opt = msg_field(&resp, "speed_test");
    let st = st_opt.as_ref().ok_or("Empty speed_test response")?;
    let rs_opt = msg_field(st, "router_speedtest");
    let rs = rs_opt.as_ref();
    let dl = f64_field(st, "download_mbps")
        .max(rs.map(|r| f64_field(r, "download_mbps")).unwrap_or(0.0));
    let ul = f64_field(st, "upload_mbps")
        .max(rs.map(|r| f64_field(r, "upload_mbps")).unwrap_or(0.0));
    let lat = f64_field(st, "latency_ms")
        .max(rs.map(|r| f64_field(r, "latency_ms")).unwrap_or(0.0));
    Ok((lat, dl, ul))
}

async fn run_device_speedtest(
    progress: &Arc<Mutex<SpeedTestProgress>>,
    cancel: &Arc<AtomicBool>,
) -> Result<(f64, f64, f64), String> {
    let http = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    // 1. Latency
    let mut rtts = Vec::with_capacity(4);
    for _ in 0..4 {
        if cancel.load(Ordering::Relaxed) {
            return Err("Speed test cancelled".to_string());
        }
        let t0 = Instant::now();
        let _ = http
            .get("https://speed.cloudflare.com/__down?bytes=0")
            .send()
            .await
            .map_err(|e| e.to_string())?;
        rtts.push(t0.elapsed().as_secs_f64() * 1000.0);
    }
    rtts.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let lat = rtts[rtts.len() / 2];

    // 2. Download (6 parallel streams, 8s, discard 1.5s warmup)
    let dl = measure_download(&http, lat, progress, cancel).await?;
    // 3. Upload (4 parallel streams, 7s, discard 1.5s warmup)
    let ul = measure_upload(&http, lat, dl, progress, cancel).await?;

    Ok((lat, dl, ul))
}

async fn run_fast_speedtest(
    progress: &Arc<Mutex<SpeedTestProgress>>,
    cancel: &Arc<AtomicBool>,
) -> Result<(f64, f64, f64), String> {
    use std::sync::atomic::AtomicU64;

    let http = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    let api_url = "https://api.fast.com/netflix/speedtest/v2?https=true&token=YXNkZmFzZGxmbnNkYWZoYXNkZmhrYWxm&urlCount=5";
    let body: serde_json::Value = http
        .get(api_url)
        .send()
        .await
        .map_err(|e| format!("Fast.com lookup failed: {e}"))?
        .json()
        .await
        .map_err(|e| format!("Fast.com parse failed: {e}"))?;

    let urls: Vec<String> = body
        .get("targets")
        .and_then(|t| t.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| item.get("url").and_then(|u| u.as_str()).map(String::from))
                .collect()
        })
        .unwrap_or_default();

    if urls.is_empty() {
        return Err("No Fast.com CDN targets returned".to_string());
    }

    // Latency probe
    let mut rtts = Vec::with_capacity(3);
    for _ in 0..3 {
        if cancel.load(Ordering::Relaxed) {
            return Err("Speed test cancelled".to_string());
        }
        let t0 = Instant::now();
        let _ = http
            .get(&urls[0])
            .header("Range", "bytes=0-0")
            .send()
            .await
            .map_err(|e| e.to_string())?;
        rtts.push(t0.elapsed().as_secs_f64() * 1000.0);
    }
    rtts.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let lat = rtts[rtts.len() / 2];

    let total_bytes = Arc::new(AtomicU64::new(0));
    let steady_bytes = Arc::new(AtomicU64::new(0));
    let start = Instant::now();
    let duration = Duration::from_millis(8000);
    let warmup = Duration::from_millis(1500);

    let mut handles = Vec::new();
    for idx in 0..5 {
        let client = http.clone();
        let tb = total_bytes.clone();
        let sb = steady_bytes.clone();
        let c = cancel.clone();
        let target_url = urls[idx % urls.len()].clone();
        handles.push(tokio::spawn(async move {
            while !c.load(Ordering::Relaxed) && start.elapsed() < duration {
                if let Ok(mut resp) = client.get(&target_url).send().await {
                    while let Ok(Some(chunk)) = resp.chunk().await {
                        let len = chunk.len() as u64;
                        tb.fetch_add(len, Ordering::Relaxed);
                        if start.elapsed() >= warmup {
                            sb.fetch_add(len, Ordering::Relaxed);
                        }
                        if c.load(Ordering::Relaxed) || start.elapsed() >= duration {
                            break;
                        }
                    }
                } else {
                    break;
                }
            }
        }));
    }

    while start.elapsed() < duration && !cancel.load(Ordering::Relaxed) {
        let elapsed = start.elapsed();
        let mbps = if elapsed > warmup + Duration::from_millis(200) {
            (steady_bytes.load(Ordering::Relaxed) as f64 * 8.0)
                / (elapsed - warmup).as_secs_f64()
                / 1_000_000.0
        } else {
            (total_bytes.load(Ordering::Relaxed) as f64 * 8.0)
                / elapsed.as_secs_f64().max(0.1)
                / 1_000_000.0
        };
        let pct = 15.0 + (elapsed.as_secs_f32() / duration.as_secs_f32()).min(1.0) * 40.0;
        {
            let mut p = progress.lock().await;
            p.phase = SpeedTestPhase::Download;
            p.progress_pct = pct;
            p.latency_ms = Some(lat);
            p.current_mbps = mbps;
            p.download_mbps = Some(mbps);
        }
        tokio::time::sleep(Duration::from_millis(80)).await;
    }

    for h in handles {
        let _ = h.await;
    }
    if cancel.load(Ordering::Relaxed) {
        return Err("Speed test cancelled".to_string());
    }

    let elapsed = start.elapsed();
    let dl = if elapsed > warmup + Duration::from_millis(300) {
        (steady_bytes.load(Ordering::Relaxed) as f64 * 8.0)
            / (elapsed - warmup).as_secs_f64()
            / 1_000_000.0
    } else {
        (total_bytes.load(Ordering::Relaxed) as f64 * 8.0)
            / elapsed.as_secs_f64().max(0.1)
            / 1_000_000.0
    };

    // Upload phase against Fast.com OpenConnect CDN URLs
    let ul_total = Arc::new(AtomicU64::new(0));
    let ul_steady = Arc::new(AtomicU64::new(0));
    let ul_start = Instant::now();
    let ul_dur = Duration::from_millis(7000);
    let ul_payload = bytes::Bytes::from(vec![b'a'; 512 * 1024]); // 512 KB chunk

    let mut ul_handles = Vec::new();
    for idx in 0..4 {
        let client = http.clone();
        let tb = ul_total.clone();
        let sb = ul_steady.clone();
        let c = cancel.clone();
        let target_url = urls[idx % urls.len()].clone();
        let body = ul_payload.clone();
        ul_handles.push(tokio::spawn(async move {
            while !c.load(Ordering::Relaxed) && ul_start.elapsed() < ul_dur {
                if client.post(&target_url).body(body.clone()).send().await.is_ok() {
                    let len = body.len() as u64;
                    tb.fetch_add(len, Ordering::Relaxed);
                    if ul_start.elapsed() >= warmup {
                        sb.fetch_add(len, Ordering::Relaxed);
                    }
                } else {
                    break;
                }
            }
        }));
    }

    while ul_start.elapsed() < ul_dur && !cancel.load(Ordering::Relaxed) {
        let elapsed = ul_start.elapsed();
        let mbps = if elapsed > warmup + Duration::from_millis(200) {
            (ul_steady.load(Ordering::Relaxed) as f64 * 8.0)
                / (elapsed - warmup).as_secs_f64()
                / 1_000_000.0
        } else {
            (ul_total.load(Ordering::Relaxed) as f64 * 8.0)
                / elapsed.as_secs_f64().max(0.1)
                / 1_000_000.0
        };
        let pct = 56.0 + (elapsed.as_secs_f32() / ul_dur.as_secs_f32()).min(1.0) * 42.0;
        {
            let mut p = progress.lock().await;
            p.phase = SpeedTestPhase::Upload;
            p.progress_pct = pct;
            p.latency_ms = Some(lat);
            p.download_mbps = Some(dl);
            p.current_mbps = mbps;
            p.upload_mbps = Some(mbps);
        }
        tokio::time::sleep(Duration::from_millis(80)).await;
    }

    for h in ul_handles {
        let _ = h.await;
    }
    if cancel.load(Ordering::Relaxed) {
        return Err("Speed test cancelled".to_string());
    }

    let ul_elapsed = ul_start.elapsed();
    let ul = if ul_elapsed > warmup + Duration::from_millis(300) {
        (ul_steady.load(Ordering::Relaxed) as f64 * 8.0)
            / (ul_elapsed - warmup).as_secs_f64()
            / 1_000_000.0
    } else {
        (ul_total.load(Ordering::Relaxed) as f64 * 8.0)
            / ul_elapsed.as_secs_f64().max(0.1)
            / 1_000_000.0
    };

    Ok((lat, dl, ul))
}

async fn run_mlab_speedtest(
    progress: &Arc<Mutex<SpeedTestProgress>>,
    cancel: &Arc<AtomicBool>,
) -> Result<(f64, f64, f64), String> {
    use futures_util::{SinkExt, StreamExt};
    use tokio_tungstenite::tungstenite::{client::IntoClientRequest, Message};

    let http = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    let locate: serde_json::Value = http
        .get("https://locate.measurementlab.net/v2/nearest/ndt/ndt7")
        .send()
        .await
        .map_err(|e| format!("M-Lab locate failed: {e}"))?
        .json()
        .await
        .map_err(|e| format!("M-Lab parse failed: {e}"))?;

    let first = locate
        .get("results")
        .and_then(|r| r.as_array())
        .and_then(|a| a.first())
        .ok_or("No M-Lab servers available")?;

    let dl_url = first
        .get("urls")
        .and_then(|u| u.get("wss:///ndt/v7/download"))
        .and_then(|s| s.as_str())
        .ok_or("Missing M-Lab download URL")?
        .to_string();

    let ul_url = first
        .get("urls")
        .and_then(|u| u.get("wss:///ndt/v7/upload"))
        .and_then(|s| s.as_str())
        .ok_or("Missing M-Lab upload URL")?
        .to_string();

    // 1. Download via ndt7 WebSocket
    let mut dl_req = dl_url.into_client_request().map_err(|e| e.to_string())?;
    dl_req.headers_mut().insert(
        "Sec-WebSocket-Protocol",
        "net.measurementlab.ndt.v7".parse().unwrap(),
    );

    let (mut ws_dl, _) = tokio_tungstenite::connect_async(dl_req)
        .await
        .map_err(|e| format!("M-Lab download connect failed: {e}"))?;

    let dl_start = Instant::now();
    let dl_dur = Duration::from_millis(8000);
    let warmup = Duration::from_millis(1500);
    let mut total_dl_bytes: u64 = 0;
    let mut steady_dl_bytes: u64 = 0;
    let mut lat_ms: f64 = 0.0;
    let mut last_ui = Instant::now();

    while dl_start.elapsed() < dl_dur && !cancel.load(Ordering::Relaxed) {
        match tokio::time::timeout(Duration::from_millis(300), ws_dl.next()).await {
            Ok(Some(Ok(msg))) => {
                let len = match &msg {
                    Message::Binary(b) => b.len() as u64,
                    Message::Text(t) => {
                        if let Ok(v) = serde_json::from_str::<serde_json::Value>(t) {
                            if let Some(min_rtt) = v
                                .get("TCPInfo")
                                .and_then(|ti| ti.get("MinRTT"))
                                .and_then(|x| x.as_f64())
                            {
                                if min_rtt > 0.0 {
                                    lat_ms = min_rtt / 1000.0;
                                }
                            }
                        }
                        t.len() as u64
                    }
                    Message::Close(_) => break,
                    _ => 0,
                };
                total_dl_bytes += len;
                if dl_start.elapsed() >= warmup {
                    steady_dl_bytes += len;
                }
                if last_ui.elapsed() >= Duration::from_millis(80) {
                    last_ui = Instant::now();
                    let elapsed = dl_start.elapsed();
                    let mbps = if elapsed > warmup + Duration::from_millis(200) {
                        (steady_dl_bytes as f64 * 8.0) / (elapsed - warmup).as_secs_f64() / 1_000_000.0
                    } else {
                        (total_dl_bytes as f64 * 8.0) / elapsed.as_secs_f64().max(0.1) / 1_000_000.0
                    };
                    let mut p = progress.lock().await;
                    p.phase = SpeedTestPhase::Download;
                    p.progress_pct = 10.0 + (elapsed.as_secs_f32() / dl_dur.as_secs_f32()).min(1.0) * 45.0;
                    if lat_ms > 0.0 {
                        p.latency_ms = Some(lat_ms);
                    }
                    p.current_mbps = mbps;
                    p.download_mbps = Some(mbps);
                }
            }
            Ok(None) | Ok(Some(Err(_))) => break,
            Err(_) => {}
        }
    }
    let _ = ws_dl.close(None).await;
    if cancel.load(Ordering::Relaxed) {
        return Err("Speed test cancelled".to_string());
    }

    let dl_elapsed = dl_start.elapsed();
    let dl_mbps = if dl_elapsed > warmup + Duration::from_millis(300) {
        (steady_dl_bytes as f64 * 8.0) / (dl_elapsed - warmup).as_secs_f64() / 1_000_000.0
    } else {
        (total_dl_bytes as f64 * 8.0) / dl_elapsed.as_secs_f64().max(0.1) / 1_000_000.0
    };

    // 2. Upload via ndt7 WebSocket
    let mut ul_req = ul_url.into_client_request().map_err(|e| e.to_string())?;
    ul_req.headers_mut().insert(
        "Sec-WebSocket-Protocol",
        "net.measurementlab.ndt.v7".parse().unwrap(),
    );

    let (mut ws_ul, _) = tokio_tungstenite::connect_async(ul_req)
        .await
        .map_err(|e| format!("M-Lab upload connect failed: {e}"))?;

    let ul_start = Instant::now();
    let ul_dur = Duration::from_millis(7000);
    let mut total_ul_bytes: u64 = 0;
    let mut steady_ul_bytes: u64 = 0;
    let chunk = bytes::Bytes::from(vec![b'x'; 128 * 1024]); // 128 KB
    let mut last_ul_ui = Instant::now();

    while ul_start.elapsed() < ul_dur && !cancel.load(Ordering::Relaxed) {
        if ws_ul.send(Message::Binary(chunk.clone().into())).await.is_err() {
            break;
        }
        let len = chunk.len() as u64;
        total_ul_bytes += len;
        if ul_start.elapsed() >= warmup {
            steady_ul_bytes += len;
        }
        if last_ul_ui.elapsed() >= Duration::from_millis(80) {
            last_ul_ui = Instant::now();
            let elapsed = ul_start.elapsed();
            let mbps = if elapsed > warmup + Duration::from_millis(200) {
                (steady_ul_bytes as f64 * 8.0) / (elapsed - warmup).as_secs_f64() / 1_000_000.0
            } else {
                (total_ul_bytes as f64 * 8.0) / elapsed.as_secs_f64().max(0.1) / 1_000_000.0
            };
            let mut p = progress.lock().await;
            p.phase = SpeedTestPhase::Upload;
            p.progress_pct = 56.0 + (elapsed.as_secs_f32() / ul_dur.as_secs_f32()).min(1.0) * 42.0;
            p.download_mbps = Some(dl_mbps);
            p.current_mbps = mbps;
            p.upload_mbps = Some(mbps);
        }
    }
    let _ = ws_ul.close(None).await;
    if cancel.load(Ordering::Relaxed) {
        return Err("Speed test cancelled".to_string());
    }

    let ul_elapsed = ul_start.elapsed();
    let ul_mbps = if ul_elapsed > warmup + Duration::from_millis(300) {
        (steady_ul_bytes as f64 * 8.0) / (ul_elapsed - warmup).as_secs_f64() / 1_000_000.0
    } else {
        (total_ul_bytes as f64 * 8.0) / ul_elapsed.as_secs_f64().max(0.1) / 1_000_000.0
    };

    Ok((lat_ms, dl_mbps, ul_mbps))
}

#[derive(serde::Deserialize)]
pub struct PingTargetReq {
    pub id: String,
    pub host: String,
    pub port: u16,
}

#[derive(serde::Serialize)]
pub struct PingTargetRes {
    pub id: String,
    #[serde(rename = "latencyMs")]
    pub latency_ms: Option<f64>,
    pub ok: bool,
}

pub async fn ping_targets_tcp(targets: Vec<PingTargetReq>) -> Vec<PingTargetRes> {
    let mut handles = Vec::with_capacity(targets.len());
    for t in targets {
        handles.push(tokio::spawn(async move {
            let addr = format!("{}:{}", t.host.trim(), t.port);
            let start = Instant::now();
            let res = tokio::time::timeout(
                Duration::from_millis(2500),
                tokio::net::TcpStream::connect(&addr),
            )
            .await;
            match res {
                Ok(Ok(_stream)) => PingTargetRes {
                    id: t.id,
                    latency_ms: Some(start.elapsed().as_secs_f64() * 1000.0),
                    ok: true,
                },
                _ => PingTargetRes {
                    id: t.id,
                    latency_ms: None,
                    ok: false,
                },
            }
        }));
    }
    let mut out = Vec::with_capacity(handles.len());
    for h in handles {
        if let Ok(r) = h.await {
            out.push(r);
        }
    }
    out
}

async fn measure_download(
    http: &reqwest::Client,
    lat: f64,
    progress: &Arc<Mutex<SpeedTestProgress>>,
    cancel: &Arc<AtomicBool>,
) -> Result<f64, String> {
    use std::sync::atomic::AtomicU64;
    let total_bytes = Arc::new(AtomicU64::new(0));
    let steady_bytes = Arc::new(AtomicU64::new(0));
    let start = Instant::now();
    let duration = Duration::from_millis(8000);
    let warmup = Duration::from_millis(1500);

    let mut handles = Vec::new();
    for _ in 0..6 {
        let client = http.clone();
        let tb = total_bytes.clone();
        let sb = steady_bytes.clone();
        let c = cancel.clone();
        handles.push(tokio::spawn(async move {
            while !c.load(Ordering::Relaxed) && start.elapsed() < duration {
                if let Ok(mut resp) = client
                    .get("https://speed.cloudflare.com/__down?bytes=50000000")
                    .send()
                    .await
                {
                    while let Ok(Some(chunk)) = resp.chunk().await {
                        let len = chunk.len() as u64;
                        tb.fetch_add(len, Ordering::Relaxed);
                        if start.elapsed() >= warmup {
                            sb.fetch_add(len, Ordering::Relaxed);
                        }
                        if c.load(Ordering::Relaxed) || start.elapsed() >= duration {
                            break;
                        }
                    }
                } else {
                    break;
                }
            }
        }));
    }

    while start.elapsed() < duration && !cancel.load(Ordering::Relaxed) {
        let elapsed = start.elapsed();
        let mbps = if elapsed > warmup + Duration::from_millis(200) {
            let steady_s = (elapsed - warmup).as_secs_f64();
            (steady_bytes.load(Ordering::Relaxed) as f64 * 8.0) / steady_s / 1_000_000.0
        } else {
            let tot_s = elapsed.as_secs_f64().max(0.1);
            (total_bytes.load(Ordering::Relaxed) as f64 * 8.0) / tot_s / 1_000_000.0
        };
        let pct = 12.0 + (elapsed.as_secs_f32() / duration.as_secs_f32()).min(1.0) * 43.0;
        let t_probe = Instant::now();
        let loaded_sample = if http
            .get("https://speed.cloudflare.com/__down?bytes=0")
            .send()
            .await
            .is_ok()
        {
            Some(t_probe.elapsed().as_secs_f64() * 1000.0)
        } else {
            None
        };
        {
            let mut p = progress.lock().await;
            p.phase = SpeedTestPhase::Download;
            p.progress_pct = pct;
            p.latency_ms = Some(lat);
            if let Some(ls) = loaded_sample {
                p.loaded_latency_ms = Some(
                    p.loaded_latency_ms
                        .map(|prev| prev * 0.6 + ls * 0.4)
                        .unwrap_or(ls),
                );
            }
            p.current_mbps = mbps;
            p.download_mbps = Some(mbps);
        }
        tokio::time::sleep(Duration::from_millis(80)).await;
    }

    for h in handles {
        let _ = h.await;
    }
    if cancel.load(Ordering::Relaxed) {
        return Err("Speed test cancelled".to_string());
    }

    let elapsed = start.elapsed();
    let mbps = if elapsed > warmup + Duration::from_millis(300) {
        (steady_bytes.load(Ordering::Relaxed) as f64 * 8.0)
            / (elapsed - warmup).as_secs_f64()
            / 1_000_000.0
    } else {
        (total_bytes.load(Ordering::Relaxed) as f64 * 8.0)
            / elapsed.as_secs_f64().max(0.1)
            / 1_000_000.0
    };
    Ok(mbps)
}

async fn measure_upload(
    http: &reqwest::Client,
    lat: f64,
    dl: f64,
    progress: &Arc<Mutex<SpeedTestProgress>>,
    cancel: &Arc<AtomicBool>,
) -> Result<f64, String> {
    use std::sync::atomic::AtomicU64;
    let total_bytes = Arc::new(AtomicU64::new(0));
    let steady_bytes = Arc::new(AtomicU64::new(0));
    let start = Instant::now();
    let duration = Duration::from_millis(7000);
    let warmup = Duration::from_millis(1500);
    let payload = bytes::Bytes::from(vec![b'a'; 1024 * 1024]); // 1 MB

    let mut handles = Vec::new();
    for _ in 0..4 {
        let client = http.clone();
        let tb = total_bytes.clone();
        let sb = steady_bytes.clone();
        let c = cancel.clone();
        let body = payload.clone();
        handles.push(tokio::spawn(async move {
            while !c.load(Ordering::Relaxed) && start.elapsed() < duration {
                let res = client
                    .post("https://speed.cloudflare.com/__up")
                    .body(body.clone())
                    .send()
                    .await;
                if res.is_ok() {
                    let len = body.len() as u64;
                    tb.fetch_add(len, Ordering::Relaxed);
                    if start.elapsed() >= warmup {
                        sb.fetch_add(len, Ordering::Relaxed);
                    }
                } else {
                    break;
                }
            }
        }));
    }

    while start.elapsed() < duration && !cancel.load(Ordering::Relaxed) {
        let elapsed = start.elapsed();
        let mbps = if elapsed > warmup + Duration::from_millis(200) {
            let steady_s = (elapsed - warmup).as_secs_f64();
            (steady_bytes.load(Ordering::Relaxed) as f64 * 8.0) / steady_s / 1_000_000.0
        } else {
            let tot_s = elapsed.as_secs_f64().max(0.1);
            (total_bytes.load(Ordering::Relaxed) as f64 * 8.0) / tot_s / 1_000_000.0
        };
        let pct = 56.0 + (elapsed.as_secs_f32() / duration.as_secs_f32()).min(1.0) * 42.0;
        {
            let mut p = progress.lock().await;
            p.phase = SpeedTestPhase::Upload;
            p.progress_pct = pct;
            p.latency_ms = Some(lat);
            p.download_mbps = Some(dl);
            p.current_mbps = mbps;
            p.upload_mbps = Some(mbps);
        }
        tokio::time::sleep(Duration::from_millis(80)).await;
    }

    for h in handles {
        let _ = h.await;
    }
    if cancel.load(Ordering::Relaxed) {
        return Err("Speed test cancelled".to_string());
    }

    let elapsed = start.elapsed();
    let mbps = if elapsed > warmup + Duration::from_millis(300) {
        (steady_bytes.load(Ordering::Relaxed) as f64 * 8.0)
            / (elapsed - warmup).as_secs_f64()
            / 1_000_000.0
    } else {
        (total_bytes.load(Ordering::Relaxed) as f64 * 8.0)
            / elapsed.as_secs_f64().max(0.1)
            / 1_000_000.0
    };
    Ok(mbps)
}

pub async fn fetch_device_configs(
    dish_addr: &str,
    is_demo: bool,
) -> Result<serde_json::Value, String> {
    if is_demo {
        return Ok(serde_json::json!({
            "dishConfig": {
                "snowMeltMode": "AUTO",
                "swupdateRebootHour": 3,
                "swupdateThreeDayDeferralEnabled": false,
                "levelDishMode": "TILT_LIKE_NORMAL",
                "powerSaveMode": false,
                "powerSaveStartMinutes": 1380,
                "powerSaveDurationMinutes": 360,
            },
            "wifiConfig": {
                "countryCode": "US",
                "nameservers": [],
                "customDnsDisabled": false,
                "bypassMode": false,
                "networks": [
                    {
                        "ipv4": "192.168.1.1/24",
                        "domain": "lan",
                        "basicServiceSets": [
                            { "bssid": "demo:2g", "ssid": "Starlink 2.4 GHz (Demo)", "band": "RF_2GHZ", "ifaceName": "wl0" },
                            { "bssid": "demo:5g", "ssid": "Starlink 5 GHz (Demo)", "band": "RF_5GHZ", "ifaceName": "wl1" }
                        ]
                    }
                ]
            }
        }));
    }

    let mut dish_client = StarlinkGrpcClient::new(dish_addr);
    let mut router_client = StarlinkGrpcClient::new("192.168.1.1:9000");

    let dish_json = match dish_client.call_field("dish_get_config", None, 3000).await {
        Ok(resp) => {
            if let Some(cfg) = msg_field(&resp, "dish_get_config").and_then(|c| msg_field(&c, "dish_config")) {
                serde_json::json!({
                    "snowMeltMode": str_field(&cfg, "snow_melt_mode"),
                    "swupdateRebootHour": i64_field(&cfg, "swupdate_reboot_hour"),
                    "swupdateThreeDayDeferralEnabled": bool_field(&cfg, "swupdate_three_day_deferral_enabled"),
                    "levelDishMode": str_field(&cfg, "level_dish_mode"),
                    "powerSaveMode": bool_field(&cfg, "power_save_mode"),
                    "powerSaveStartMinutes": i64_field(&cfg, "power_save_start_minutes"),
                    "powerSaveDurationMinutes": i64_field(&cfg, "power_save_duration_minutes"),
                })
            } else {
                serde_json::Value::Null
            }
        }
        Err(_) => serde_json::Value::Null,
    };

    let wifi_json = match router_client.call_field("wifi_get_config", None, 3000).await {
        Ok(resp) => {
            if let Some(cfg) = msg_field(&resp, "wifi_get_config").and_then(|c| msg_field(&c, "wifi_config")) {
                let networks = match cfg.get_field_by_name("networks").as_deref() {
                    Some(Value::List(nets)) => nets
                        .iter()
                        .filter_map(|v| match v {
                            Value::Message(n) => {
                                let bss = match n.get_field_by_name("basic_service_sets").as_deref() {
                                    Some(Value::List(bl)) => bl
                                        .iter()
                                        .filter_map(|bv| match bv {
                                            Value::Message(b) => Some(serde_json::json!({
                                                "bssid": str_field(b, "bssid"),
                                                "ssid": str_field(b, "ssid"),
                                                "band": str_field(b, "band"),
                                                "ifaceName": str_field(b, "iface_name"),
                                            })),
                                            _ => None,
                                        })
                                        .collect::<Vec<_>>(),
                                    _ => Vec::new(),
                                };
                                Some(serde_json::json!({
                                    "ipv4": str_field(n, "ipv4"),
                                    "domain": str_field(n, "domain"),
                                    "basicServiceSets": bss,
                                }))
                            }
                            _ => None,
                        })
                        .collect::<Vec<_>>(),
                    _ => Vec::new(),
                };
                serde_json::json!({
                    "countryCode": str_field(&cfg, "country_code"),
                    "nameservers": str_list(&cfg, "nameservers"),
                    "customDnsDisabled": bool_field(&cfg, "custom_dns_disabled"),
                    "bypassMode": bool_field(&cfg, "bypass_mode"),
                    "networks": networks,
                })
            } else {
                serde_json::Value::Null
            }
        }
        Err(_) => serde_json::Value::Null,
    };

    Ok(serde_json::json!({
        "dishConfig": dish_json,
        "wifiConfig": wifi_json,
    }))
}

static SAT_CACHE: tokio::sync::OnceCell<Mutex<Option<(Instant, serde_json::Value)>>> =
    tokio::sync::OnceCell::const_new();

fn parse_tle_triplet(name: &str, l1: &str, l2: &str) -> Option<serde_json::Value> {
    if !l1.starts_with("1 ") || !l2.starts_with("2 ") || l1.len() < 32 || l2.len() < 63 {
        return None;
    }
    let norad = l2[2..7].trim().parse::<u64>().ok()?;
    let yy = l1[18..20].trim().parse::<i32>().ok()?;
    let doy = l1[20..32].trim().parse::<f64>().ok()?;
    let inc = l2[8..16].trim().parse::<f64>().ok()?;
    let raan = l2[17..25].trim().parse::<f64>().ok()?;
    let argp = l2[34..42].trim().parse::<f64>().ok()?;
    let ma = l2[43..51].trim().parse::<f64>().ok()?;
    let mm = l2[52..63].trim().parse::<f64>().ok()?;

    let year = if yy < 57 { 2000 + yy } else { 1900 + yy };
    let jan1 = chrono::NaiveDate::from_ymd_opt(year, 1, 1)?;
    let dt = jan1.and_hms_opt(0, 0, 0)?
        + chrono::Duration::milliseconds(((doy - 1.0) * 86_400_000.0) as i64);
    let epoch = dt.format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string();
    Some(serde_json::json!({
        "name": name.trim(),
        "noradId": norad,
        "inclinationDeg": inc,
        "raanDeg": raan,
        "argPerigeeDeg": argp,
        "meanAnomalyDeg": ma,
        "meanMotion": mm,
        "epoch": epoch,
    }))
}

pub async fn fetch_satellites() -> Result<serde_json::Value, String> {
    let cell = SAT_CACHE.get_or_init(|| async { Mutex::new(None) }).await;
    {
        let guard = cell.lock().await;
        if let Some((at, ref val)) = *guard {
            if at.elapsed() < Duration::from_secs(3600) {
                return Ok(val.clone());
            }
        }
    }

    // Check disk cache (valid for 6 hours)
    let cache_path = dirs::config_dir()
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join("StarlinkMonitorRust")
        .join("satellites_cache.json");
    if let Ok(meta) = std::fs::metadata(&cache_path) {
        if let Ok(modified) = meta.modified() {
            if modified.elapsed().unwrap_or(Duration::from_secs(99999)) < Duration::from_secs(21600) {
                if let Ok(raw) = std::fs::read_to_string(&cache_path) {
                    if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                        if val.as_array().map(|a| !a.is_empty()).unwrap_or(false) {
                            let mut guard = cell.lock().await;
                            *guard = Some((Instant::now(), val.clone()));
                            return Ok(val);
                        }
                    }
                }
            }
        }
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
        .build()
        .map_err(|e| e.to_string())?;

    let mut parsed: Vec<serde_json::Value> = Vec::new();

    // Primary: CelesTrak supplemental Starlink TLEs
    if let Ok(resp) = client
        .get("https://celestrak.org/NORAD/elements/supplemental/sup-gp.php?FILE=starlink&FORMAT=tle")
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(body) = resp.text().await {
                let lines: Vec<&str> = body.lines().map(|l| l.trim_end()).filter(|l| !l.is_empty()).collect();
                let mut i = 0;
                while i + 2 < lines.len() {
                    if let Some(v) = parse_tle_triplet(lines[i], lines[i + 1], lines[i + 2]) {
                        parsed.push(v);
                        i += 3;
                    } else {
                        i += 1;
                    }
                }
            }
        }
    }

    // Fallback: Open TLE API (if CelesTrak rate-limits / returns 403)
    if parsed.is_empty() {
        for page in [1, 2] {
            let url = format!(
                "https://tle.ivanstanojevic.me/api/tle/?search=STARLINK&page-size=100&page={page}"
            );
            if let Ok(resp) = client.get(&url).send().await {
                if resp.status().is_success() {
                    if let Ok(json) = resp.json::<serde_json::Value>().await {
                        if let Some(members) = json.get("member").and_then(|m| m.as_array()) {
                            for m in members {
                                if let (Some(name), Some(l1), Some(l2)) = (
                                    m.get("name").and_then(|x| x.as_str()),
                                    m.get("line1").and_then(|x| x.as_str()),
                                    m.get("line2").and_then(|x| x.as_str()),
                                ) {
                                    if let Some(v) = parse_tle_triplet(name, l1, l2) {
                                        parsed.push(v);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if parsed.is_empty() {
        return Err("Unable to fetch Starlink TLEs (rate-limited or offline)".to_string());
    }

    let step = (parsed.len() / 240).max(1);
    let sampled: Vec<serde_json::Value> = parsed.into_iter().step_by(step).take(240).collect();

    let out = serde_json::json!(sampled);
    if let Some(parent) = cache_path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(s) = serde_json::to_string(&out) {
        let _ = std::fs::write(&cache_path, s);
    }

    let mut guard = cell.lock().await;
    *guard = Some((Instant::now(), out.clone()));
    Ok(out)
}

pub async fn fetch_location(dish_addr: &str) -> Result<serde_json::Value, String> {
    let mut dish_client = StarlinkGrpcClient::new(dish_addr);
    if let Ok(resp) = dish_client.call_field("get_location", None, 2000).await {
        if let Some(loc) = msg_field(&resp, "get_location").and_then(|g| msg_field(&g, "lla")) {
            let lat = f64_field(&loc, "lat");
            let lon = f64_field(&loc, "lon");
            if lat.abs() > 0.001 || lon.abs() > 0.001 {
                return Ok(serde_json::json!({
                    "lat": lat,
                    "lon": lon,
                    "source": "dish_gps",
                }));
            }
        }
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .build()
        .map_err(|e| e.to_string())?;
    let v: serde_json::Value = client
        .get("http://ip-api.com/json/?fields=lat,lon,city,country")
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    Ok(serde_json::json!({
        "lat": v.get("lat").and_then(|x| x.as_f64()).unwrap_or(0.0),
        "lon": v.get("lon").and_then(|x| x.as_f64()).unwrap_or(0.0),
        "city": v.get("city").and_then(|x| x.as_str()).unwrap_or(""),
        "country": v.get("country").and_then(|x| x.as_str()).unwrap_or(""),
        "source": "ip",
    }))
}

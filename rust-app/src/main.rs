#![recursion_limit = "256"]
#![windows_subsystem = "windows"]

mod demo;
mod grpc_client;
mod service;
mod tray;
mod types;
mod win_overlays;

use crate::service::{
    ping_targets_tcp, spawn_telemetry_service, PingTargetReq, ServiceCommand, SpeedTestManager,
};
use crate::tray::{TrayAction, TrayController};
use crate::types::{
    AppSettings, ConnectionState, DataSourceMode, DishAction, SnowMeltMode, SpeedTestPhase,
    SpeedTestTarget, TaskbarMetricId,
};
use crate::win_overlays::{is_launch_at_login_enabled, set_launch_at_login, NativeOverlays};
use include_dir::{include_dir, Dir};
use serde::Deserialize;
use std::sync::{Arc, Mutex};
use tao::dpi::{LogicalSize, PhysicalPosition};
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::platform::windows::WindowBuilderExtWindows;
use tao::window::{Icon as TaoIcon, WindowBuilder};
use wry::http::{header::CONTENT_TYPE, Response};
use wry::WebViewBuilder;

static DIST_DIR: Dir<'_> = include_dir!("$CARGO_MANIFEST_DIR/../dist");

#[derive(Debug)]
enum UserEvent {
    Ipc(String),
    Tick,
    PushTelemetry,
}

#[derive(Deserialize)]
struct IpcMessage {
    id: u64,
    cmd: String,
    args: serde_json::Value,
}

fn speedtest_history_path() -> std::path::PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| std::path::PathBuf::from("."));
    base.join("StarlinkMonitorRust").join("speedtests.json")
}

fn load_speedtest_history() -> Vec<serde_json::Value> {
    std::fs::read_to_string(speedtest_history_path())
        .ok()
        .and_then(|s| serde_json::from_str::<Vec<serde_json::Value>>(&s).ok())
        .unwrap_or_default()
}

fn append_speedtest_history(entry: &serde_json::Value) {
    let mut items = load_speedtest_history();
    items.insert(0, entry.clone());
    items.truncate(50);
    let p = speedtest_history_path();
    if let Some(parent) = p.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(&items) {
        let tmp = p.with_extension("json.tmp");
        if std::fs::write(&tmp, json).is_ok() {
            let _ = std::fs::rename(&tmp, &p);
        }
    }
}

fn mime_for(path: &str) -> &'static str {
    if path.ends_with(".html") {
        "text/html; charset=utf-8"
    } else if path.ends_with(".js") {
        "application/javascript; charset=utf-8"
    } else if path.ends_with(".css") {
        "text/css; charset=utf-8"
    } else if path.ends_with(".svg") {
        "image/svg+xml"
    } else if path.ends_with(".png") {
        "image/png"
    } else if path.ends_with(".json") {
        "application/json"
    } else {
        "application/octet-stream"
    }
}

fn build_window_icon() -> Option<TaoIcon> {
    let size = 32usize;
    let mut rgba = vec![0u8; size * size * 4];
    let cx = 15.5f32;
    let cy = 15.5f32;
    for y in 0..size {
        for x in 0..size {
            let d = ((x as f32 - cx).powi(2) + (y as f32 - cy).powi(2)).sqrt();
            let idx = (y * size + x) * 4;
            if d <= 14.5 {
                let (mut r, mut g, mut b) = (11u8, 17u8, 32u8);
                if (11.2..=13.8).contains(&d) {
                    (r, g, b) = (56, 189, 248);
                } else if d <= 4.8 {
                    (r, g, b) = (16, 185, 129);
                } else if (7.2..=9.2).contains(&d) && (y as f32) < 17.0 {
                    (r, g, b) = (241, 245, 249);
                }
                rgba[idx] = r;
                rgba[idx + 1] = g;
                rgba[idx + 2] = b;
                rgba[idx + 3] = 255;
            }
        }
    }
    TaoIcon::from_rgba(rgba, size as u32, size as u32).ok()
}

fn send_toast(title: &str, body: &str) {
    let t = title.to_string();
    let b = body.to_string();
    std::thread::spawn(move || {
        let _ = notify_rust::Notification::new()
            .summary(&t)
            .body(&b)
            .appname("Starlink Monitor")
            .show();
    });
}

fn main() -> wry::Result<()> {
    let rt = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .expect("tokio runtime");
    let _guard = rt.enter();

    let mut loaded_settings = AppSettings::load();
    loaded_settings.launch_at_login = is_launch_at_login_enabled();
    let settings = Arc::new(Mutex::new(loaded_settings));
    let (mut rx, cmd_tx) = spawn_telemetry_service(settings.lock().unwrap().clone());
    let speedtest = Arc::new(SpeedTestManager::new());

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let window = WindowBuilder::new()
        .with_title("Starlink Monitor")
        .with_window_icon(build_window_icon())
        .with_decorations(false)
        .with_inner_size(LogicalSize::new(1160.0, 750.0))
        .with_min_inner_size(LogicalSize::new(920.0, 620.0))
        .build(&event_loop)
        .expect("create window");

    let ipc_proxy = proxy.clone();
    let webview = WebViewBuilder::new()
        .with_background_color((5, 8, 17, 255))
        .with_custom_protocol("app".to_string(), |_webview_id, request| {
            let mut path = request.uri().path().trim_start_matches('/').to_string();
            if path.is_empty() {
                path = "index.html".to_string();
            }
            if let Some(file) = DIST_DIR.get_file(&path) {
                Response::builder()
                    .header(CONTENT_TYPE, mime_for(&path))
                    .body(file.contents().to_vec().into())
                    .unwrap()
            } else if let Some(index) = DIST_DIR.get_file("index.html") {
                Response::builder()
                    .header(CONTENT_TYPE, "text/html; charset=utf-8")
                    .body(index.contents().to_vec().into())
                    .unwrap()
            } else {
                Response::builder()
                    .status(404)
                    .body(Vec::<u8>::new().into())
                    .unwrap()
            }
        })
        .with_ipc_handler(move |req| {
            let _ = ipc_proxy.send_event(UserEvent::Ipc(req.body().clone()));
        })
        .with_url("app://localhost/")
        .build(&window)?;

    let popover_window = WindowBuilder::new()
        .with_title("Starlink Quick View")
        .with_decorations(false)
        .with_undecorated_shadow(false)
        .with_transparent(true)
        .with_always_on_top(true)
        .with_skip_taskbar(true)
        .with_visible(false)
        .with_inner_size(LogicalSize::new(350.0, 520.0))
        .build(&event_loop)
        .expect("create popover window");

    let pop_ipc_proxy = proxy.clone();
    let popover_webview = WebViewBuilder::new()
        .with_transparent(true)
        .with_background_color((0, 0, 0, 0))
        .with_custom_protocol("app".to_string(), |_webview_id, request| {
            let mut path = request.uri().path().trim_start_matches('/').to_string();
            if path.is_empty() {
                path = "index.html".to_string();
            }
            if let Some(file) = DIST_DIR.get_file(&path) {
                Response::builder()
                    .header(CONTENT_TYPE, mime_for(&path))
                    .body(file.contents().to_vec().into())
                    .unwrap()
            } else if let Some(index) = DIST_DIR.get_file("index.html") {
                Response::builder()
                    .header(CONTENT_TYPE, "text/html; charset=utf-8")
                    .body(index.contents().to_vec().into())
                    .unwrap()
            } else {
                Response::builder()
                    .status(404)
                    .body(Vec::<u8>::new().into())
                    .unwrap()
            }
        })
        .with_ipc_handler(move |req| {
            let _ = pop_ipc_proxy.send_event(UserEvent::Ipc(req.body().clone()));
        })
        .with_url("app://localhost/#popover")
        .build(&popover_window)?;
    let _ = popover_webview.set_visible(false);

    let tray = TrayController::new();
    let mut overlays = NativeOverlays::new(&settings.lock().unwrap());

    // Background notifier for telemetry changes & UI/overlay tick
    let tick_proxy = proxy.clone();
    rt.spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_millis(200));
        loop {
            interval.tick().await;
            let _ = tick_proxy.send_event(UserEvent::Tick);
        }
    });

    let mut tel_rx = rx.clone();
    let tel_proxy = proxy.clone();
    rt.spawn(async move {
        while tel_rx.changed().await.is_ok() {
            let _ = tel_proxy.send_event(UserEvent::PushTelemetry);
        }
    });

    let mut last_st_running = false;
    let mut popover_opened_at: Option<std::time::Instant> = None;
    let mut offline_since: Option<std::time::Instant> = None;
    let mut notified_offline = false;
    let mut last_sw_version = String::new();
    let mut notified_install_pending = false;
    let mut last_auto_speedtest = std::time::Instant::now();
    let rt_handle = rt.handle().clone();

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        match event {
            Event::WindowEvent {
                window_id,
                event: WindowEvent::CloseRequested,
                ..
            } => {
                if window_id == popover_window.id() {
                    let _ = popover_webview.set_visible(false);
                    popover_window.set_visible(false);
                } else if settings.lock().unwrap().minimize_to_tray {
                    let _ = webview.set_visible(false);
                    window.set_visible(false);
                } else {
                    *control_flow = ControlFlow::Exit;
                }
            }
            Event::WindowEvent {
                window_id,
                event: WindowEvent::Focused(false),
                ..
            } if window_id == popover_window.id() => {
                let allow_close = popover_opened_at
                    .map(|t| t.elapsed().as_millis() > 350)
                    .unwrap_or(true);
                if allow_close {
                    let _ = popover_webview.set_visible(false);
                    popover_window.set_visible(false);
                }
            }
            Event::UserEvent(UserEvent::PushTelemetry) => {
                let snap = rx.borrow_and_update().clone();
                let s_guard = settings.lock().unwrap();
                tray.update(&snap);
                overlays.update(&snap, &s_guard);

                if s_guard.notifications_enabled && !snap.is_demo {
                    let down = matches!(
                        snap.state,
                        ConnectionState::Disconnected | ConnectionState::Searching
                    );
                    if down {
                        let since = offline_since.get_or_insert_with(std::time::Instant::now);
                        if !notified_offline && since.elapsed().as_secs() >= 10 {
                            notified_offline = true;
                            send_toast(
                                "Starlink Connection Lost",
                                &format!("Dish status: {}", snap.state.label()),
                            );
                        }
                    } else if snap.state == ConnectionState::Online {
                        if notified_offline {
                            send_toast("Starlink Back Online", "Your connection has recovered.");
                        }
                        offline_since = None;
                        notified_offline = false;
                    }

                    if !snap.software_version.is_empty() {
                        if !last_sw_version.is_empty() && last_sw_version != snap.software_version {
                            send_toast(
                                "Starlink Firmware Updated",
                                &format!("Dish is now running {}", snap.software_version),
                            );
                        }
                        last_sw_version = snap.software_version.clone();
                    }

                    let install_pending = snap.alerts.iter().any(|a| a.key == "install_pending");
                    if install_pending && !notified_install_pending {
                        notified_install_pending = true;
                        send_toast(
                            "Starlink Update Ready",
                            "A firmware update is downloaded and ready to install.",
                        );
                    } else if !install_pending {
                        notified_install_pending = false;
                    }
                } else {
                    offline_since = None;
                    notified_offline = false;
                }

                if window.is_visible() || popover_window.is_visible() {
                    let json = serde_json::to_string(&snap.to_ui_json()).unwrap_or_default();
                    let script = format!(
                        "window.__wryEmit && window.__wryEmit('telemetry:update', {json});"
                    );
                    if window.is_visible() {
                        let _ = webview.evaluate_script(&script);
                    }
                    if popover_window.is_visible() {
                        let _ = popover_webview.evaluate_script(&script);
                    }
                }
            }
            Event::UserEvent(UserEvent::Tick) => {
                let ov_events = overlays.pump_messages();
                if ov_events.toggle_popover {
                    if popover_window.is_visible() {
                        let _ = popover_webview.set_visible(false);
                        popover_window.set_visible(false);
                    } else {
                        let (tb_x, tb_y, tb_w, _tb_h) = overlays.taskbar_rect();
                        let pop_size = popover_window.outer_size();
                        let px = (tb_x + tb_w - pop_size.width as i32).max(8);
                        let py = (tb_y - pop_size.height as i32 - 8).max(8);
                        popover_window.set_outer_position(PhysicalPosition::new(px, py));
                        popover_opened_at = Some(std::time::Instant::now());
                        popover_window.set_visible(true);
                        let _ = popover_webview.set_visible(true);
                        popover_window.set_focus();
                    }
                }
                if ov_events.open_dashboard {
                    let _ = popover_webview.set_visible(false);
                    popover_window.set_visible(false);
                    window.set_minimized(false);
                    window.set_visible(true);
                    let _ = webview.set_visible(true);
                    window.set_focus();
                }
                if let Some(pos) = ov_events.new_widget_pos {
                    let mut s = settings.lock().unwrap();
                    s.widget_pos = Some(pos);
                    s.save();
                }

                for act in tray.poll_actions() {
                    match act {
                        TrayAction::OpenDashboard => {
                            window.set_minimized(false);
                            window.set_visible(true);
                            let _ = webview.set_visible(true);
                            window.set_focus();
                        }
                        TrayAction::ToggleWidget => {
                            let mut s = settings.lock().unwrap();
                            s.widget_visible = !s.widget_visible;
                            s.save();
                            let _ = cmd_tx.send(ServiceCommand::UpdateSettings(s.clone()));
                            let s_json = serde_json::to_string(&s.to_ui_json()).unwrap_or_default();
                            let _ = webview.evaluate_script(&format!(
                                "window.__wryEmit && window.__wryEmit('settings:updated', {s_json});"
                            ));
                        }
                        TrayAction::ToggleTaskbar => {
                            let mut s = settings.lock().unwrap();
                            s.taskbar_enabled = !s.taskbar_enabled;
                            s.save();
                            let _ = cmd_tx.send(ServiceCommand::UpdateSettings(s.clone()));
                            let s_json = serde_json::to_string(&s.to_ui_json()).unwrap_or_default();
                            let _ = webview.evaluate_script(&format!(
                                "window.__wryEmit && window.__wryEmit('settings:updated', {s_json});"
                            ));
                        }
                        TrayAction::Quit => {
                            *control_flow = ControlFlow::Exit;
                        }
                    }
                }

                // Auto-scheduled speed test (skipped when Match/Gaming Mode is active)
                let (auto_hours, gaming_mode) = {
                    let s = settings.lock().unwrap();
                    (s.auto_speedtest_hours, s.gaming_mode)
                };
                if auto_hours > 0
                    && !gaming_mode
                    && last_auto_speedtest.elapsed().as_secs() >= auto_hours * 3600
                {
                    last_auto_speedtest = std::time::Instant::now();
                    let is_demo = rx.borrow().is_demo;
                    speedtest.start(SpeedTestTarget::Cloudflare, is_demo, rx.clone());
                }

                // Emit speedtest progress while active
                if let Ok(prog) = speedtest.progress.try_lock() {
                    if prog.running || last_st_running {
                        last_st_running = prog.running;
                        let phase_str = match prog.phase {
                            SpeedTestPhase::Idle => "idle",
                            SpeedTestPhase::Latency => "latency",
                            SpeedTestPhase::Download => "download",
                            SpeedTestPhase::Upload => "upload",
                            SpeedTestPhase::Complete => "complete",
                            SpeedTestPhase::Error => "error",
                        };
                        let payload = serde_json::json!({
                            "running": prog.running,
                            "target": prog.target.as_str(),
                            "phase": phase_str,
                            "progressPct": prog.progress_pct,
                            "currentMbps": prog.current_mbps,
                            "latencyMs": prog.latency_ms,
                            "loadedLatencyMs": prog.loaded_latency_ms,
                            "bufferbloatGrade": prog.bufferbloat_grade,
                            "downloadMbps": prog.download_mbps,
                            "uploadMbps": prog.upload_mbps,
                            "error": prog.error,
                        });
                        let _ = webview.evaluate_script(&format!(
                            "window.__wryEmit && window.__wryEmit('speedtest:progress', {payload});"
                        ));
                    }
                }
            }
            Event::UserEvent(UserEvent::Ipc(raw)) => {
                if let Ok(msg) = serde_json::from_str::<IpcMessage>(&raw) {
                    let id = msg.id;
                    let reply = |ok: bool, val: serde_json::Value| {
                        let script = format!(
                            "window.__wryResolve && window.__wryResolve({id}, {ok}, {val});"
                        );
                        let _ = webview.evaluate_script(&script);
                        let _ = popover_webview.evaluate_script(&script);
                    };

                    match msg.cmd.as_str() {
                        "getSnapshot" => {
                            let snap = rx.borrow().clone();
                            reply(true, snap.to_ui_json());
                        }
                        "getSettings" => {
                            let s = settings.lock().unwrap().to_ui_json();
                            reply(true, s);
                        }
                        "updateSettings" => {
                            let mut s = settings.lock().unwrap();
                            if let Some(obj) = msg.args.as_object() {
                                if let Some(v) = obj.get("dishAddress").and_then(|x| x.as_str()) {
                                    s.dish_address = v.to_string();
                                }
                                if let Some(v) = obj.get("dataSource").and_then(|x| x.as_str()) {
                                    s.data_source = match v {
                                        "live" => DataSourceMode::Live,
                                        "demo" => DataSourceMode::Demo,
                                        _ => DataSourceMode::Auto,
                                    };
                                }
                                if let Some(v) = obj.get("pollIntervalMs").and_then(|x| x.as_u64()) {
                                    s.poll_interval_ms = v;
                                }
                                if let Some(v) = obj.get("minimizeToTray").and_then(|x| x.as_bool()) {
                                    s.minimize_to_tray = v;
                                }
                                if let Some(v) = obj.get("launchAtLogin").and_then(|x| x.as_bool()) {
                                    s.launch_at_login = v;
                                    set_launch_at_login(v);
                                }
                                if let Some(v) = obj.get("notificationsEnabled").and_then(|x| x.as_bool()) {
                                    s.notifications_enabled = v;
                                }
                                if let Some(v) = obj.get("widgetVisible").and_then(|x| x.as_bool()) {
                                    s.widget_visible = v;
                                }
                                if let Some(v) = obj.get("widgetAlwaysOnTop").and_then(|x| x.as_bool()) {
                                    s.widget_always_on_top = v;
                                }
                                if let Some(v) = obj.get("taskbarEnabled").and_then(|x| x.as_bool()) {
                                    s.taskbar_enabled = v;
                                }
                                if let Some(v) = obj.get("monthlyDataCapGb").and_then(|x| x.as_f64()) {
                                    s.monthly_data_cap_gb = v.max(0.0);
                                }
                                if let Some(v) = obj.get("electricityRate").and_then(|x| x.as_f64()) {
                                    s.electricity_rate = v.max(0.0);
                                }
                                if let Some(v) = obj.get("currencySymbol").and_then(|x| x.as_str()) {
                                    s.currency_symbol = v.to_string();
                                }
                                if let Some(v) = obj.get("batteryCapacityWh").and_then(|x| x.as_f64()) {
                                    s.battery_capacity_wh = v.max(0.0);
                                }
                                if let Some(v) = obj.get("gamingMode").and_then(|x| x.as_bool()) {
                                    s.gaming_mode = v;
                                }
                                if let Some(v) = obj.get("autoSpeedtestHours").and_then(|x| x.as_u64()) {
                                    s.auto_speedtest_hours = v;
                                }
                                if let Some(arr) = obj.get("taskbarMetrics").and_then(|x| x.as_array()) {
                                    let parsed: Vec<TaskbarMetricId> = arr
                                        .iter()
                                        .filter_map(|x| x.as_str())
                                        .filter_map(|m| match m {
                                            "downlink" => Some(TaskbarMetricId::Downlink),
                                            "uplink" => Some(TaskbarMetricId::Uplink),
                                            "ping" => Some(TaskbarMetricId::Ping),
                                            "power" => Some(TaskbarMetricId::Power),
                                            "uptime" => Some(TaskbarMetricId::Uptime),
                                            "obstruction" => Some(TaskbarMetricId::Obstruction),
                                            _ => None,
                                        })
                                        .take(2)
                                        .collect();
                                    if !parsed.is_empty() {
                                        s.taskbar_metrics = parsed;
                                    }
                                }
                            }
                            s.save();
                            let _ = cmd_tx.send(ServiceCommand::UpdateSettings(s.clone()));
                            let snap = rx.borrow().clone();
                            overlays.update(&snap, &s);
                            reply(true, s.to_ui_json());
                        }
                        "toggleWidget" => {
                            let mut s = settings.lock().unwrap();
                            let next = msg.args.as_bool().unwrap_or(!s.widget_visible);
                            s.widget_visible = next;
                            s.save();
                            let snap = rx.borrow().clone();
                            overlays.update(&snap, &s);
                            reply(true, serde_json::json!(next));
                        }
                        "sendDishAction" => {
                            let action = match msg.args.get("type").and_then(|x| x.as_str()) {
                                Some("stow") => Some(DishAction::Stow(
                                    msg.args.get("stow").and_then(|x| x.as_bool()).unwrap_or(true),
                                )),
                                Some("reboot") => Some(DishAction::Reboot),
                                Some("rebootRouter") => Some(DishAction::RebootRouter),
                                Some("factoryResetRouter") => Some(DishAction::FactoryResetRouter),
                                Some("clearObstructionMap") => Some(DishAction::ClearObstructionMap),
                                Some("setSnowMelt") => {
                                    let m = match msg.args.get("mode").and_then(|x| x.as_str()) {
                                        Some("ALWAYS_ON") => SnowMeltMode::AlwaysOn,
                                        Some("ALWAYS_OFF") => SnowMeltMode::AlwaysOff,
                                        _ => SnowMeltMode::Auto,
                                    };
                                    Some(DishAction::SetSnowMelt(m))
                                }
                                Some("setDishUpdateConfig") => {
                                    let reboot_hour = msg.args.get("rebootHour").and_then(|x| x.as_i64()).map(|v| v as i32);
                                    let defer_updates = msg.args.get("deferUpdates").and_then(|x| x.as_bool());
                                    Some(DishAction::SetDishUpdateConfig {
                                        reboot_hour,
                                        defer_updates,
                                    })
                                }
                                Some("setDishPowerSave") => {
                                    let enabled = msg.args.get("enabled").and_then(|x| x.as_bool()).unwrap_or(false);
                                    let start_minutes = msg.args.get("startMinutes").and_then(|x| x.as_i64()).unwrap_or(0) as i32;
                                    let duration_minutes = msg.args.get("durationMinutes").and_then(|x| x.as_i64()).unwrap_or(360) as i32;
                                    Some(DishAction::SetDishPowerSave {
                                        enabled,
                                        start_minutes,
                                        duration_minutes,
                                    })
                                }
                                Some("setRouterDns") => {
                                    let nameservers = msg.args
                                        .get("nameservers")
                                        .and_then(|x| x.as_array())
                                        .map(|arr| {
                                            arr.iter()
                                                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                                                .collect()
                                        })
                                        .unwrap_or_default();
                                    Some(DishAction::SetRouterDns { nameservers })
                                }
                                Some("setRouterWifi") => {
                                    let ssids = msg.args
                                        .get("ssids")
                                        .and_then(|x| x.as_array())
                                        .map(|arr| {
                                            arr.iter()
                                                .filter_map(|v| {
                                                    let key = v.get("key")?.as_str()?.to_string();
                                                    let ssid = v.get("ssid")?.as_str()?.to_string();
                                                    Some((key, ssid))
                                                })
                                                .collect()
                                        })
                                        .unwrap_or_default();
                                    Some(DishAction::SetRouterWifi { ssids })
                                }
                                Some("setRouterBypass") => {
                                    let enabled = msg.args.get("enabled").and_then(|x| x.as_bool()).unwrap_or(false);
                                    Some(DishAction::SetRouterBypass { enabled })
                                }
                                _ => None,
                            };
                            if let Some(act) = action {
                                let (tx_rep, rx_rep) = tokio::sync::oneshot::channel();
                                let _ = cmd_tx.send(ServiceCommand::DishAction(act, tx_rep));
                                let wv_proxy = proxy.clone();
                                rt_handle.spawn(async move {
                                    let res = rx_rep.await.unwrap_or(Err("Channel closed".into()));
                                    let val = match res {
                                        Ok(()) => serde_json::json!({ "ok": true }),
                                        Err(e) => serde_json::json!({ "ok": false, "error": e }),
                                    };
                                    let script = format!(
                                        "window.__wryResolve && window.__wryResolve({id}, true, {val});"
                                    );
                                    // Evaluate via UserEvent or direct? Run via Ipc/custom? Let's just use Eval!
                                    let _ = wv_proxy.send_event(UserEvent::Ipc(
                                        serde_json::json!({ "id": id, "cmd": "__eval", "args": script }).to_string()
                                    ));
                                });
                            } else {
                                reply(true, serde_json::json!({ "ok": false, "error": "Unknown action" }));
                            }
                        }
                        "getDeviceConfigs" => {
                            let dish_addr = settings.lock().unwrap().dish_address.clone();
                            let is_demo = rx.borrow().is_demo;
                            let wv_proxy = proxy.clone();
                            rt_handle.spawn(async move {
                                let res = service::fetch_device_configs(&dish_addr, is_demo).await;
                                let script = match res {
                                    Ok(val) => format!("window.__wryResolve && window.__wryResolve({id}, true, {val});"),
                                    Err(e) => {
                                        let es = serde_json::to_string(&e).unwrap_or_default();
                                        format!("window.__wryResolve && window.__wryResolve({id}, false, {es});")
                                    }
                                };
                                let _ = wv_proxy.send_event(UserEvent::Ipc(
                                    serde_json::json!({ "id": id, "cmd": "__eval", "args": script }).to_string(),
                                ));
                            });
                        }
                        "getSatellites" => {
                            let wv_proxy = proxy.clone();
                            rt_handle.spawn(async move {
                                let res = service::fetch_satellites().await;
                                let script = match res {
                                    Ok(val) => format!("window.__wryResolve && window.__wryResolve({id}, true, {val});"),
                                    Err(e) => {
                                        let es = serde_json::to_string(&e).unwrap_or_default();
                                        format!("window.__wryResolve && window.__wryResolve({id}, false, {es});")
                                    }
                                };
                                let _ = wv_proxy.send_event(UserEvent::Ipc(
                                    serde_json::json!({ "id": id, "cmd": "__eval", "args": script }).to_string(),
                                ));
                            });
                        }
                        "getLocationApprox" => {
                            let dish_addr = settings.lock().unwrap().dish_address.clone();
                            let wv_proxy = proxy.clone();
                            rt_handle.spawn(async move {
                                let res = service::fetch_location(&dish_addr).await;
                                let script = match res {
                                    Ok(val) => format!("window.__wryResolve && window.__wryResolve({id}, true, {val});"),
                                    Err(e) => {
                                        let es = serde_json::to_string(&e).unwrap_or_default();
                                        format!("window.__wryResolve && window.__wryResolve({id}, false, {es});")
                                    }
                                };
                                let _ = wv_proxy.send_event(UserEvent::Ipc(
                                    serde_json::json!({ "id": id, "cmd": "__eval", "args": script }).to_string(),
                                ));
                            });
                        }
                        "__eval" => {
                            if let Some(s) = msg.args.as_str() {
                                let _ = webview.evaluate_script(s);
                            }
                        }
                        "runSpeedTest" => {
                            let target = SpeedTestTarget::from_str(
                                msg.args.as_str().unwrap_or("cloudflare"),
                            );
                            let is_demo = rx.borrow().is_demo;
                            speedtest.start(target, is_demo, rx.clone());
                            let st = speedtest.clone();
                            let wv_proxy = proxy.clone();
                            rt_handle.spawn(async move {
                                loop {
                                    tokio::time::sleep(std::time::Duration::from_millis(80)).await;
                                    let p = st.progress.lock().await;
                                    if !p.running {
                                        let script = if p.phase == SpeedTestPhase::Error {
                                            let err = serde_json::to_string(
                                                p.error.as_deref().unwrap_or("Speed test failed"),
                                            )
                                            .unwrap_or_default();
                                            format!(
                                                "window.__wryResolve && window.__wryResolve({id}, false, {err});"
                                            )
                                        } else {
                                            let res = serde_json::json!({
                                                "id": format!("{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)),
                                                "timestamp": std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0),
                                                "target": p.target.as_str(),
                                                "latencyMs": p.latency_ms.unwrap_or(0.0),
                                                "loadedLatencyMs": p.loaded_latency_ms,
                                                "bufferbloatGrade": p.bufferbloat_grade,
                                                "downloadMbps": p.download_mbps.unwrap_or(0.0),
                                                "uploadMbps": p.upload_mbps.unwrap_or(0.0),
                                                "mode": if is_demo { "demo" } else { "live" },
                                            });
                                            append_speedtest_history(&res);
                                            format!(
                                                "window.__wryResolve && window.__wryResolve({id}, true, {res});"
                                            )
                                        };
                                        let _ = wv_proxy.send_event(UserEvent::Ipc(
                                            serde_json::json!({ "id": id, "cmd": "__eval", "args": script }).to_string(),
                                        ));
                                        break;
                                    }
                                }
                            });
                        }
                        "getSpeedTestHistory" => {
                            reply(true, serde_json::Value::Array(load_speedtest_history()));
                        }
                        "cancelSpeedTest" => {
                            speedtest.cancel();
                            reply(true, serde_json::Value::Null);
                        }
                        "openMainWindow" => {
                            let _ = popover_webview.set_visible(false);
                            popover_window.set_visible(false);
                            window.set_minimized(false);
                            window.set_visible(true);
                            let _ = webview.set_visible(true);
                            window.set_focus();
                            reply(true, serde_json::Value::Null);
                        }
                        "minimizeWindow" => {
                            window.set_minimized(true);
                            reply(true, serde_json::Value::Null);
                        }
                        "maximizeWindow" => {
                            window.set_maximized(!window.is_maximized());
                            reply(true, serde_json::Value::Null);
                        }
                        "closeWindow" => {
                            if settings.lock().unwrap().minimize_to_tray {
                                let _ = webview.set_visible(false);
                                window.set_visible(false);
                            } else {
                                *control_flow = ControlFlow::Exit;
                            }
                            reply(true, serde_json::Value::Null);
                        }
                        "getAppVersion" => {
                            reply(true, serde_json::json!(env!("CARGO_PKG_VERSION")));
                        }
                        "resetUsage" => {
                            let scope = msg.args.as_str().unwrap_or("session").to_string();
                            let _ = cmd_tx.send(ServiceCommand::ResetUsage(scope));
                            reply(true, serde_json::Value::Null);
                        }
                        "pingTargets" => {
                            let targets: Vec<PingTargetReq> =
                                serde_json::from_value(msg.args.clone()).unwrap_or_default();
                            let wv_proxy = proxy.clone();
                            rt_handle.spawn(async move {
                                let results = ping_targets_tcp(targets).await;
                                let val = serde_json::to_value(results).unwrap_or(serde_json::json!([]));
                                let script = format!(
                                    "window.__wryResolve && window.__wryResolve({id}, true, {val});"
                                );
                                let _ = wv_proxy.send_event(UserEvent::Ipc(
                                    serde_json::json!({ "id": id, "cmd": "__eval", "args": script }).to_string(),
                                ));
                            });
                        }
                        "exportCsv" => {
                            let filename = msg
                                .args
                                .get("filename")
                                .and_then(|x| x.as_str())
                                .unwrap_or("starlink-export.csv");
                            let content = msg
                                .args
                                .get("content")
                                .and_then(|x| x.as_str())
                                .unwrap_or("");
                            let dir = dirs::download_dir().unwrap_or_else(|| std::path::PathBuf::from("."));
                            let safe_name: String = filename
                                .chars()
                                .map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' { c } else { '_' })
                                .collect();
                            let out_path = dir.join(safe_name);
                            match std::fs::write(&out_path, content) {
                                Ok(()) => reply(
                                    true,
                                    serde_json::json!({ "ok": true, "path": out_path.to_string_lossy() }),
                                ),
                                Err(e) => reply(
                                    true,
                                    serde_json::json!({ "ok": false, "error": e.to_string() }),
                                ),
                            }
                        }
                        _ => {
                            reply(true, serde_json::Value::Null);
                        }
                    }
                }
            }
            _ => {}
        }
    });
}

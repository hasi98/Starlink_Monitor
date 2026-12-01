use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ConnectionState {
    Online,
    Searching,
    Booting,
    Stowed,
    Obstructed,
    Disconnected,
    Demo,
}

impl ConnectionState {
    pub fn label(self) -> &'static str {
        match self {
            Self::Online => "ONLINE",
            Self::Searching => "SEARCHING",
            Self::Booting => "BOOTING",
            Self::Stowed => "STOWED",
            Self::Obstructed => "OBSTRUCTED",
            Self::Disconnected => "DISCONNECTED",
            Self::Demo => "DEMO MODE",
        }
    }

    pub fn rgb(self) -> [u8; 3] {
        match self {
            Self::Online => [78, 230, 170],       // #4EE6AA
            Self::Demo => [142, 213, 255],        // #8ED5FF
            Self::Searching | Self::Booting => [251, 191, 36], // #FBBF24
            Self::Obstructed => [251, 146, 60],   // #FB923C
            Self::Stowed => [154, 168, 192],      // #9AA8C0
            Self::Disconnected => [251, 113, 133], // #FB7185
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DataSourceMode {
    Auto,
    Live,
    Demo,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SnowMeltMode {
    Auto,
    AlwaysOn,
    AlwaysOff,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TaskbarMetricId {
    Downlink,
    Uplink,
    Ping,
    Power,
    Uptime,
    Obstruction,
}

impl TaskbarMetricId {
    pub const ALL: [Self; 6] = [
        Self::Downlink,
        Self::Uplink,
        Self::Ping,
        Self::Power,
        Self::Uptime,
        Self::Obstruction,
    ];

    pub fn title(self) -> &'static str {
        match self {
            Self::Downlink => "Downlink Speed",
            Self::Uplink => "Uplink Speed",
            Self::Ping => "Ping Latency",
            Self::Power => "Power Draw",
            Self::Uptime => "Dish Uptime",
            Self::Obstruction => "Obstruction %",
        }
    }

    pub fn sample(self) -> &'static str {
        match self {
            Self::Downlink => "D: 124.3 Mbps",
            Self::Uplink => "U: 18.5 Mbps",
            Self::Ping => "L: 42 ms",
            Self::Power => "P: 34.2 W",
            Self::Uptime => "T: 1d 17h",
            Self::Obstruction => "O: 0.02%",
        }
    }
}

#[derive(Debug, Clone)]
pub struct DishAlert {
    pub key: String,
    pub label: String,
}

#[derive(Debug, Clone)]
pub struct OutageEvent {
    pub cause: String,
    pub start_timestamp_ns: i64,
    pub duration_ns: u64,
    pub did_switch: bool,
}

#[derive(Debug, Clone, Default)]
pub struct HistorySeries {
    pub downlink_bps: Vec<f64>,
    pub uplink_bps: Vec<f64>,
    pub ping_latency_ms: Vec<f64>,
    pub ping_drop_rate: Vec<f64>,
    pub power_watts: Vec<f64>,
    pub outages: Vec<OutageEvent>,
}

#[derive(Debug, Clone)]
pub struct ObstructionMapData {
    pub num_rows: usize,
    pub num_cols: usize,
    pub snr: Vec<f32>,
}

#[derive(Debug, Clone, Default)]
pub struct AlignmentInfo {
    pub has_actuators: bool,
    pub tilt_angle_deg: f64,
    pub boresight_azimuth_deg: f64,
    pub boresight_elevation_deg: f64,
    pub desired_azimuth_deg: f64,
    pub desired_elevation_deg: f64,
    pub attitude_uncertainty_deg: f64,
    pub attitude_estimation_state: String,
    pub actuator_state: String,
    pub mobility_class: String,
}

#[derive(Debug, Clone, Default)]
pub struct GpsInfo {
    pub valid: bool,
    pub sats: i64,
}

#[derive(Debug, Clone, Default)]
pub struct ReadyStates {
    pub scp: bool,
    pub l1l2: bool,
    pub xphy: bool,
    pub aap: bool,
    pub rf: bool,
}

#[derive(Debug, Clone, Default)]
pub struct WifiClientInfo {
    pub name: String,
    pub mac_address: String,
    pub ip_address: String,
    pub iface: String,
    pub signal_strength: Option<f64>,
    pub client_id: Option<i64>,
    pub role: String,
    pub connected_to: String,
    pub snr: Option<f64>,
    pub channel_width_mhz: Option<i64>,
    pub rx_bytes: u64,
    pub tx_bytes: u64,
    pub rx_bps: f64,
    pub tx_bps: f64,
    pub associated_time_s: Option<i64>,
}

#[derive(Debug, Clone, Default)]
pub struct MeshNodeInfo {
    pub device_id: String,
    pub display_name: String,
    pub hardware_version: String,
    pub role: String,
    pub last_seen: String,
}

#[derive(Debug, Clone, Default)]
pub struct RouterInfo {
    pub hardware_version: String,
    pub software_version: String,
    pub public_ipv4: String,
    pub wan_ipv4: String,
    pub clients: Vec<WifiClientInfo>,
    pub mesh_nodes: Vec<MeshNodeInfo>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct DailyUsageEntry {
    pub date: String,
    pub down_bytes: f64,
    pub up_bytes: f64,
    pub kwh: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UsageStats {
    pub session_down_bytes: f64,
    pub session_up_bytes: f64,
    pub session_kwh: f64,
    pub today_down_bytes: f64,
    pub today_up_bytes: f64,
    pub today_kwh: f64,
    pub month_down_bytes: f64,
    pub month_up_bytes: f64,
    pub month_kwh: f64,
    pub peak_down_bps: f64,
    pub peak_up_bps: f64,
    pub today_uptime_pct: f64,
    pub daily_history: Vec<DailyUsageEntry>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct PersistedUsage {
    day_key: String,
    month_key: String,
    today_down_bytes: f64,
    today_up_bytes: f64,
    today_kwh: f64,
    month_down_bytes: f64,
    month_up_bytes: f64,
    month_kwh: f64,
    peak_down_bps: f64,
    peak_up_bps: f64,
    today_online_secs: f64,
    today_total_secs: f64,
    daily_history: Vec<DailyUsageEntry>,
}

pub struct UsageTracker {
    data: PersistedUsage,
    session_down_bytes: f64,
    session_up_bytes: f64,
    session_kwh: f64,
}

impl UsageTracker {
    fn path() -> PathBuf {
        let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
        base.join("StarlinkMonitorRust").join("usage.json")
    }

    pub fn load() -> Self {
        let now = chrono::Local::now();
        let day_key = now.format("%Y-%m-%d").to_string();
        let month_key = now.format("%Y-%m").to_string();

        let mut data = fs::read_to_string(Self::path())
            .ok()
            .and_then(|s| serde_json::from_str::<PersistedUsage>(&s).ok())
            .unwrap_or_default();

        if data.month_key != month_key {
            data.month_key = month_key;
            data.month_down_bytes = 0.0;
            data.month_up_bytes = 0.0;
            data.month_kwh = 0.0;
        }
        if data.day_key != day_key {
            data.day_key = day_key;
            data.today_down_bytes = 0.0;
            data.today_up_bytes = 0.0;
            data.today_kwh = 0.0;
            data.today_online_secs = 0.0;
            data.today_total_secs = 0.0;
        }

        Self {
            data,
            session_down_bytes: 0.0,
            session_up_bytes: 0.0,
            session_kwh: 0.0,
        }
    }

    pub fn record(&mut self, dt_secs: f64, down_bps: f64, up_bps: f64, power_watts: f64) {
        let now = chrono::Local::now();
        let day_key = now.format("%Y-%m-%d").to_string();
        let month_key = now.format("%Y-%m").to_string();

        if self.data.month_key != month_key {
            self.data.month_key = month_key;
            self.data.month_down_bytes = 0.0;
            self.data.month_up_bytes = 0.0;
            self.data.month_kwh = 0.0;
        }
        if self.data.day_key != day_key {
            self.data.day_key = day_key;
            self.data.today_down_bytes = 0.0;
            self.data.today_up_bytes = 0.0;
            self.data.today_kwh = 0.0;
            self.data.today_online_secs = 0.0;
            self.data.today_total_secs = 0.0;
        }

        let d_bytes = (down_bps.max(0.0) / 8.0) * dt_secs;
        let u_bytes = (up_bps.max(0.0) / 8.0) * dt_secs;
        let kwh = (power_watts.max(0.0) / 1000.0) * (dt_secs / 3600.0);

        self.session_down_bytes += d_bytes;
        self.session_up_bytes += u_bytes;
        self.session_kwh += kwh;

        self.data.today_down_bytes += d_bytes;
        self.data.today_up_bytes += u_bytes;
        self.data.today_kwh += kwh;

        self.data.month_down_bytes += d_bytes;
        self.data.month_up_bytes += u_bytes;
        self.data.month_kwh += kwh;

        if down_bps > self.data.peak_down_bps {
            self.data.peak_down_bps = down_bps;
        }
        if up_bps > self.data.peak_up_bps {
            self.data.peak_up_bps = up_bps;
        }

        if let Some(entry) = self
            .data
            .daily_history
            .iter_mut()
            .find(|e| e.date == self.data.day_key)
        {
            entry.down_bytes = self.data.today_down_bytes;
            entry.up_bytes = self.data.today_up_bytes;
            entry.kwh = self.data.today_kwh;
        } else {
            self.data.daily_history.push(DailyUsageEntry {
                date: self.data.day_key.clone(),
                down_bytes: self.data.today_down_bytes,
                up_bytes: self.data.today_up_bytes,
                kwh: self.data.today_kwh,
            });
            if self.data.daily_history.len() > 30 {
                let excess = self.data.daily_history.len() - 30;
                self.data.daily_history.drain(0..excess);
            }
        }
    }

    pub fn record_uptime(&mut self, dt_secs: f64, is_online: bool) {
        self.data.today_total_secs += dt_secs;
        if is_online {
            self.data.today_online_secs += dt_secs;
        }
    }

    pub fn reset(&mut self, scope: &str) {
        match scope {
            "session" => {
                self.session_down_bytes = 0.0;
                self.session_up_bytes = 0.0;
                self.session_kwh = 0.0;
            }
            "today" => {
                self.data.today_down_bytes = 0.0;
                self.data.today_up_bytes = 0.0;
                self.data.today_kwh = 0.0;
                if let Some(e) = self
                    .data
                    .daily_history
                    .iter_mut()
                    .find(|x| x.date == self.data.day_key)
                {
                    e.down_bytes = 0.0;
                    e.up_bytes = 0.0;
                    e.kwh = 0.0;
                }
                self.save();
            }
            "month" => {
                self.data.month_down_bytes = 0.0;
                self.data.month_up_bytes = 0.0;
                self.data.month_kwh = 0.0;
                self.data.peak_down_bps = 0.0;
                self.data.peak_up_bps = 0.0;
                self.save();
            }
            _ => {}
        }
    }

    pub fn save(&self) {
        let p = Self::path();
        if let Some(parent) = p.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(json) = serde_json::to_string_pretty(&self.data) {
            let tmp = p.with_extension("json.tmp");
            if fs::write(&tmp, json).is_ok() {
                let _ = fs::rename(&tmp, &p);
            }
        }
    }

    pub fn snapshot(&self) -> UsageStats {
        UsageStats {
            session_down_bytes: self.session_down_bytes,
            session_up_bytes: self.session_up_bytes,
            session_kwh: self.session_kwh,
            today_down_bytes: self.data.today_down_bytes,
            today_up_bytes: self.data.today_up_bytes,
            today_kwh: self.data.today_kwh,
            month_down_bytes: self.data.month_down_bytes,
            month_up_bytes: self.data.month_up_bytes,
            month_kwh: self.data.month_kwh,
            peak_down_bps: self.data.peak_down_bps,
            peak_up_bps: self.data.peak_up_bps,
            today_uptime_pct: if self.data.today_total_secs > 0.0 {
                (self.data.today_online_secs / self.data.today_total_secs * 100.0).clamp(0.0, 100.0)
            } else {
                100.0
            },
            daily_history: self.data.daily_history.clone(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct StarlinkSnapshot {
    pub is_demo: bool,
    pub reachable: bool,
    pub state: ConnectionState,
    pub error_message: Option<String>,
    pub dish_id: String,
    pub hardware_version: String,
    pub software_version: String,
    pub country_code: String,
    pub bootcount: i64,
    pub uptime_seconds: u64,
    pub downlink_bps: f64,
    pub uplink_bps: f64,
    pub pop_ping_latency_ms: f64,
    pub pop_ping_drop_rate: f64,
    pub power_watts: f64,
    pub hardware_self_test: String,
    pub is_snr_above_noise_floor: bool,
    pub eth_speed_mbps: i64,
    pub class_of_service: String,
    pub connected_routers: Vec<String>,
    pub snow_melt_mode: SnowMeltMode,
    pub fraction_obstructed: f64,
    pub obs_valid_seconds: u64,
    pub obs_patches_valid: i64,
    pub obs_map_valid: bool,
    pub alignment: AlignmentInfo,
    pub gps: GpsInfo,
    pub ready_states: ReadyStates,
    pub alerts: Vec<DishAlert>,
    pub history: HistorySeries,
    pub obstruction_map: Option<ObstructionMapData>,
    pub router: Option<RouterInfo>,
    pub usage: UsageStats,
    pub seconds_until_swupdate_reboot_possible: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppSettings {
    pub dish_address: String,
    pub data_source: DataSourceMode,
    pub poll_interval_ms: u64,
    pub minimize_to_tray: bool,
    pub launch_at_login: bool,
    pub notifications_enabled: bool,
    pub widget_visible: bool,
    pub widget_always_on_top: bool,
    pub widget_pos: Option<[i32; 2]>,
    pub taskbar_enabled: bool,
    pub taskbar_metrics: Vec<TaskbarMetricId>,
    pub taskbar_pos: Option<[i32; 2]>,
    pub monthly_data_cap_gb: f64,
    pub electricity_rate: f64,
    pub currency_symbol: String,
    pub battery_capacity_wh: f64,
    pub gaming_mode: bool,
    pub auto_speedtest_hours: u64,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            dish_address: "192.168.100.1:9200".to_string(),
            data_source: DataSourceMode::Live,
            poll_interval_ms: 1000,
            minimize_to_tray: true,
            launch_at_login: false,
            notifications_enabled: true,
            widget_visible: false,
            widget_always_on_top: true,
            widget_pos: None,
            taskbar_enabled: true,
            taskbar_metrics: vec![TaskbarMetricId::Downlink, TaskbarMetricId::Power],
            taskbar_pos: None,
            monthly_data_cap_gb: 0.0,
            electricity_rate: 0.0,
            currency_symbol: "$".to_string(),
            battery_capacity_wh: 0.0,
            gaming_mode: false,
            auto_speedtest_hours: 0,
        }
    }
}

impl AppSettings {
    pub fn path() -> PathBuf {
        let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
        base.join("StarlinkMonitorRust").join("settings.json")
    }

    pub fn load() -> Self {
        let p = Self::path();
        if let Ok(raw) = fs::read_to_string(&p) {
            if let Ok(mut s) = serde_json::from_str::<Self>(&raw) {
                if s.taskbar_metrics.is_empty() {
                    s.taskbar_metrics = vec![TaskbarMetricId::Downlink, TaskbarMetricId::Power];
                }
                s.taskbar_metrics.truncate(2);
                return s;
            }
        }
        Self::default()
    }

    pub fn save(&self) {
        let p = Self::path();
        if let Some(parent) = p.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(json) = serde_json::to_string_pretty(self) {
            let _ = fs::write(p, json);
        }
    }

    pub fn to_ui_json(&self) -> serde_json::Value {
        serde_json::json!({
            "dishAddress": self.dish_address,
            "dataSource": self.data_source,
            "pollIntervalMs": self.poll_interval_ms,
            "minimizeToTray": self.minimize_to_tray,
            "launchAtLogin": self.launch_at_login,
            "notificationsEnabled": self.notifications_enabled,
            "widgetVisible": self.widget_visible,
            "widgetAlwaysOnTop": self.widget_always_on_top,
            "widgetCompact": false,
            "taskbarEnabled": self.taskbar_enabled,
            "taskbarMetrics": self.taskbar_metrics,
            "monthlyDataCapGb": self.monthly_data_cap_gb,
            "electricityRate": self.electricity_rate,
            "currencySymbol": self.currency_symbol,
            "batteryCapacityWh": self.battery_capacity_wh,
            "gamingMode": self.gaming_mode,
            "autoSpeedtestHours": self.auto_speedtest_hours,
        })
    }
}

impl StarlinkSnapshot {
    pub fn to_ui_json(&self) -> serde_json::Value {
        let state_str = match self.state {
            ConnectionState::Online => "ONLINE",
            ConnectionState::Searching => "SEARCHING",
            ConnectionState::Booting => "BOOTING",
            ConnectionState::Stowed => "STOWED",
            ConnectionState::Obstructed => "OBSTRUCTED",
            ConnectionState::Disconnected => "DISCONNECTED",
            ConnectionState::Demo => "DEMO",
        };
        let snow_str = match self.snow_melt_mode {
            SnowMeltMode::Auto => "AUTO",
            SnowMeltMode::AlwaysOn => "ALWAYS_ON",
            SnowMeltMode::AlwaysOff => "ALWAYS_OFF",
        };
        let now_ms = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);

        serde_json::json!({
            "timestamp": now_ms,
            "mode": if self.is_demo { "demo" } else { "live" },
            "reachable": self.reachable,
            "state": state_str,
            "errorMessage": self.error_message,
            "deviceInfo": {
                "id": self.dish_id,
                "hardwareVersion": self.hardware_version,
                "softwareVersion": self.software_version,
                "countryCode": self.country_code,
                "bootcount": self.bootcount,
                "buildId": "",
            },
            "uptimeSeconds": self.uptime_seconds,
            "downlinkBps": self.downlink_bps,
            "uplinkBps": self.uplink_bps,
            "popPingLatencyMs": self.pop_ping_latency_ms,
            "popPingDropRate": self.pop_ping_drop_rate,
            "powerWatts": self.power_watts,
            "hardwareSelfTest": self.hardware_self_test,
            "signalQuality": 1.0,
            "isSnrAboveNoiseFloor": self.is_snr_above_noise_floor,
            "ethSpeedMbps": self.eth_speed_mbps,
            "classOfService": self.class_of_service,
            "disablementCode": "OKAY",
            "softwareUpdateState": "IDLE",
            "connectedRouters": self.connected_routers,
            "snowMeltMode": snow_str,
            "secondsUntilSwupdateRebootPossible": self.seconds_until_swupdate_reboot_possible,
            "obstruction": {
                "fractionObstructed": self.fraction_obstructed,
                "validSeconds": self.obs_valid_seconds,
                "patchesValid": self.obs_patches_valid,
                "mapValid": self.obs_map_valid,
                "avgProlongedIntervalS": null,
            },
            "alignment": {
                "hasActuators": self.alignment.has_actuators,
                "tiltAngleDeg": self.alignment.tilt_angle_deg,
                "boresightAzimuthDeg": self.alignment.boresight_azimuth_deg,
                "boresightElevationDeg": self.alignment.boresight_elevation_deg,
                "desiredAzimuthDeg": self.alignment.desired_azimuth_deg,
                "desiredElevationDeg": self.alignment.desired_elevation_deg,
                "attitudeUncertaintyDeg": self.alignment.attitude_uncertainty_deg,
                "attitudeEstimationState": self.alignment.attitude_estimation_state,
                "actuatorState": self.alignment.actuator_state,
                "mobilityClass": self.alignment.mobility_class,
            },
            "gps": {
                "valid": self.gps.valid,
                "sats": self.gps.sats,
                "convergenceState": "FILTER_CONVERGED",
            },
            "readyStates": {
                "scp": self.ready_states.scp,
                "l1l2": self.ready_states.l1l2,
                "xphy": self.ready_states.xphy,
                "aap": self.ready_states.aap,
                "rf": self.ready_states.rf,
            },
            "alerts": self.alerts.iter().map(|a| serde_json::json!({
                "key": a.key,
                "label": a.label,
                "severity": "warning",
            })).collect::<Vec<_>>(),
            "history": {
                "downlinkBps": self.history.downlink_bps,
                "uplinkBps": self.history.uplink_bps,
                "pingLatencyMs": self.history.ping_latency_ms,
                "pingDropRate": self.history.ping_drop_rate,
                "powerWatts": self.history.power_watts,
                "outages": self.history.outages.iter().map(|o| {
                    // Starlink outages use GPS epoch nanoseconds (1980-01-06, ~18s ahead of UTC).
                    let unix_ns = if o.start_timestamp_ns > 0 {
                        if o.start_timestamp_ns < 1_650_000_000_000_000_000 {
                            o.start_timestamp_ns + (315_964_800 - 18) * 1_000_000_000
                        } else {
                            o.start_timestamp_ns
                        }
                    } else {
                        0
                    };
                    serde_json::json!({
                        "cause": o.cause,
                        "startTimestampNs": unix_ns,
                        "startTimeMs": unix_ns / 1_000_000,
                        "durationNs": o.duration_ns,
                        "didSwitch": o.did_switch,
                    })
                }).collect::<Vec<_>>(),
            },
            "obstructionMap": self.obstruction_map.as_ref().map(|m| serde_json::json!({
                "numRows": m.num_rows,
                "numCols": m.num_cols,
                "snr": m.snr,
                "mapReferenceFrame": 1,
            })),
            "router": self.router.as_ref().map(|r| serde_json::json!({
                "reachable": true,
                "hardwareVersion": r.hardware_version,
                "softwareVersion": r.software_version,
                "uptimeSeconds": 0,
                "publicIpv4": r.public_ipv4,
                "wanIpv4": r.wan_ipv4,
                "dishPingMs": 0.0,
                "clients": r.clients.iter().map(|c| serde_json::json!({
                    "name": c.name,
                    "macAddress": c.mac_address,
                    "ipAddress": c.ip_address,
                    "iface": c.iface,
                    "signalStrength": c.signal_strength,
                    "clientId": c.client_id,
                    "role": c.role,
                    "connectedTo": c.connected_to,
                    "snr": c.snr,
                    "channelWidthMhz": c.channel_width_mhz,
                    "rxBytes": c.rx_bytes,
                    "txBytes": c.tx_bytes,
                    "rxBps": c.rx_bps,
                    "txBps": c.tx_bps,
                    "associatedTimeS": c.associated_time_s,
                })).collect::<Vec<_>>(),
                "meshNodes": r.mesh_nodes.iter().map(|m| serde_json::json!({
                    "deviceId": m.device_id,
                    "displayName": m.display_name,
                    "hardwareVersion": m.hardware_version,
                    "role": m.role,
                    "lastSeen": m.last_seen,
                })).collect::<Vec<_>>(),
            })),
            "usage": {
                "sessionDownBytes": self.usage.session_down_bytes,
                "sessionUpBytes": self.usage.session_up_bytes,
                "sessionKwh": self.usage.session_kwh,
                "todayDownBytes": self.usage.today_down_bytes,
                "todayUpBytes": self.usage.today_up_bytes,
                "todayKwh": self.usage.today_kwh,
                "monthDownBytes": self.usage.month_down_bytes,
                "monthUpBytes": self.usage.month_up_bytes,
                "monthKwh": self.usage.month_kwh,
                "peakDownBps": self.usage.peak_down_bps,
                "peakUpBps": self.usage.peak_up_bps,
                "todayUptimePct": self.usage.today_uptime_pct,
                "dailyHistory": self.usage.daily_history.iter().map(|d| serde_json::json!({
                    "date": d.date,
                    "downBytes": d.down_bytes,
                    "upBytes": d.up_bytes,
                    "kwh": d.kwh,
                })).collect::<Vec<_>>(),
            },
        })
    }
}

#[derive(Debug, Clone)]
pub enum DishAction {
    Stow(bool),
    Reboot,
    SetSnowMelt(SnowMeltMode),
    ClearObstructionMap,
    RebootRouter,
    FactoryResetRouter,
    SetDishUpdateConfig {
        reboot_hour: Option<i32>,
        defer_updates: Option<bool>,
    },
    SetDishPowerSave {
        enabled: bool,
        start_minutes: i32,
        duration_minutes: i32,
    },
    SetRouterDns {
        nameservers: Vec<String>,
    },
    SetRouterWifi {
        ssids: Vec<(String, String)>, // (iface_or_band, new_ssid)
    },
    SetRouterBypass {
        enabled: bool,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SpeedTestTarget {
    Cloudflare,
    Mlab,
    Fast,
    Router,
}

impl SpeedTestTarget {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Cloudflare => "cloudflare",
            Self::Mlab => "mlab",
            Self::Fast => "fast",
            Self::Router => "router",
        }
    }

    pub fn from_str(s: &str) -> Self {
        match s {
            "mlab" => Self::Mlab,
            "fast" => Self::Fast,
            "router" => Self::Router,
            _ => Self::Cloudflare,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SpeedTestPhase {
    Idle,
    Latency,
    Download,
    Upload,
    Complete,
    Error,
}

#[derive(Debug, Clone)]
pub struct SpeedTestProgress {
    pub running: bool,
    pub target: SpeedTestTarget,
    pub phase: SpeedTestPhase,
    pub progress_pct: f32,
    pub current_mbps: f64,
    pub latency_ms: Option<f64>,
    pub loaded_latency_ms: Option<f64>,
    pub bufferbloat_grade: Option<String>,
    pub download_mbps: Option<f64>,
    pub upload_mbps: Option<f64>,
    pub error: Option<String>,
}

impl Default for SpeedTestProgress {
    fn default() -> Self {
        Self {
            running: false,
            target: SpeedTestTarget::Cloudflare,
            phase: SpeedTestPhase::Idle,
            progress_pct: 0.0,
            current_mbps: 0.0,
            latency_ms: None,
            loaded_latency_ms: None,
            bufferbloat_grade: None,
            download_mbps: None,
            upload_mbps: None,
            error: None,
        }
    }
}

#[derive(Debug, Clone)]
pub struct SpeedTestResult {
    pub timestamp_label: String,
    pub target: SpeedTestTarget,
    pub latency_ms: f64,
    pub download_mbps: f64,
    pub upload_mbps: f64,
}

pub fn format_speed(bps: f64) -> (String, &'static str) {
    let mbps = bps / 1_000_000.0;
    if mbps >= 100.0 {
        (format!("{:.0}", mbps), "Mbps")
    } else if mbps >= 10.0 {
        (format!("{:.1}", mbps), "Mbps")
    } else if mbps >= 1.0 {
        (format!("{:.2}", mbps), "Mbps")
    } else {
        (format!("{:.0}", bps / 1000.0), "Kbps")
    }
}

pub fn format_uptime(seconds: u64) -> String {
    let d = seconds / 86400;
    let h = (seconds % 86400) / 3600;
    let m = (seconds % 3600) / 60;
    let s = seconds % 60;
    if d > 0 {
        format!("{d}d {h}h {m}m")
    } else if h > 0 {
        format!("{h}h {m}m {s}s")
    } else {
        format!("{m}m {s}s")
    }
}

pub fn format_duration_ns(ns: u64) -> String {
    let ms = ns as f64 / 1_000_000.0;
    if ms < 1000.0 {
        format!("{:.0} ms", ms)
    } else {
        let sec = ms / 1000.0;
        if sec < 60.0 {
            format!("{:.1}s", sec)
        } else {
            format!("{}m {:.0}s", (sec as u64) / 60, sec % 60.0)
        }
    }
}

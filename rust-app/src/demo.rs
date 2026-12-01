use crate::types::{
    AlignmentInfo, ConnectionState, DishAlert, GpsInfo, HistorySeries, MeshNodeInfo,
    ObstructionMapData, OutageEvent, ReadyStates, RouterInfo, SnowMeltMode, StarlinkSnapshot,
    UsageStats, WifiClientInfo,
};

const GRID_SIZE: usize = 123;

pub struct DemoProvider {
    tick: u64,
    stowed: bool,
    snow_melt: SnowMeltMode,
    dl_hist: Vec<f64>,
    ul_hist: Vec<f64>,
    ping_hist: Vec<f64>,
    drop_hist: Vec<f64>,
    power_hist: Vec<f64>,
    snr_grid: Vec<f32>,
}

impl DemoProvider {
    pub fn new() -> Self {
        let mut dl_hist = Vec::with_capacity(300);
        let mut ul_hist = Vec::with_capacity(300);
        let mut ping_hist = Vec::with_capacity(300);
        let mut drop_hist = Vec::with_capacity(300);
        let mut power_hist = Vec::with_capacity(300);

        for i in 0..300 {
            let fi = i as f64;
            dl_hist.push(118_000_000.0 + (fi * 0.08).sin() * 34_000_000.0);
            ul_hist.push(17_000_000.0 + (fi * 0.1).cos() * 4_500_000.0);
            ping_hist.push(32.0 + (fi * 0.15).sin() * 6.0);
            drop_hist.push(if i % 97 == 0 { 0.02 } else { 0.0 });
            power_hist.push(33.0 + (fi * 0.12).sin() * 5.0);
        }

        let mut p = Self {
            tick: 0,
            stowed: false,
            snow_melt: SnowMeltMode::Auto,
            dl_hist,
            ul_hist,
            ping_hist,
            drop_hist,
            power_hist,
            snr_grid: Vec::new(),
        };
        p.reset_map();
        p
    }

    pub fn set_stowed(&mut self, stowed: bool) {
        self.stowed = stowed;
    }

    pub fn set_snow_melt(&mut self, mode: SnowMeltMode) {
        self.snow_melt = mode;
    }

    pub fn reset_map(&mut self) {
        let mut snr = Vec::with_capacity(GRID_SIZE * GRID_SIZE);
        let center = (GRID_SIZE as f32 - 1.0) / 2.0;
        let radius = center - 2.0;
        for r in 0..GRID_SIZE {
            for c in 0..GRID_SIZE {
                let dx = c as f32 - center;
                let dy = r as f32 - center;
                let dist = (dx * dx + dy * dy).sqrt();
                if dist > radius {
                    snr.push(-1.0);
                } else {
                    let angle = dy.atan2(dx);
                    let in_tree = dist > radius * 0.72 && angle > 0.35 && angle < 1.05;
                    snr.push(if in_tree { 0.08 } else { 0.92 });
                }
            }
        }
        self.snr_grid = snr;
    }

    pub fn next_snapshot(&mut self, error_message: Option<String>) -> StarlinkSnapshot {
        self.tick += 1;
        let ft = self.tick as f64;
        let dl = if self.stowed {
            0.0
        } else {
            (126_000_000.0 + (ft * 0.25).sin() * 38_000_000.0).max(2_000_000.0)
        };
        let ul = if self.stowed {
            0.0
        } else {
            (18_500_000.0 + (ft * 0.2).cos() * 4_500_000.0).max(500_000.0)
        };
        let ping = if self.stowed {
            0.0
        } else {
            (34.0 + (ft * 0.3).sin() * 7.0).max(20.0)
        };
        let drop = if self.stowed { 1.0 } else { 0.0 };
        let power = if self.stowed {
            11.5
        } else {
            32.0 + (ft * 0.22).sin() * 5.0
        };

        self.dl_hist.remove(0);
        self.dl_hist.push(dl);
        self.ul_hist.remove(0);
        self.ul_hist.push(ul);
        self.ping_hist.remove(0);
        self.ping_hist.push(ping);
        self.drop_hist.remove(0);
        self.drop_hist.push(drop);
        self.power_hist.remove(0);
        self.power_hist.push(power);

        StarlinkSnapshot {
            is_demo: true,
            reachable: true,
            state: if self.stowed {
                ConnectionState::Stowed
            } else {
                ConnectionState::Demo
            },
            error_message,
            dish_id: "ut01000000-00000000-0000demo".to_string(),
            hardware_version: "rev4_catapult_proto1 (Demo)".to_string(),
            software_version: "2026.11.16.cr91484-demo".to_string(),
            country_code: "US".to_string(),
            bootcount: 42,
            uptime_seconds: 186_420 + self.tick,
            downlink_bps: dl,
            uplink_bps: ul,
            pop_ping_latency_ms: ping,
            pop_ping_drop_rate: drop,
            power_watts: power,
            hardware_self_test: "PASSED".to_string(),
            is_snr_above_noise_floor: !self.stowed,
            eth_speed_mbps: 1000,
            class_of_service: "CONSUMER".to_string(),
            connected_routers: vec!["Router-DEMO-01".to_string()],
            snow_melt_mode: self.snow_melt,
            fraction_obstructed: 0.018,
            obs_valid_seconds: 86_400 + self.tick,
            obs_patches_valid: 4920,
            obs_map_valid: true,
            alignment: AlignmentInfo {
                has_actuators: false,
                tilt_angle_deg: 19.4,
                boresight_azimuth_deg: 1.2 + (ft * 0.05).sin() * 0.2,
                boresight_elevation_deg: 70.6,
                desired_azimuth_deg: 0.5,
                desired_elevation_deg: 72.0,
                attitude_uncertainty_deg: 0.41,
                attitude_estimation_state: "FILTER_CONVERGED".to_string(),
                actuator_state: "ACTUATOR_STATE_IDLE".to_string(),
                mobility_class: "STATIONARY".to_string(),
            },
            gps: GpsInfo {
                valid: true,
                sats: 17,
            },
            ready_states: ReadyStates {
                scp: !self.stowed,
                l1l2: !self.stowed,
                xphy: !self.stowed,
                aap: !self.stowed,
                rf: !self.stowed,
            },
            alerts: if self.stowed {
                vec![DishAlert {
                    key: "stowed".to_string(),
                    label: "Dish is stowed (Demo)".to_string(),
                }]
            } else {
                Vec::new()
            },
            history: HistorySeries {
                downlink_bps: self.dl_hist.clone(),
                uplink_bps: self.ul_hist.clone(),
                ping_latency_ms: self.ping_hist.clone(),
                ping_drop_rate: self.drop_hist.clone(),
                power_watts: self.power_hist.clone(),
                outages: vec![
                    OutageEvent {
                        cause: "NO_SATS".to_string(),
                        start_timestamp_ns: (std::time::SystemTime::now()
                            .duration_since(std::time::UNIX_EPOCH)
                            .map(|d| d.as_nanos() as i64)
                            .unwrap_or(0))
                            - 180_000_000_000,
                        duration_ns: 2_100_000_000,
                        did_switch: true,
                    },
                    OutageEvent {
                        cause: "OBSTRUCTED".to_string(),
                        start_timestamp_ns: (std::time::SystemTime::now()
                            .duration_since(std::time::UNIX_EPOCH)
                            .map(|d| d.as_nanos() as i64)
                            .unwrap_or(0))
                            - 620_000_000_000,
                        duration_ns: 850_000_000,
                        did_switch: false,
                    },
                ],
            },
            obstruction_map: Some(ObstructionMapData {
                num_rows: GRID_SIZE,
                num_cols: GRID_SIZE,
                snr: self.snr_grid.clone(),
            }),
            router: Some(RouterInfo {
                hardware_version: "v3 (Demo)".to_string(),
                software_version: "2026.11.16.mr-demo".to_string(),
                public_ipv4: "198.51.100.42".to_string(),
                wan_ipv4: "100.64.12.88".to_string(),
                clients: vec![
                    WifiClientInfo {
                        name: "Workstation-PC".to_string(),
                        mac_address: "aa:bb:cc:11:22:33".to_string(),
                        ip_address: "192.168.1.101".to_string(),
                        iface: "ETH".to_string(),
                        signal_strength: None,
                        client_id: Some(1001),
                        role: "CLIENT".to_string(),
                        connected_to: "Main Router".to_string(),
                        snr: None,
                        channel_width_mhz: None,
                        rx_bytes: 1_240_000_000,
                        tx_bytes: 210_000_000,
                        rx_bps: 12_400_000.0,
                        tx_bps: 1_800_000.0,
                        associated_time_s: Some(14_200),
                    },
                    WifiClientInfo {
                        name: "Phone-5GHz".to_string(),
                        mac_address: "aa:bb:cc:44:55:66".to_string(),
                        ip_address: "192.168.1.108".to_string(),
                        iface: "WL5".to_string(),
                        signal_strength: Some(-54.0),
                        client_id: Some(1002),
                        role: "CLIENT".to_string(),
                        connected_to: "Main Router".to_string(),
                        snr: Some(36.0),
                        channel_width_mhz: Some(80),
                        rx_bytes: 420_000_000,
                        tx_bytes: 48_000_000,
                        rx_bps: 850_000.0,
                        tx_bps: 120_000.0,
                        associated_time_s: Some(5_400),
                    },
                ],
                mesh_nodes: vec![MeshNodeInfo {
                    device_id: "Router-DEMO-01".to_string(),
                    display_name: "Main Router".to_string(),
                    hardware_version: "v3 (Demo)".to_string(),
                    role: "CONTROLLER".to_string(),
                    last_seen: "Online".to_string(),
                }],
            }),
            usage: UsageStats::default(),
            seconds_until_swupdate_reboot_possible: Some(-1),
        }
    }
}

use crate::types::{format_speed, ConnectionState, StarlinkSnapshot};
use muda::{Menu, MenuEvent, MenuItem, PredefinedMenuItem};
use std::collections::HashMap;
use tray_icon::{Icon, MouseButton, TrayIcon, TrayIconBuilder, TrayIconEvent};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TrayAction {
    OpenDashboard,
    ToggleWidget,
    ToggleTaskbar,
    Quit,
}

pub struct TrayController {
    tray: Option<TrayIcon>,
    icons: HashMap<u8, Icon>,
    open_id: muda::MenuId,
    widget_id: muda::MenuId,
    taskbar_id: muda::MenuId,
    quit_id: muda::MenuId,
}

fn state_key(s: ConnectionState) -> u8 {
    match s {
        ConnectionState::Online => 0,
        ConnectionState::Demo => 1,
        ConnectionState::Searching | ConnectionState::Booting => 2,
        ConnectionState::Obstructed => 3,
        ConnectionState::Stowed => 4,
        ConnectionState::Disconnected => 5,
    }
}

fn build_state_icon(rgb: [u8; 3]) -> Icon {
    let size = 32usize;
    let mut rgba = vec![0u8; size * size * 4];
    let cx = 15.5f32;
    let cy = 15.5f32;

    for y in 0..size {
        for x in 0..size {
            let dx = x as f32 - cx;
            let dy = y as f32 - cy;
            let dist = (dx * dx + dy * dy).sqrt();
            let idx = (y * size + x) * 4;
            if dist <= 14.5 {
                let mut pr = 10u8;
                let mut pg = 15u8;
                let mut pb = 24u8; // #0A0F18
                if (11.2..=13.8).contains(&dist) || dist <= 5.2 {
                    pr = rgb[0];
                    pg = rgb[1];
                    pb = rgb[2];
                } else if (7.4..=9.2).contains(&dist) && dy < 2.0 {
                    pr = 234;
                    pg = 240;
                    pb = 250; // #EAF0FA
                }
                let pa = if dist > 13.5 {
                    ((14.5 - dist) * 255.0).clamp(0.0, 255.0) as u8
                } else {
                    255
                };
                rgba[idx] = pr;
                rgba[idx + 1] = pg;
                rgba[idx + 2] = pb;
                rgba[idx + 3] = pa;
            }
        }
    }
    Icon::from_rgba(rgba, size as u32, size as u32).expect("valid tray icon")
}

impl TrayController {
    pub fn new() -> Self {
        let menu = Menu::new();
        let open_item = MenuItem::new("Open Dashboard", true, None);
        let widget_item = MenuItem::new("Toggle Desktop Widget", true, None);
        let taskbar_item = MenuItem::new("Toggle Taskbar Monitor", true, None);
        let quit_item = MenuItem::new("Quit Starlink Monitor", true, None);

        let _ = menu.append(&open_item);
        let _ = menu.append(&widget_item);
        let _ = menu.append(&taskbar_item);
        let _ = menu.append(&PredefinedMenuItem::separator());
        let _ = menu.append(&quit_item);

        let mut icons = HashMap::new();
        for s in [
            ConnectionState::Online,
            ConnectionState::Demo,
            ConnectionState::Searching,
            ConnectionState::Obstructed,
            ConnectionState::Stowed,
            ConnectionState::Disconnected,
        ] {
            icons.insert(state_key(s), build_state_icon(s.rgb()));
        }

        let initial_icon = icons.get(&0).unwrap().clone();
        let tray = TrayIconBuilder::new()
            .with_menu(Box::new(menu))
            .with_tooltip("Starlink Monitor")
            .with_icon(initial_icon)
            .build()
            .ok();

        Self {
            tray,
            icons,
            open_id: open_item.id().clone(),
            widget_id: widget_item.id().clone(),
            taskbar_id: taskbar_item.id().clone(),
            quit_id: quit_item.id().clone(),
        }
    }

    pub fn update(&self, snap: &StarlinkSnapshot) {
        let Some(tray) = &self.tray else { return; };
        if let Some(icon) = self.icons.get(&state_key(snap.state)) {
            let _ = tray.set_icon(Some(icon.clone()));
        }
        let (dl_v, dl_u) = format_speed(snap.downlink_bps);
        let (ul_v, ul_u) = format_speed(snap.uplink_bps);
        let ping = if snap.pop_ping_latency_ms > 0.0 {
            format!("{:.0} ms", snap.pop_ping_latency_ms)
        } else {
            "-- ms".to_string()
        };
        let tip = format!(
            "Starlink • {}\n↓ {} {}  ↑ {} {}  • {}",
            snap.state.label(),
            dl_v,
            dl_u,
            ul_v,
            ul_u,
            ping
        );
        let _ = tray.set_tooltip(Some(tip));
    }

    pub fn poll_actions(&self) -> Vec<TrayAction> {
        let mut actions = Vec::new();
        while let Ok(ev) = TrayIconEvent::receiver().try_recv() {
            if matches!(
                ev,
                TrayIconEvent::DoubleClick {
                    button: MouseButton::Left,
                    ..
                }
            ) {
                actions.push(TrayAction::OpenDashboard);
            }
        }
        while let Ok(ev) = MenuEvent::receiver().try_recv() {
            if ev.id == self.open_id {
                actions.push(TrayAction::OpenDashboard);
            } else if ev.id == self.widget_id {
                actions.push(TrayAction::ToggleWidget);
            } else if ev.id == self.taskbar_id {
                actions.push(TrayAction::ToggleTaskbar);
            } else if ev.id == self.quit_id {
                actions.push(TrayAction::Quit);
            }
        }
        actions
    }
}

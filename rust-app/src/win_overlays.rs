use crate::types::{
    format_speed, format_uptime, AppSettings, StarlinkSnapshot, TaskbarMetricId,
};
use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use std::ptr::{null, null_mut};
use std::sync::{Arc, Mutex};
use windows_sys::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINT, RECT, SIZE, WPARAM};
use windows_sys::Win32::Graphics::Gdi::{
    CreateCompatibleDC, CreateDIBSection, CreateFontW, CreateSolidBrush, DeleteDC, DeleteObject,
    DrawTextW, FillRect, GetDeviceCaps, GetMonitorInfoW, MonitorFromWindow, SelectObject,
    SetBkMode, SetTextColor, AC_SRC_ALPHA, AC_SRC_OVER, ANTIALIASED_QUALITY, BITMAPINFO,
    BITMAPINFOHEADER, BI_RGB, BLENDFUNCTION, CLEARTYPE_QUALITY, DIB_RGB_COLORS, DT_LEFT,
    DT_NOCLIP, DT_RIGHT, DT_SINGLELINE, FW_BOLD, FW_NORMAL, FW_SEMIBOLD, HBITMAP, HFONT,
    LOGPIXELSY, MONITORINFO, MONITOR_DEFAULTTONEAREST, TRANSPARENT,
};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW, HKEY_CURRENT_USER,
    KEY_READ, KEY_SET_VALUE, REG_SZ,
};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::ReleaseCapture;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, FindWindowExW, FindWindowW,
    GetClassNameW, GetForegroundWindow, GetSystemMetrics, GetWindowRect, IsWindowVisible,
    LoadCursorW, PeekMessageW, RegisterClassW, SendMessageW, SetWindowPos, ShowWindow,
    TranslateMessage, UpdateLayeredWindow, CS_DBLCLKS, HTCAPTION, HWND_TOPMOST, IDC_ARROW, MSG,
    PM_REMOVE, SM_CXSCREEN, SM_CYSCREEN, SWP_NOACTIVATE, SW_HIDE, SW_SHOWNOACTIVATE, ULW_ALPHA,
    WM_EXITSIZEMOVE, WM_LBUTTONDBLCLK, WM_LBUTTONDOWN, WM_LBUTTONUP, WM_NCLBUTTONDOWN, WNDCLASSW,
    WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_POPUP,
};

fn wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

pub fn is_launch_at_login_enabled() -> bool {
    unsafe {
        let subkey = wide("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
        let val_name = wide("StarlinkMonitor");
        let mut hkey = null_mut();
        if RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_READ, &mut hkey) == 0 {
            let mut size: u32 = 0;
            let exists = RegQueryValueExW(
                hkey,
                val_name.as_ptr(),
                null_mut(),
                null_mut(),
                null_mut(),
                &mut size,
            ) == 0;
            RegCloseKey(hkey);
            return exists;
        }
        false
    }
}

pub fn set_launch_at_login(enabled: bool) {
    unsafe {
        let subkey = wide("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
        let val_name = wide("StarlinkMonitor");
        let mut hkey = null_mut();
        if RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_SET_VALUE, &mut hkey) == 0 {
            if enabled {
                if let Ok(exe) = std::env::current_exe() {
                    let exe_w = wide(&format!("\"{}\"", exe.to_string_lossy()));
                    RegSetValueExW(
                        hkey,
                        val_name.as_ptr(),
                        0,
                        REG_SZ,
                        exe_w.as_ptr() as *const u8,
                        (exe_w.len() * 2) as u32,
                    );
                }
            } else {
                RegDeleteValueW(hkey, val_name.as_ptr());
            }
            RegCloseKey(hkey);
        }
    }
}

#[derive(Default)]
pub struct OverlayEvents {
    pub open_dashboard: bool,
    pub toggle_popover: bool,
    pub new_widget_pos: Option<[i32; 2]>,
}

struct OverlayShared {
    events: OverlayEvents,
    taskbar_hwnd: isize,
    widget_hwnd: isize,
}

unsafe extern "system" fn overlay_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    let ptr = windows_sys::Win32::UI::WindowsAndMessaging::GetWindowLongPtrW(
        hwnd,
        windows_sys::Win32::UI::WindowsAndMessaging::GWLP_USERDATA,
    ) as *const Mutex<OverlayShared>;

    match msg {
        WM_LBUTTONDOWN => {
            if !ptr.is_null() {
                if let Ok(guard) = (*ptr).lock() {
                    if hwnd as isize == guard.widget_hwnd {
                        drop(guard);
                        ReleaseCapture();
                        SendMessageW(hwnd, WM_NCLBUTTONDOWN, HTCAPTION as WPARAM, 0);
                    }
                }
            }
            0
        }
        WM_LBUTTONUP => {
            if !ptr.is_null() {
                if let Ok(mut guard) = (*ptr).lock() {
                    if hwnd as isize == guard.taskbar_hwnd {
                        guard.events.toggle_popover = true;
                    }
                }
            }
            0
        }
        WM_LBUTTONDBLCLK => {
            if !ptr.is_null() {
                if let Ok(mut guard) = (*ptr).lock() {
                    guard.events.open_dashboard = true;
                }
            }
            0
        }
        WM_EXITSIZEMOVE => {
            if !ptr.is_null() {
                let mut r = RECT {
                    left: 0,
                    top: 0,
                    right: 0,
                    bottom: 0,
                };
                if GetWindowRect(hwnd, &mut r) != 0 {
                    if let Ok(mut guard) = (*ptr).lock() {
                        if hwnd as isize == guard.widget_hwnd {
                            guard.events.new_widget_pos = Some([r.left, r.top]);
                        }
                    }
                }
            }
            0
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

unsafe fn compute_locked_taskbar_pos(tb_w: i32, tb_h: i32) -> (i32, i32) {
    let tray = FindWindowW(wide("Shell_TrayWnd").as_ptr(), null());
    if !tray.is_null() {
        let mut r_tray = RECT {
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
        };
        if GetWindowRect(tray, &mut r_tray) != 0 && r_tray.bottom > r_tray.top {
            let notify = FindWindowExW(tray, null_mut(), wide("TrayNotifyWnd").as_ptr(), null());
            let mut r_notify = RECT {
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
            };
            let tray_h = r_tray.bottom - r_tray.top;
            let y = r_tray.top + ((tray_h - tb_h) / 2).max(1);
            if !notify.is_null() && GetWindowRect(notify, &mut r_notify) != 0 && r_notify.left > tb_w {
                let x = r_notify.left - tb_w - 8;
                return (x, y);
            }
            return (r_tray.right - tb_w - 220, y);
        }
    }
    let sw = GetSystemMetrics(SM_CXSCREEN);
    let sh = GetSystemMetrics(SM_CYSCREEN);
    (sw - tb_w - 220, sh - tb_h - 6)
}

pub struct NativeOverlays {
    shared: Arc<Mutex<OverlayShared>>,
    taskbar_hwnd: HWND,
    widget_hwnd: HWND,
    font_small: HFONT,
    font_tb: HFONT,
    font_bold: HFONT,
    font_title: HFONT,
    dpi_scale: f32,
    taskbar_visible: bool,
    widget_visible: bool,
}

impl NativeOverlays {
    pub fn new(settings: &AppSettings) -> Self {
        unsafe {
            let hinst = GetModuleHandleW(null());
            let cls_name = wide("StarlinkMonitorOverlayCls");
            let wc = WNDCLASSW {
                style: CS_DBLCLKS,
                lpfnWndProc: Some(overlay_wnd_proc),
                cbClsExtra: 0,
                cbWndExtra: 0,
                hInstance: hinst,
                hIcon: null_mut(),
                hCursor: LoadCursorW(null_mut(), IDC_ARROW),
                hbrBackground: null_mut(),
                lpszMenuName: null(),
                lpszClassName: cls_name.as_ptr(),
            };
            RegisterClassW(&wc);

            let screen_dc = CreateCompatibleDC(null_mut());
            let dpi = GetDeviceCaps(screen_dc, LOGPIXELSY as i32).max(96) as f32;
            DeleteDC(screen_dc);
            let dpi_scale = dpi / 96.0;

            let sw = GetSystemMetrics(SM_CXSCREEN);
            let sh = GetSystemMetrics(SM_CYSCREEN);

            let tb_w = (132.0 * dpi_scale).round() as i32;
            let tb_h = (34.0 * dpi_scale).round() as i32;
            let (tb_x, tb_y) = compute_locked_taskbar_pos(tb_w, tb_h);

            let wg_w = 270;
            let wg_h = 112;
            let [wg_x, wg_y] = settings.widget_pos.unwrap_or([sw - wg_w - 24, sh - wg_h - 64]);

            let ex_style = WS_EX_LAYERED | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;

            let taskbar_hwnd = CreateWindowExW(
                ex_style,
                cls_name.as_ptr(),
                wide("StarlinkTaskbar").as_ptr(),
                WS_POPUP,
                tb_x,
                tb_y,
                tb_w,
                tb_h,
                null_mut(),
                null_mut(),
                hinst,
                null(),
            );

            let widget_hwnd = CreateWindowExW(
                ex_style,
                cls_name.as_ptr(),
                wide("StarlinkWidget").as_ptr(),
                WS_POPUP,
                wg_x,
                wg_y,
                wg_w,
                wg_h,
                null_mut(),
                null_mut(),
                hinst,
                null(),
            );

            let shared = Arc::new(Mutex::new(OverlayShared {
                events: OverlayEvents::default(),
                taskbar_hwnd: taskbar_hwnd as isize,
                widget_hwnd: widget_hwnd as isize,
            }));

            let raw_ptr = Arc::as_ptr(&shared) as isize;
            windows_sys::Win32::UI::WindowsAndMessaging::SetWindowLongPtrW(
                taskbar_hwnd,
                windows_sys::Win32::UI::WindowsAndMessaging::GWLP_USERDATA,
                raw_ptr,
            );
            windows_sys::Win32::UI::WindowsAndMessaging::SetWindowLongPtrW(
                widget_hwnd,
                windows_sys::Win32::UI::WindowsAndMessaging::GWLP_USERDATA,
                raw_ptr,
            );

            let font_tb = CreateFontW(
                (-11.5 * dpi_scale).round() as i32,
                0,
                0,
                0,
                FW_NORMAL as i32,
                0,
                0,
                0,
                1,
                0,
                0,
                ANTIALIASED_QUALITY as u32,
                0,
                wide("Segoe UI").as_ptr(),
            );
            let font_small = CreateFontW(
                -12,
                0,
                0,
                0,
                FW_SEMIBOLD as i32,
                0,
                0,
                0,
                1,
                0,
                0,
                CLEARTYPE_QUALITY as u32,
                0,
                wide("Consolas").as_ptr(),
            );
            let font_bold = CreateFontW(
                -15,
                0,
                0,
                0,
                FW_BOLD as i32,
                0,
                0,
                0,
                1,
                0,
                0,
                CLEARTYPE_QUALITY as u32,
                0,
                wide("Segoe UI").as_ptr(),
            );
            let font_title = CreateFontW(
                -11,
                0,
                0,
                0,
                FW_BOLD as i32,
                0,
                0,
                0,
                1,
                0,
                0,
                CLEARTYPE_QUALITY as u32,
                0,
                wide("Segoe UI").as_ptr(),
            );

            if settings.taskbar_enabled {
                ShowWindow(taskbar_hwnd, SW_SHOWNOACTIVATE);
            }
            if settings.widget_visible {
                ShowWindow(widget_hwnd, SW_SHOWNOACTIVATE);
            }

            Self {
                shared,
                taskbar_hwnd,
                widget_hwnd,
                font_small,
                font_tb,
                font_bold,
                font_title,
                dpi_scale,
                taskbar_visible: settings.taskbar_enabled,
                widget_visible: settings.widget_visible,
            }
        }
    }

    pub fn pump_messages(&self) -> OverlayEvents {
        unsafe {
            let mut msg: MSG = std::mem::zeroed();
            for hwnd in [self.taskbar_hwnd, self.widget_hwnd] {
                while PeekMessageW(&mut msg, hwnd, 0, 0, PM_REMOVE) != 0 {
                    TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            }
            if self.taskbar_visible {
                SetWindowPos(
                    self.taskbar_hwnd,
                    HWND_TOPMOST,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOACTIVATE
                        | windows_sys::Win32::UI::WindowsAndMessaging::SWP_NOMOVE
                        | windows_sys::Win32::UI::WindowsAndMessaging::SWP_NOSIZE,
                );
            }
        }
        let mut guard = self.shared.lock().unwrap();
        std::mem::take(&mut guard.events)
    }

    pub fn taskbar_rect(&self) -> (i32, i32, i32, i32) {
        let tb_w = (128.0 * self.dpi_scale).round() as i32;
        let tb_h = (24.0 * self.dpi_scale).round() as i32;
        let (x, y) = unsafe { compute_locked_taskbar_pos(tb_w, tb_h) };
        (x, y, tb_w, tb_h)
    }

    pub fn update(&mut self, snap: &StarlinkSnapshot, settings: &AppSettings) {
        unsafe {
            let show_tb = settings.taskbar_enabled && !is_fullscreen_app_active(self.taskbar_hwnd);
            if show_tb != self.taskbar_visible {
                self.taskbar_visible = show_tb;
                ShowWindow(
                    self.taskbar_hwnd,
                    if self.taskbar_visible {
                        SW_SHOWNOACTIVATE
                    } else {
                        SW_HIDE
                    },
                );
            }
            if settings.widget_visible != self.widget_visible {
                self.widget_visible = settings.widget_visible;
                ShowWindow(
                    self.widget_hwnd,
                    if self.widget_visible {
                        SW_SHOWNOACTIVATE
                    } else {
                        SW_HIDE
                    },
                );
            }

            if self.taskbar_visible {
                let metrics: Vec<TaskbarMetricId> = if settings.taskbar_metrics.is_empty() {
                    vec![TaskbarMetricId::Downlink, TaskbarMetricId::Power]
                } else {
                    settings.taskbar_metrics.iter().copied().take(2).collect()
                };
                let label_text = metrics
                    .iter()
                    .map(|m| format_taskbar_pill_metric(*m, snap))
                    .collect::<Vec<_>>()
                    .join(" · ");

                let tb_h = (24.0 * self.dpi_scale).round() as i32;
                let text_left = (20.0 * self.dpi_scale).round() as i32;
                let right_pad = (10.0 * self.dpi_scale).round() as i32;

                // Measure exact text width so the pill has zero wasted empty space
                let measure_dc = CreateCompatibleDC(null_mut());
                let old_mf = SelectObject(measure_dc, self.font_tb as _);
                let mut calc_r = RECT {
                    left: 0,
                    top: 0,
                    right: 400,
                    bottom: tb_h,
                };
                let tw = wide(&label_text);
                DrawTextW(
                    measure_dc,
                    tw.as_ptr(),
                    -1,
                    &mut calc_r,
                    windows_sys::Win32::Graphics::Gdi::DT_CALCRECT | DT_SINGLELINE | DT_NOCLIP,
                );
                SelectObject(measure_dc, old_mf);
                DeleteDC(measure_dc);

                let text_w = (calc_r.right - calc_r.left).max(20);
                let tb_w = text_left + text_w + right_pad;

                let (tb_x, tb_y) = compute_locked_taskbar_pos(tb_w, tb_h);
                SetWindowPos(
                    self.taskbar_hwnd,
                    HWND_TOPMOST,
                    tb_x,
                    tb_y,
                    tb_w,
                    tb_h,
                    SWP_NOACTIVATE,
                );
                self.render_taskbar(snap, &label_text, tb_w, tb_h, text_left, right_pad);
            }
            if self.widget_visible {
                self.render_widget(snap);
            }
        }
    }

    unsafe fn render_taskbar(
        &self,
        snap: &StarlinkSnapshot,
        label_text: &str,
        w: i32,
        h: i32,
        text_left: i32,
        right_pad: i32,
    ) {
        // First render white text onto black background to extract crisp anti-aliased text alpha
        let (text_hdc, text_hbmp, text_bits) = create_dib(w, h);
        let old_font = SelectObject(text_hdc, self.font_tb as _);
        SetBkMode(text_hdc, TRANSPARENT as i32);
        let black_brush = CreateSolidBrush(0x000000);
        let full = RECT {
            left: 0,
            top: 0,
            right: w,
            bottom: h,
        };
        FillRect(text_hdc, &full, black_brush);

        let mut r_text = RECT {
            left: text_left,
            top: 0,
            right: w - right_pad + 2,
            bottom: h,
        };
        SetTextColor(text_hdc, 0x00F8FAFC);
        let tw = wide(label_text);
        DrawTextW(
            text_hdc,
            tw.as_ptr(),
            -1,
            &mut r_text,
            DT_LEFT | windows_sys::Win32::Graphics::Gdi::DT_VCENTER | DT_SINGLELINE | DT_NOCLIP,
        );

        let text_slice = std::slice::from_raw_parts(text_bits as *const u32, (w * h) as usize);

        // Now compose the compact rounded pill + status dot + anti-aliased text in final DIB
        let (hdc, hbmp, bits) = create_dib(w, h);
        let slice = std::slice::from_raw_parts_mut(bits as *mut u32, (w * h) as usize);

        let radius = (h as f32) * 0.5;
        let dot_cx = (10.5 * self.dpi_scale) as f32;
        let dot_cy = (h as f32) * 0.5;
        let dot_r = (3.4 * self.dpi_scale) as f32;
        let [sr, sg, sb] = snap.state.rgb();

        for y in 0..h {
            for x in 0..w {
                let idx = (y * w + x) as usize;
                let fx = x as f32 + 0.5;
                let fy = y as f32 + 0.5;

                // Distance to rounded-rect pill
                let half_w = (w as f32) * 0.5 - 1.0;
                let half_h = (h as f32) * 0.5 - 1.0;
                let cx = fx - (w as f32) * 0.5;
                let cy = fy - (h as f32) * 0.5;
                let inner_x = (half_w - radius).max(0.0);
                let inner_y = (half_h - radius).max(0.0);
                let qx = (cx.abs() - inner_x).max(0.0);
                let qy = (cy.abs() - inner_y).max(0.0);
                let dist = (qx * qx + qy * qy).sqrt() - radius;

                if dist > 0.75 {
                    slice[idx] = 0;
                    continue;
                }

                // Pill background (#0F172A, ~92% alpha) with subtle border (#334155)
                let edge_cov = (0.75 - dist).clamp(0.0, 1.0);
                let is_border = dist > -1.1;
                let (mut r, mut g, mut b, mut a) = if is_border {
                    (51.0_f32, 65.0_f32, 85.0_f32, 235.0 * edge_cov)
                } else {
                    (15.0_f32, 23.0_f32, 42.0_f32, 235.0 * edge_cov)
                };

                // Status dot
                let d_dot = ((fx - dot_cx).powi(2) + (fy - dot_cy).powi(2)).sqrt() - dot_r;
                if d_dot < 0.75 {
                    let dc = (0.75 - d_dot).clamp(0.0, 1.0);
                    r = r * (1.0 - dc) + (sr as f32) * dc;
                    g = g * (1.0 - dc) + (sg as f32) * dc;
                    b = b * (1.0 - dc) + (sb as f32) * dc;
                    a = a.max(255.0 * dc);
                }

                // Composite anti-aliased text
                let tpx = text_slice[idx];
                let tr = ((tpx >> 16) & 0xFF) as f32;
                let tg = ((tpx >> 8) & 0xFF) as f32;
                let tb = (tpx & 0xFF) as f32;
                let lum = tr.max(tg).max(tb);
                if lum > 0.0 {
                    let ta = (lum / 220.0).clamp(0.0, 1.0);
                    r = r * (1.0 - ta) + 248.0 * ta;
                    g = g * (1.0 - ta) + 250.0 * ta;
                    b = b * (1.0 - ta) + 252.0 * ta;
                    a = a.max(255.0 * ta);
                }

                let au = (a.round() as u32).min(255);
                let pr = ((r * a / 255.0).round() as u32).min(255);
                let pg = ((g * a / 255.0).round() as u32).min(255);
                let pb = ((b * a / 255.0).round() as u32).min(255);
                slice[idx] = (au << 24) | (pr << 16) | (pg << 8) | pb;
            }
        }

        commit_layered(self.taskbar_hwnd, hdc, w, h);
        SelectObject(text_hdc, old_font);
        DeleteObject(black_brush as _);
        DeleteObject(text_hbmp as _);
        DeleteDC(text_hdc);
        DeleteObject(hbmp as _);
        DeleteDC(hdc);
    }

    unsafe fn render_widget(&self, snap: &StarlinkSnapshot) {
        let w = 270i32;
        let h = 112i32;
        let (hdc, hbmp, bits) = create_dib(w, h);
        SetBkMode(hdc, TRANSPARENT as i32);

        // Dark card fill
        let bg_brush = CreateSolidBrush(0x00140B07); // BGR for #070B14
        let full = RECT {
            left: 0,
            top: 0,
            right: w,
            bottom: h,
        };
        FillRect(hdc, &full, bg_brush);
        DeleteObject(bg_brush as _);

        // Subtle border
        let border_brush = CreateSolidBrush(0x00554133);
        windows_sys::Win32::Graphics::Gdi::FrameRect(hdc, &full, border_brush);
        DeleteObject(border_brush as _);

        // Title + State
        let old_f = SelectObject(hdc, self.font_title as _);
        SetTextColor(hdc, 0x00F8BD38); // BGR sky blue
        let title_w = wide(&format!("STARLINK  •  {}", snap.state.label()));
        let mut rt = RECT {
            left: 12,
            top: 10,
            right: w - 12,
            bottom: 26,
        };
        DrawTextW(hdc, title_w.as_ptr(), -1, &mut rt, DT_LEFT | DT_SINGLELINE);

        // Metrics row
        SelectObject(hdc, self.font_bold as _);
        let (dl_v, dl_u) = format_speed(snap.downlink_bps);
        let (ul_v, ul_u) = format_speed(snap.uplink_bps);
        let ping = if snap.pop_ping_latency_ms > 0.0 {
            format!("{:.0} ms", snap.pop_ping_latency_ms)
        } else {
            "-- ms".to_string()
        };

        SetTextColor(hdc, 0x00F8BD38);
        let mut r1 = RECT {
            left: 12,
            top: 34,
            right: 102,
            bottom: 58,
        };
        DrawTextW(hdc, wide(&format!("↓ {} {}", dl_v, dl_u)).as_ptr(), -1, &mut r1, DT_LEFT | DT_SINGLELINE);

        SetTextColor(hdc, 0x00F755A8);
        let mut r2 = RECT {
            left: 104,
            top: 34,
            right: 194,
            bottom: 58,
        };
        DrawTextW(hdc, wide(&format!("↑ {} {}", ul_v, ul_u)).as_ptr(), -1, &mut r2, DT_LEFT | DT_SINGLELINE);

        SetTextColor(hdc, 0x0099D334);
        let mut r3 = RECT {
            left: 196,
            top: 34,
            right: w - 12,
            bottom: 58,
        };
        DrawTextW(hdc, wide(&ping).as_ptr(), -1, &mut r3, DT_RIGHT | DT_SINGLELINE);

        // Footer row (Power, Uptime, Obstruction)
        SelectObject(hdc, self.font_small as _);
        SetTextColor(hdc, 0x00B8A394);
        let footer = format!(
            "Power: {:.0}W   •   Up: {}   •   Obs: {:.2}%",
            snap.power_watts,
            format_uptime(snap.uptime_seconds),
            snap.fraction_obstructed * 100.0
        );
        let mut rf = RECT {
            left: 12,
            top: 78,
            right: w - 12,
            bottom: 98,
        };
        DrawTextW(hdc, wide(&footer).as_ptr(), -1, &mut rf, DT_LEFT | DT_SINGLELINE);

        // Set uniform premultiplied alpha = 235 across the card
        let px_count = (w * h) as usize;
        let slice = std::slice::from_raw_parts_mut(bits as *mut u32, px_count);
        let a: u32 = 235;
        for px in slice.iter_mut() {
            let r = ((*px >> 16) & 0xFF) * a / 255;
            let g = ((*px >> 8) & 0xFF) * a / 255;
            let b = (*px & 0xFF) * a / 255;
            *px = (a << 24) | (r << 16) | (g << 8) | b;
        }

        commit_layered(self.widget_hwnd, hdc, w, h);
        SelectObject(hdc, old_f);
        DeleteObject(hbmp as _);
        DeleteDC(hdc);
    }
}

impl Drop for NativeOverlays {
    fn drop(&mut self) {
        unsafe {
            DestroyWindow(self.taskbar_hwnd);
            DestroyWindow(self.widget_hwnd);
            DeleteObject(self.font_small as _);
            DeleteObject(self.font_tb as _);
            DeleteObject(self.font_bold as _);
            DeleteObject(self.font_title as _);
        }
    }
}

unsafe fn create_dib(w: i32, h: i32) -> (windows_sys::Win32::Graphics::Gdi::HDC, HBITMAP, *mut core::ffi::c_void) {
    let hdc = CreateCompatibleDC(null_mut());
    let bmi = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: w,
            biHeight: -h, // top-down
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB,
            biSizeImage: 0,
            biXPelsPerMeter: 0,
            biYPelsPerMeter: 0,
            biClrUsed: 0,
            biClrImportant: 0,
        },
        bmiColors: [std::mem::zeroed()],
    };
    let mut bits = null_mut();
    let hbmp = CreateDIBSection(hdc, &bmi, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
    SelectObject(hdc, hbmp as _);
    (hdc, hbmp, bits)
}

unsafe fn commit_layered(hwnd: HWND, hdc_src: windows_sys::Win32::Graphics::Gdi::HDC, w: i32, h: i32) {
    let pt_src = POINT { x: 0, y: 0 };
    let size = SIZE { cx: w, cy: h };
    let blend = BLENDFUNCTION {
        BlendOp: AC_SRC_OVER as u8,
        BlendFlags: 0,
        SourceConstantAlpha: 255,
        AlphaFormat: AC_SRC_ALPHA as u8,
    };
    UpdateLayeredWindow(
        hwnd,
        null_mut(),
        null(),
        &size,
        hdc_src,
        &pt_src,
        0 as COLORREF,
        &blend,
        ULW_ALPHA,
    );
}

unsafe fn is_fullscreen_app_active(own_tb_hwnd: HWND) -> bool {
    let fg = GetForegroundWindow();
    if fg.is_null() || fg == own_tb_hwnd || IsWindowVisible(fg) == 0 {
        return false;
    }
    let mut cls_buf = [0u16; 64];
    let len = GetClassNameW(fg, cls_buf.as_mut_ptr(), cls_buf.len() as i32);
    if len > 0 {
        let cls = String::from_utf16_lossy(&cls_buf[..len as usize]);
        if matches!(
            cls.as_str(),
            "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
        ) {
            return false;
        }
    }
    let mut wr = RECT {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
    };
    if GetWindowRect(fg, &mut wr) == 0 {
        return false;
    }
    let hmon = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
    if hmon.is_null() {
        return false;
    }
    let mut mi = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        rcMonitor: RECT {
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
        },
        rcWork: RECT {
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
        },
        dwFlags: 0,
    };
    if GetMonitorInfoW(hmon, &mut mi) == 0 {
        return false;
    }
    wr.left <= mi.rcMonitor.left
        && wr.top <= mi.rcMonitor.top
        && wr.right >= mi.rcMonitor.right
        && wr.bottom >= mi.rcMonitor.bottom
}

fn format_taskbar_pill_metric(id: TaskbarMetricId, snap: &StarlinkSnapshot) -> String {
    match id {
        TaskbarMetricId::Downlink => {
            let mbps = snap.downlink_bps / 1_000_000.0;
            if mbps >= 10.0 {
                format!("↓ {:.0}M", mbps)
            } else if mbps >= 1.0 {
                format!("↓ {:.1}M", mbps)
            } else {
                format!("↓ {:.0}K", snap.downlink_bps / 1000.0)
            }
        }
        TaskbarMetricId::Uplink => {
            let mbps = snap.uplink_bps / 1_000_000.0;
            if mbps >= 10.0 {
                format!("↑ {:.0}M", mbps)
            } else if mbps >= 1.0 {
                format!("↑ {:.1}M", mbps)
            } else {
                format!("↑ {:.0}K", snap.uplink_bps / 1000.0)
            }
        }
        TaskbarMetricId::Ping => {
            if snap.pop_ping_latency_ms > 0.0 {
                format!("{:.0}ms", snap.pop_ping_latency_ms)
            } else {
                "--ms".to_string()
            }
        }
        TaskbarMetricId::Power => {
            if snap.power_watts > 0.0 {
                format!("{:.0}W", snap.power_watts)
            } else {
                "--W".to_string()
            }
        }
        TaskbarMetricId::Uptime => format_uptime(snap.uptime_seconds)
            .split_whitespace()
            .take(2)
            .collect::<Vec<_>>()
            .join(""),
        TaskbarMetricId::Obstruction => format!("{:.1}%", snap.fraction_obstructed * 100.0),
    }
}

fn format_taskbar_metric(id: TaskbarMetricId, snap: &StarlinkSnapshot) -> (String, String) {
    match id {
        TaskbarMetricId::Downlink => {
            let (v, u) = format_speed(snap.downlink_bps);
            ("D:".to_string(), format!("{v} {u}"))
        }
        TaskbarMetricId::Uplink => {
            let (v, u) = format_speed(snap.uplink_bps);
            ("U:".to_string(), format!("{v} {u}"))
        }
        TaskbarMetricId::Ping => (
            "L:".to_string(),
            if snap.pop_ping_latency_ms > 0.0 {
                format!("{:.0} ms", snap.pop_ping_latency_ms)
            } else {
                "-- ms".to_string()
            },
        ),
        TaskbarMetricId::Power => (
            "P:".to_string(),
            if snap.power_watts > 0.0 {
                format!("{:.1} W", snap.power_watts)
            } else {
                "-- W".to_string()
            },
        ),
        TaskbarMetricId::Uptime => (
            "T:".to_string(),
            format_uptime(snap.uptime_seconds)
                .split_whitespace()
                .take(2)
                .collect::<Vec<_>>()
                .join(" "),
        ),
        TaskbarMetricId::Obstruction => (
            "O:".to_string(),
            format!("{:.2}%", snap.fraction_obstructed * 100.0),
        ),
    }
}

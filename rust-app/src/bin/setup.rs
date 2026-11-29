#![windows_subsystem = "windows"]

use std::ffi::OsStr;
use std::fs;
use std::os::windows::ffi::OsStrExt;
use std::path::PathBuf;
use std::process::Command;
use std::ptr::null_mut;
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyW, RegSetValueExW, HKEY_CURRENT_USER, REG_SZ,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    MessageBoxW, IDYES, MB_ICONERROR, MB_ICONINFORMATION, MB_YESNO,
};

const APP_EXE: &[u8] = include_bytes!("../../target/release/starlink-monitor.exe");
const APP_ICON: &[u8] = include_bytes!("../../assets/icon.ico");

fn wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

fn msg_box(title: &str, text: &str, flags: u32) -> i32 {
    unsafe { MessageBoxW(null_mut(), wide(text).as_ptr(), wide(title).as_ptr(), flags) }
}

fn reg_set_str(subkey: &str, name: &str, value: &str) {
    unsafe {
        let mut hkey = null_mut();
        if RegCreateKeyW(HKEY_CURRENT_USER, wide(subkey).as_ptr(), &mut hkey) == 0 {
            let vw = wide(value);
            RegSetValueExW(
                hkey,
                wide(name).as_ptr(),
                0,
                REG_SZ,
                vw.as_ptr() as *const u8,
                (vw.len() * 2) as u32,
            );
            RegCloseKey(hkey);
        }
    }
}

fn create_shortcut(lnk_path: &PathBuf, target_exe: &PathBuf, icon_path: &PathBuf) {
    let ps = format!(
        "$s=(New-Object -ComObject WScript.Shell).CreateShortcut('{}');$s.TargetPath='{}';$s.IconLocation='{}';$s.Save()",
        lnk_path.to_string_lossy().replace('\'', "''"),
        target_exe.to_string_lossy().replace('\'', "''"),
        icon_path.to_string_lossy().replace('\'', "''"),
    );
    let _ = Command::new("powershell")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps])
        .status();
}

fn main() {
    let local_app = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    let install_dir = local_app.join("Programs").join("StarlinkMonitor");
    if let Err(e) = fs::create_dir_all(&install_dir) {
        msg_box("Starlink Monitor Setup", &format!("Failed to create install folder: {e}"), MB_ICONERROR);
        return;
    }

    let exe_path = install_dir.join("starlink-monitor.exe");
    let icon_path = install_dir.join("icon.ico");

    if let Err(e) = fs::write(&exe_path, APP_EXE) {
        msg_box(
            "Starlink Monitor Setup",
            &format!("Failed to write starlink-monitor.exe (please close any running instance first): {e}"),
            MB_ICONERROR,
        );
        return;
    }
    let _ = fs::write(&icon_path, APP_ICON);

    if let Some(desktop) = dirs::desktop_dir() {
        create_shortcut(&desktop.join("Starlink Monitor.lnk"), &exe_path, &icon_path);
    }
    if let Some(roaming) = dirs::config_dir() {
        let sm = roaming
            .join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs");
        let _ = fs::create_dir_all(&sm);
        create_shortcut(&sm.join("Starlink Monitor.lnk"), &exe_path, &icon_path);
    }

    let uninst = format!(
        "powershell -NoProfile -WindowStyle Hidden -Command \"Stop-Process -Name starlink-monitor -Force -ErrorAction SilentlyContinue; Remove-Item -Recurse -Force '{}'; Remove-Item -Force '$env:USERPROFILE\\Desktop\\Starlink Monitor.lnk' -ErrorAction SilentlyContinue; Remove-Item -Force '$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs\\Starlink Monitor.lnk' -ErrorAction SilentlyContinue; Remove-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\StarlinkMonitor' -Name * -ErrorAction SilentlyContinue\"",
        install_dir.to_string_lossy().replace('\'', "''")
    );

    let key = "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\StarlinkMonitor";
    reg_set_str(key, "DisplayName", "Starlink Monitor");
    reg_set_str(key, "DisplayVersion", "1.0.0");
    reg_set_str(key, "Publisher", "Hasith");
    reg_set_str(key, "DisplayIcon", &icon_path.to_string_lossy());
    reg_set_str(key, "UninstallString", &uninst);

    let res = msg_box(
        "Starlink Monitor Setup",
        "Starlink Monitor 1.0.0 has been installed!\n\nLaunch Starlink Monitor now?",
        MB_YESNO | MB_ICONINFORMATION,
    );
    if res == IDYES {
        let _ = Command::new(&exe_path).spawn();
    }
}

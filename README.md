# Starlink Monitor

**Starlink Monitor** is an ultra-lightweight Windows 10 & Windows 11 desktop application for monitoring your Starlink dish and router in real time. Powered by a **Rust + Edge WebView2** core (~5.6 MB single `.exe`), it combines a full dark-space dashboard, a locked NetSpeedMonitor-style taskbar readout, a click-to-open quick popover, a gaming latency suite, and multi-provider speed testing.

![Starlink Monitor Overview](docs/screenshots/overview.png)

---

## Downloads

Grab the latest Windows build from [**GitHub Releases**](https://github.com/hasi98/Starlink_Monitor/releases/latest):
- **`Starlink-Monitor-Setup-1.0.0.exe`** — Windows installer (Desktop & Start Menu shortcuts + Uninstaller)
- **`Starlink-Monitor-Portable-1.0.0.exe`** — Standalone portable executable

---

## Features & Screenshots

### 1. Live Dish Telemetry & Overview
- **Direct Local gRPC (`192.168.100.1:9200`):** Reads dish state (`ONLINE`, `SEARCHING`, `BOOTING`, `OBSTRUCTED`, `STOWED`, `DISCONNECTED`), Download/Upload throughput, POP Ping, Packet Drop %, Power Draw (Watts), Today's Uptime %, and Obstruction %.
- **Human-Friendly Naming:** Translates internal SpaceX hardware codenames (e.g. `rev4_catapult_proto1` → *Starlink Standard (Gen 3)*) and outage causes into plain, readable labels.

---

### 2. Multi-Provider Speed Test + Bufferbloat Grade
- **4 Built-In Providers:** **Cloudflare** (`speed.cloudflare.com`), **M-Lab (Google)** (`ndt7` WebSocket), **Fast.com (Netflix)** (OpenConnect CDN Download, Upload & Latency), and **Starlink Router** (`192.168.1.1:9000` with live dish progress).
- **Bufferbloat & Loaded Ping:** Measures **Idle vs. Loaded Ping** and assigns a **Bufferbloat Grade (`A+` to `F`)**.
- **Scheduled Speed Tests & CSV Export:** Optional background speed tests every 6h / 12h / 24h (automatically skipped in Match Mode) and one-click CSV export.

![Internet Speed Test](docs/screenshots/speed-test.png)

---

### 3. Gaming & Latency Monitor
- **Live Gaming Grade & Jitter:** Real-time **Gaming Grade** (`Excellent` / `Good` / `Fair` / `Unstable`), **Jitter (ms)**, **P99 / Max Ping**, **Spikes (>100ms)**, **Packet Loss %**, and **Handoff & Drop Risk**.
- **Per-Game Regional Server Ping Tester:** Separate server lists for **Valorant**, **League of Legends**, **CS2**, **Dota 2**, **Fortnite**, **Apex Legends**, **Call of Duty**, **PUBG**, **Roblox**, **Minecraft**, and **DNS Baseline**, plus a **Custom `host:port`** input.
- **Sequential Scan & 10s Deep Stability Test:** Scans all regions one-by-one (3-probe average with `Queued` / `Pinging...` states), or click any region card for a **10-second continuous stability test** (Avg / Min / Max / Jitter / Loss %).
- **Match Mode:** Reduces background dish polling while you're in a match.

![Gaming & Latency Monitor](docs/screenshots/gaming.png)

---

### 4. Data Usage & Power Energy
- **Network-Wide Tracking:** Tracks **This Session**, **Today**, and **This Month** Download/Upload **GB**, **Today's Uptime %**, **Peak Speeds**, and **kWh** power consumption locally in `%APPDATA%\StarlinkMonitorRust\usage.json`.
- **Transparent Calculation Notice:** Clearly explains that Data (GB) integrates the dish's live WAN throughput (covering **all devices** on your Starlink network) and only records while **Starlink Monitor** is open or running in the system tray.
- **Estimators & Tools:** Monthly Data Cap progress bar, Electricity Cost estimator (currency + rate/kWh), UPS/Battery runtime estimator (Wh), 30-day daily history table, per-scope Reset buttons, and CSV Export.

![Data Usage & Power Energy](docs/screenshots/data-energy.png)

---

### 5. Network Statistics & Outage Log
- Live ring-buffer charts for **Downlink**, **Uplink**, **POP Ping Latency**, **Ping Drop Rate %**, and **Dish Power Consumption (Watts)**, plus an exportable **Outage Log**.

![Network Statistics](docs/screenshots/statistics.png)

---

### 6. Sky Obstruction Map & Alignment
- Live `123×123` radial SNR sky visibility dome showing clear sky, marginal signal, and obstructed zones, plus boresight vs. target azimuth/elevation alignment and GPS satellite lock status.

![Sky Obstruction Map](docs/screenshots/obstructions.png)

---

### 7. Network, Dish Controls & Connected Devices
- **Dish Controls:** Hardware self-test, Ethernet link speed, **Snow Melt Mode** (`Automatic` / `Pre-Heat` / `Off`), **Stow Dish**, and **Reboot Starlink** (with confirmation).
- **Starlink Router (`192.168.1.1:9000`):** Live list of connected Wi-Fi and Ethernet devices with interface and signal strength.

![Network & Dish Hardware](docs/screenshots/network-dish.png)

---

### 8. Windows 10/11 Taskbar Readout, Quick Popover, Tray & Notifications
- **Locked Taskbar Readout:** Transparent 2-line NetSpeedMonitor-style readout locked next to the system tray (`Shell_TrayWnd` / `TrayNotifyWnd`)—pick any **1 or 2** metrics in **Settings**.
- **Click-to-Open Quick Popover:** Click the taskbar readout for an instant dark-UI summary with expandable **Sky**, **Alignment**, **Recent Telemetry**, and **Dish** details.
- **System Tray, Widget & Notifications:** Color-coded tray icon, optional floating desktop widget, Windows toast alerts for disconnects/recovery and firmware updates, and **Launch at Windows Startup**.

---

## Tech Stack

- **Core & Backend:** Rust (`tokio`, `tonic`, `prost-reflect`, `reqwest`, `tokio-tungstenite`, `tao`, `wry`, `tray-icon`, `windows-sys`, `notify-rust`)
- **Frontend UI:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Protobuf Schema:** Embedded SpaceX `SpaceX.API.Device` descriptors (`rust-app/assets/starlink_fds.pb`)

---

## Building from Source

### Prerequisites
- **Node.js** 20+ and **npm**
- **Rust** (`cargo` + MSVC toolchain on Windows)

```bash
# 1. Build the React UI bundle
npm install
npm run build:renderer

# 2. Build the standalone Windows .exe & installer
cd rust-app
cargo build --release
cargo build --release --bin starlink-monitor-setup
```

---

## Dish Safety

- **Zero impact during monitoring:** Normal monitoring only sends lightweight, read-only local gRPC queries (`get_status`, `get_history`, `dish_get_obstruction_map`, `get_diagnostics`) over your LAN. It does not consume Starlink data or stress the dish.
- **Active actions only on demand:** Speed tests, game server pings, and dish controls (Stow, Reboot, Snow Melt, Reset Map) only run when you explicitly trigger them.

---

## License

MIT License — see [LICENSE](LICENSE) for details.

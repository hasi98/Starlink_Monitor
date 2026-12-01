# Starlink Monitor

**Starlink Monitor** is an ultra-lightweight Windows 10 & Windows 11 desktop application for monitoring your Starlink dish and router in real time. Powered by a **Rust + Edge WebView2** core (~6.8 MB single `.exe`), it combines the dark **Orbital Telemetry** dashboard, a WebGL 3D sky & satellite dome, dual dish alignment dials, a compact fullscreen-safe Windows taskbar readout, a floating desktop widget, a click-to-open quick popover, a gaming latency suite, and multi-provider speed testing.

![Starlink Monitor Overview](docs/screenshots/overview.jpg)

---

## Downloads

Grab the latest Windows build from [**GitHub Releases**](https://github.com/hasi98/Starlink_Monitor/releases/latest):
- **`Starlink-Monitor-Setup-1.2.0.exe`** — Full Windows Setup installer (custom install path, Desktop & Start Menu shortcuts, optional auto-startup, and Uninstaller)
- **`Starlink-Monitor-Portable-1.2.0.exe`** — Standalone portable executable

---

## What's New in v1.2.0

- **Orbital Telemetry UI Redesign:** Redesigned the entire app, quick popover, floating desktop widget, taskbar pill, and tray icon around the cohesive dark `#070B12` / `#0F1623` palette with `Inter` + `JetBrains Mono` typography and smooth spline waveforms.
- **Persistent Telemetry & Timestamps:** Speed test history (`speedtests.json`) and usage/energy history (`usage.json` atomic saves) persist reliably across PC restarts, with exact outage/handover timestamps decoded in Overview & Statistics.
- **Interactive 3D Sky & Alignment Preserved:** WebGL 3D `123×123` sky visibility dome + live orbital satellite propagation, plus live Rotation & Tilt alignment dials.
- **System Tray Double-Click & Fullscreen-Safe Taskbar Pill:** Double-click the tray icon to restore/open the dashboard anytime, and enjoy a compact single-row taskbar pill that stays out of the way of fullscreen apps.

---

## Features & Screenshots

### 1. Live Dish Telemetry & Overview
- **Direct Local gRPC (`192.168.100.1:9200`):** Reads dish state (`ONLINE`, `SEARCHING`, `BOOTING`, `OBSTRUCTED`, `STOWED`, `DISCONNECTED`), Download/Upload throughput, POP Ping, Packet Drop %, Power Draw (Watts), Today's Uptime %, and Obstruction %.
- **Live Timeline & Mini Sky Polar Radar:** Interactive throughput and POP ping charts, timestamped **Telemetry & Satellite Handover Events** timeline, and live azimuth/GPS sky orientation card.
- **Human-Friendly Naming:** Translates internal SpaceX hardware codenames (e.g. `rev4_catapult_proto1` → *Starlink Standard (Gen 3)*) and outage causes into plain, readable labels.

---

### 2. Multi-Provider Speed Test + Bufferbloat Grade
- **4 Built-In Providers:** **Cloudflare** (`speed.cloudflare.com`), **M-Lab (Google)** (`ndt7` WebSocket), **Fast.com (Netflix)** (OpenConnect CDN Download, Upload & Latency), and **Starlink Router** (`192.168.1.1:9000` with live dish progress).
- **Dual Gauge Views & Persistence:** Switch between **Auto**, **Ookla Gauge**, and **Starlink** views; results automatically save across restarts in `%APPDATA%\StarlinkMonitorRust\speedtests.json`.
- **Bufferbloat & Loaded Ping:** Measures **Idle vs. Loaded Ping**, assigns a **Bufferbloat Grade (`A+` to `F`)**, and supports scheduled tests every 6h / 12h / 24h (skipped in Match Mode) plus CSV export.

---

### 3. Gaming & Latency Monitor
- **Live Gaming Grade & Jitter:** Real-time **Gaming Grade** (`Excellent` / `Good` / `Fair` / `Unstable`), **Live Jitter (ms)**, **P99 / Max Ping**, **Spikes (>100ms)**, **Packet Loss %**, and **Handoff & Drop Risk**.
- **Per-Game Regional Server Ping Tester:** Separate server lists for **Valorant**, **League of Legends**, **CS2**, **Dota 2**, **Fortnite**, **Apex Legends**, **Call of Duty**, **PUBG**, **Roblox**, **Minecraft**, and **DNS Baseline**, plus a **Custom `host:port`** input.
- **Sequential Scan & 10s Deep Stability Test:** Scans all regions one-by-one (3-probe average with `Queued` / `Pinging...` states), or click any region card for a **10-second continuous stability test** (Avg / Min / Max / Jitter / Loss %).
- **Match Mode:** Reduces background dish polling while you're in a match.

![Gaming & Latency Monitor](docs/screenshots/gaming.png)

---

### 4. Data Usage & Power Energy
- **Network-Wide Tracking:** Tracks **This Session**, **Today**, and **This Month** Download/Upload **GB**, **Today's Uptime %**, **Peak Speeds**, and **kWh** power consumption locally with atomic saves in `%APPDATA%\StarlinkMonitorRust\usage.json`.
- **Transparent Calculation Notice:** Clearly explains that Data (GB) integrates the dish's live WAN throughput (covering **all devices** on your Starlink network) and only records while **Starlink Monitor** is open or running in the system tray.
- **Estimators & Tools:** Monthly Data Cap progress bar, Electricity Cost estimator (currency + rate/kWh), UPS/Battery runtime estimator (Wh), 30-day daily history table, per-scope Reset buttons, and CSV Export.

![Data Usage & Power Energy](docs/screenshots/data-energy.png)

---

### 5. Network Statistics & Outage Log
- Live ring-buffer charts for **Downlink**, **Uplink**, **POP Ping Latency**, **Ping Drop Rate %**, and **Dish Power Consumption (Watts)**, plus a timestamped, CSV-exportable **Outage Log**.

![Network Statistics](docs/screenshots/statistics.jpg)

---

### 6. Live 3D WebGL Sky Obstruction Map & Satellites
- **3D Obstruction Dome:** Interactive orbit/zoom WebGL `123×123` sky visibility dome rendered in real time with Clear View, Obstructed, Unmapped, and Serving Satellite & Beam visualization.
- **Live Starlink Satellite Propagation:** Set your observer latitude/longitude (or approximate from Dish / IP) to track active overhead Starlink trajectories and serving beam locks.

![Sky Obstruction Map & Satellites](docs/screenshots/obstructions.jpg)

---

### 7. Dish Alignment & GPS
- **Dual Alignment Dials:** Live Rotation compass and vertical Tilt arc comparing boresight azimuth/elevation against Starlink's target angles, paired with actuator state, attitude uncertainty, and GPS satellite lock telemetry.

![Dish Alignment & GPS](docs/screenshots/alignment.png)

---

### 8. Network, Dish Controls & Per-Device Inspector
- **Dish Controls:** Hardware self-test, Ethernet link speed, **Snow Melt Mode** (`Automatic` / `Pre-Heat` / `Off`), **Stow / Unstow Dish**, and **Reboot Starlink** (with confirmation).
- **Starlink Router & Client Inspector:** Connected Wi-Fi/Ethernet clients with signal dBm, band, OUI vendor lookup, Slow Wi-Fi badges, mesh node health, and click-to-inspect per-device live Rx/Tx graphs (`15M` / `1H` / `6H`).

![Network & Dish Hardware](docs/screenshots/network-dish.png)

---

### 9. Settings, Taskbar Pill, Quick Popover & Floating Widget
- **Dish & Router Configuration:** Configure software update hour & 3-day deferral, dish sleep schedule, Wi-Fi SSIDs, custom DNS, bypass mode, factory reset, and polling intervals.
- **Compact Taskbar Pill & Fullscreen Protection:** Single-row capsule (`● ↓ 124M · 34W`) locked cleanly next to your Windows system tray—automatically hidden over fullscreen apps and games. Click to toggle the **Quick Popover** or double-click the tray icon / taskbar pill to restore the dashboard.
- **Orbital Desktop Widget & Startup:** Draggable dark telemetry desktop widget, toast notifications, and **Launch at Windows Startup**.

![Settings](docs/screenshots/settings.png)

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

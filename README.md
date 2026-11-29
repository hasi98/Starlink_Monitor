# Starlink Monitor

**Starlink Monitor** is an ultra-lightweight Windows 10 & Windows 11 desktop application for monitoring your Starlink dish and router in real time. Powered by a **Rust + Edge WebView2** core (~5.5 MB single `.exe`), it combines a full dark-space dashboard, a locked NetSpeedMonitor-style taskbar readout, a click-to-open quick popover, a gaming latency suite, and multi-provider speed testing.

---

## Key Features

### Live Dish & Router Telemetry
- **Direct Local gRPC (`192.168.100.1:9200`):** Reads dish state (`ONLINE`, `SEARCHING`, `BOOTING`, `OBSTRUCTED`, `STOWED`, `DISCONNECTED`), Download/Upload throughput, POP Ping, Packet Drop %, Power Draw (Watts), Obstruction %, GPS satellites, and Hardware Self-Test.
- **Human-Friendly Naming:** Automatically translates internal SpaceX hardware codenames (e.g. `rev4_catapult_proto1` → *Starlink Standard (Gen 3)*) and outage causes into plain, readable labels.
- **Router & Connected Devices (`192.168.1.1:9000`):** Displays Public IPv4, WAN IPv4, router firmware, and connected Wi-Fi/Ethernet clients.
- **Demo Mode:** Automatic fallback (or manual toggle) so anyone can explore the app without a live dish.

### Locked Windows 10/11 Taskbar Readout & Quick Popover
- **Transparent 2-Line Taskbar Bar:** Locks directly next to the Windows system tray (`Shell_TrayWnd` / `TrayNotifyWnd`) with crisp DPI-scaled `Segoe UI` text.
- **Custom 2-Metric Picker:** Choose any **1 or 2** metrics in **Settings** (**Downlink**, **Uplink**, **Ping**, **Power Draw**, **Uptime**, **Obstruction %**).
- **Click-to-Open Quick Popover:** Click the taskbar readout to open a compact flyout with live speeds, Today's Uptime %, expandable **Sky**, **Alignment**, **Recent Telemetry** sparklines, and **Dish** details.

### Multi-Provider Speed Test + Bufferbloat Grade
- **4 Built-In Providers:**
  - **Cloudflare** (`speed.cloudflare.com` multi-stream HTTPS)
  - **M-Lab (Google)** (`locate.measurementlab.net` `ndt7` WebSocket)
  - **Fast.com (Netflix)** (OpenConnect CDN multi-stream Download, Upload & Latency)
  - **Starlink Router** (`192.168.1.1:9000` native router test with live dish progress)
- **Bufferbloat & Loaded Ping:** Measures **Idle vs. Loaded Ping** during tests and assigns a **Bufferbloat Grade (`A+` to `F`)**.
- **Scheduled Speed Tests:** Optional background speed test every 6h, 12h, or 24h (automatically skipped when **Match Mode** is enabled).
- **CSV Export:** Export recent speed test results directly to `Downloads`.

### Dedicated Gaming Section
- **Live Gaming Grade & Jitter:** Real-time **Gaming Grade** (`Excellent` / `Good` / `Fair` / `Unstable`), **Jitter (ms)**, **P99 / Max Ping**, **Spikes (>100ms)**, **Packet Loss %**, and **Handoff & Drop Risk**.
- **Per-Game Regional Server Ping Tester:** Separate server lists for **Valorant**, **League of Legends**, **CS2**, **Dota 2**, **Fortnite**, **Apex Legends**, **Call of Duty**, **PUBG**, **Roblox**, **Minecraft**, and **DNS Baseline**, plus a **Custom `host:port`** input.
- **One-by-One Sequential Scan & 10s Deep Stability Test:** Scans all regions for a game sequentially (3-probe average with live `Queued` / `Pinging...` states), or click any single region card for a **10-second continuous stability test** (Avg / Min / Max / Jitter / Loss %).
- **Match Mode:** Reduces background dish polling while you're in a match.

### Dedicated Data & Energy Section
- **Network-Wide Tracking:** Tracks **This Session**, **Today**, and **This Month** Download/Upload **GB**, **Today's Uptime %**, **Peak Speeds**, and **kWh** power consumption in `%APPDATA%\StarlinkMonitorRust\usage.json`.
- **Transparent Calculation Notice:** Clearly explains that Data (GB) integrates the dish's live WAN throughput (covering **all devices** on your Starlink network) and only records while **Starlink Monitor** is open or running in the system tray.
- **Estimators & Tools:** Monthly Data Cap progress bar, Electricity Cost estimator (custom currency + rate/kWh), UPS/Battery runtime estimator (Wh), 30-day daily history table, per-scope Reset buttons, and CSV Export.

### System Tray, Widget, Notifications & Startup
- **System Tray:** Color-coded status icon, live tooltip, quick toggles, and minimize-to-tray support.
- **Floating Desktop Widget:** Optional native Win32 translucent HUD.
- **Windows Notifications:** Optional toast alerts for disconnects (>10s), recovery, firmware updates ready (`install_pending`), and completed firmware updates.
- **Launch at Windows Startup:** Native `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` integration.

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

### 1. Build the React UI Bundle
```bash
npm install
npm run build:renderer
```

### 2. Build the Standalone Windows `.exe`
```bash
cd rust-app
cargo build --release
```

Output executable: `rust-app/target/release/starlink-monitor.exe`

---

## Dish Safety

- **Zero impact during monitoring:** Normal monitoring only sends lightweight, read-only local gRPC queries (`get_status`, `get_history`, `dish_get_obstruction_map`, `get_diagnostics`) over your LAN. It does not consume Starlink data or stress the dish.
- **Active actions only on demand:** Speed tests, game server pings, and dish controls (Stow, Reboot, Snow Melt, Reset Map) only run when you explicitly trigger them.

---

## License

MIT License — see [LICENSE](LICENSE) for details.

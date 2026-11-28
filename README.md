# Starlink Monitor

A modern desktop application for Windows to monitor your Starlink connection in real time—featuring live local gRPC telemetry, a transparent **NetSpeedMonitor-style taskbar readout**, a **floating desktop widget**, a **system tray icon**, and a built-in **internet speed test**.

---

## Features

- **Real-Time Dish Telemetry (`192.168.100.1:9200`)**
  - Connection state (`ONLINE`, `SEARCHING`, `BOOTING`, `OBSTRUCTED`, `STOWED`, `DISCONNECTED`)
  - Live Download & Upload throughput, POP Ping latency, and Packet Drop %
  - Dish Power Consumption (Watts) from the onboard `powerIn` ring buffer
  - Hardware & firmware versions, uptime, Ethernet link speed, GPS satellites, and hardware self-test status
- **Windows 10 / 11 Taskbar Live Monitor**
  - Transparent 2-line NetSpeedMonitor-style readout docked directly on the taskbar next to the system tray (drag to align; position saved)
  - Choose up to **2** metrics to display: **Downlink**, **Uplink**, **Ping**, **Power Draw**, **Uptime**, or **Obstruction %**
- **Floating Desktop Widget**
  - Translucent, always-on-top mini HUD with **Compact** and **Expanded** (live sparkline) modes
- **System Tray Integration**
  - Color-coded status ring icon with live speed/ping tooltip, quick toggles, and dish controls
- **Interactive Sky Obstruction Map & Alignment**
  - Radial `123×123` SNR sky dome visualization with clear, marginal, and obstructed zones
  - Boresight vs. target azimuth/elevation, tilt angle, attitude uncertainty, and EKF convergence
- **Built-In Internet Speed Test**
  - **Device (This PC):** Multi-stream HTTPS latency, download, and upload test via Cloudflare (`speed.cloudflare.com`)
  - **Starlink Router:** Triggers the router's native `speed_test` gRPC on `192.168.1.1:9000`
- **Router & Connected Devices (`192.168.1.1:9000`)**
  - Public IPv4, WAN IPv4, router firmware, and live list of connected Wi-Fi/Ethernet clients
- **Dish Controls**
  - Snow Melt Mode (`Automatic` / `Pre-Heat` / `Off`), **Stow / Unstow**, **Reboot** (with confirmation), and **Reset Obstruction Map**
- **Demo Simulation Mode**
  - Automatic fallback (or manual toggle) so you can explore the full UI even when not connected to a Starlink dish

---

## Tech Stack

- **Desktop Shell:** Electron 36 + `electron-builder` (NSIS installer & Portable `.exe`)
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Telemetry:** `@grpc/grpc-js` + `protobufjs` using SpaceX `SpaceX.API.Device.Device/Handle` descriptors (`electron/starlink/starlink_fds.pb`)

---

## Project Structure

```text
├── electron/
│   ├── main.ts                 # Electron main process, tray, widget & taskbar windows, IPC
│   ├── preload.ts              # ContextBridge API exposed to renderer
│   ├── trayIcon.ts             # Dynamic PNG tray icon generator
│   └── starlink/
│       ├── grpcClient.ts       # gRPC client for dish (9200) & router (9000)
│       ├── service.ts          # Polling coordinator & ring-buffer unwrapping
│       ├── speedtest.ts        # Device (HTTPS) & Router (gRPC) speed test runner
│       ├── demoProvider.ts     # Realistic simulated telemetry for Demo mode
│       └── starlink_fds.pb     # Protobuf FileDescriptorSet for SpaceX.API.Device
├── src/
│   ├── App.tsx                 # Main dashboard, widget (#widget), and taskbar (#taskbar) router
│   ├── types/starlink.ts       # Shared TypeScript interfaces
│   ├── utils/format.ts         # Formatting & state theme helpers
│   └── components/
│       ├── OverviewPage.tsx
│       ├── SpeedTestPage.tsx
│       ├── StatisticsPage.tsx
│       ├── ObstructionsPage.tsx
│       ├── AlignmentPage.tsx
│       ├── NetworkDishPage.tsx
│       ├── SettingsPage.tsx
│       ├── WidgetView.tsx
│       ├── TaskbarView.tsx
│       ├── LiveChart.tsx
│       ├── Sidebar.tsx
│       └── TitleBar.tsx
├── package.json
├── tsconfig.json
└── tsconfig.electron.json
```

---

## Getting Started

### Prerequisites

- **Node.js** 20+ and **npm**
- Windows 10 or Windows 11 (for Windows packaging; dev mode also runs on macOS/Linux)
- Connected to a Starlink network (optional — Demo mode activates automatically if no dish is reachable in `Auto` mode)

### Install & Run in Development

```bash
npm install
npm run dev
```

### Build & Run Production App

```bash
npm start
```

### Package Windows `.exe` (Installer + Portable)

```bash
npm run package
```

Built executables are output to `release/`:
- `Starlink Monitor <version>.exe` (Portable)
- `Starlink Monitor Setup <version>.exe` (NSIS Installer)

---

## How It Works & Dish Safety

- **Zero impact on your dish:** Normal monitoring only sends lightweight, read-only local gRPC queries (`getStatus`, `getHistory`, `dish_get_obstruction_map`, `get_diagnostics`) over your LAN (`192.168.100.1:9200`). It does not consume internet data, move hardware, or stress the dish.
- **Active actions only on demand:** Speed tests and dish commands (Stow, Reboot, Snow Melt, Reset Map) only run when you explicitly click them.

---

## License

MIT License — see [LICENSE](LICENSE) for details.

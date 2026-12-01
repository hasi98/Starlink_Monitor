export type ConnectionState =
  | 'ONLINE'
  | 'SEARCHING'
  | 'BOOTING'
  | 'STOWED'
  | 'OBSTRUCTED'
  | 'DISCONNECTED'
  | 'DEMO';

export type DataSourceMode = 'auto' | 'live' | 'demo';

export type SnowMeltMode = 'AUTO' | 'ALWAYS_ON' | 'ALWAYS_OFF';

export interface DishAlert {
  key: string;
  label: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface OutageEvent {
  cause: string;
  startTimestampNs: number;
  startTimeMs?: number;
  durationNs: number;
  didSwitch: boolean;
}

export interface HistorySeries {
  downlinkBps: number[];
  uplinkBps: number[];
  pingLatencyMs: number[];
  pingDropRate: number[];
  powerWatts: number[];
  outages: OutageEvent[];
}

export interface WifiClientInfo {
  name: string;
  macAddress: string;
  ipAddress?: string;
  iface: string;
  signalStrength?: number;
  clientId?: number | null;
  role?: string;
  connectedTo?: string;
  snr?: number | null;
  channelWidthMhz?: number | null;
  rxBytes?: number;
  txBytes?: number;
  rxBps?: number;
  txBps?: number;
  associatedTimeS?: number | null;
}

export interface MeshNodeInfo {
  deviceId: string;
  displayName: string;
  hardwareVersion: string;
  role: string;
  lastSeen: string;
}

export interface RouterInfo {
  reachable: boolean;
  hardwareVersion: string;
  softwareVersion: string;
  uptimeSeconds: number;
  publicIpv4: string;
  wanIpv4: string;
  dishPingMs: number;
  clients: WifiClientInfo[];
  meshNodes?: MeshNodeInfo[];
}

export interface ObstructionMapData {
  numRows: number;
  numCols: number;
  snr: number[];
  mapReferenceFrame: number;
}

export interface AlignmentInfo {
  hasActuators: boolean;
  tiltAngleDeg: number;
  boresightAzimuthDeg: number;
  boresightElevationDeg: number;
  desiredAzimuthDeg: number;
  desiredElevationDeg: number;
  attitudeUncertaintyDeg: number;
  attitudeEstimationState: string;
  actuatorState?: string;
  mobilityClass?: string;
}

export interface GpsInfo {
  valid: boolean;
  sats: number;
  convergenceState: string;
}

export interface ReadyStates {
  scp: boolean;
  l1l2: boolean;
  xphy: boolean;
  aap: boolean;
  rf: boolean;
}

export interface DailyUsageEntry {
  date: string;
  downBytes: number;
  upBytes: number;
  kwh: number;
}

export interface UsageStats {
  sessionDownBytes: number;
  sessionUpBytes: number;
  sessionKwh: number;
  todayDownBytes: number;
  todayUpBytes: number;
  todayKwh: number;
  monthDownBytes: number;
  monthUpBytes: number;
  monthKwh: number;
  peakDownBps: number;
  peakUpBps: number;
  todayUptimePct: number;
  dailyHistory: DailyUsageEntry[];
}

export interface StarlinkSnapshot {
  timestamp: number;
  mode: 'live' | 'demo';
  reachable: boolean;
  state: ConnectionState;
  errorMessage?: string;

  deviceInfo: {
    id: string;
    hardwareVersion: string;
    softwareVersion: string;
    countryCode: string;
    bootcount: number;
    buildId: string;
  };

  uptimeSeconds: number;
  downlinkBps: number;
  uplinkBps: number;
  popPingLatencyMs: number;
  popPingDropRate: number;
  powerWatts: number;
  hardwareSelfTest: string;
  signalQuality: number;
  isSnrAboveNoiseFloor: boolean;
  ethSpeedMbps: number;
  classOfService: string;
  disablementCode: string;
  softwareUpdateState: string;
  connectedRouters: string[];
  snowMeltMode: SnowMeltMode;
  secondsUntilSwupdateRebootPossible?: number | null;

  obstruction: {
    fractionObstructed: number;
    validSeconds: number;
    patchesValid: number;
    mapValid: boolean;
    avgProlongedIntervalS: number | null;
  };

  alignment: AlignmentInfo;
  gps: GpsInfo;
  readyStates: ReadyStates;
  alerts: DishAlert[];

  history: HistorySeries;
  obstructionMap: ObstructionMapData | null;
  router: RouterInfo | null;
  usage?: UsageStats;
}

export type TaskbarMetricId = 'downlink' | 'uplink' | 'ping' | 'power' | 'uptime' | 'obstruction';

export interface AppSettings {
  dishAddress: string;
  dataSource: DataSourceMode;
  pollIntervalMs: number;
  minimizeToTray: boolean;
  launchAtLogin: boolean;
  notificationsEnabled: boolean;
  widgetVisible: boolean;
  widgetAlwaysOnTop: boolean;
  widgetCompact: boolean;
  widgetPosition?: { x: number; y: number };
  taskbarEnabled: boolean;
  taskbarMetrics: TaskbarMetricId[];
  taskbarPosition?: { x: number; y: number };
  monthlyDataCapGb: number;
  electricityRate: number;
  currencySymbol: string;
  batteryCapacityWh: number;
  gamingMode: boolean;
  autoSpeedtestHours: number;
}

export type DishAction =
  | { type: 'stow'; stow: boolean }
  | { type: 'reboot' }
  | { type: 'rebootRouter' }
  | { type: 'factoryResetRouter' }
  | { type: 'setSnowMelt'; mode: SnowMeltMode }
  | { type: 'clearObstructionMap' }
  | { type: 'setDishUpdateConfig'; rebootHour?: number; deferUpdates?: boolean }
  | { type: 'setDishPowerSave'; enabled: boolean; startMinutes: number; durationMinutes: number }
  | { type: 'setRouterDns'; nameservers: string[] }
  | { type: 'setRouterWifi'; ssids: { key: string; ssid: string }[] }
  | { type: 'setRouterBypass'; enabled: boolean };

export interface DeviceConfigsResponse {
  dishConfig: {
    snowMeltMode?: string;
    swupdateRebootHour?: number;
    swupdateThreeDayDeferralEnabled?: boolean;
    levelDishMode?: string;
    powerSaveMode?: boolean;
    powerSaveStartMinutes?: number;
    powerSaveDurationMinutes?: number;
  } | null;
  wifiConfig: {
    countryCode?: string;
    nameservers?: string[];
    customDnsDisabled?: boolean;
    bypassMode?: boolean;
    networks?: {
      ipv4: string;
      domain: string;
      basicServiceSets: {
        bssid: string;
        ssid: string;
        band: string;
        ifaceName: string;
      }[];
    }[];
  } | null;
}

export interface SatelliteOrbitItem {
  name: string;
  noradId: number;
  inclinationDeg: number;
  raanDeg: number;
  argPerigeeDeg: number;
  meanAnomalyDeg: number;
  meanMotion: number;
  epoch: string;
}

export interface ApproxLocation {
  lat: number;
  lon: number;
  city?: string;
  country?: string;
  source: string;
}

export type SpeedTestTarget = 'cloudflare' | 'mlab' | 'fast' | 'router';

export type SpeedTestPhase = 'idle' | 'latency' | 'download' | 'upload' | 'complete' | 'error';

export interface SpeedTestProgress {
  running: boolean;
  target: SpeedTestTarget;
  phase: SpeedTestPhase;
  progressPct: number;
  currentMbps: number;
  latencyMs: number | null;
  loadedLatencyMs?: number | null;
  bufferbloatGrade?: string | null;
  downloadMbps: number | null;
  uploadMbps: number | null;
  error?: string;
}

export interface SpeedTestResult {
  id: string;
  timestamp: number;
  target: SpeedTestTarget;
  latencyMs: number;
  loadedLatencyMs?: number | null;
  bufferbloatGrade?: string | null;
  downloadMbps: number;
  uploadMbps: number;
  mode: 'live' | 'demo';
}

export interface StarlinkAPI {
  getSnapshot: () => Promise<StarlinkSnapshot>;
  onTelemetry: (cb: (snapshot: StarlinkSnapshot) => void) => () => void;
  sendDishAction: (action: DishAction) => Promise<{ ok: boolean; error?: string }>;
  runSpeedTest: (target: SpeedTestTarget) => Promise<SpeedTestResult>;
  cancelSpeedTest: () => Promise<void>;
  onSpeedTestProgress: (cb: (progress: SpeedTestProgress) => void) => () => void;
  getSettings: () => Promise<AppSettings>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  onSettingsUpdate: (cb: (settings: AppSettings) => void) => () => void;
  toggleWidget: (visible?: boolean) => Promise<boolean>;
  setWidgetCompact: (compact: boolean) => Promise<void>;
  openMainWindow: () => Promise<void>;
  minimizeWindow: () => Promise<void>;
  maximizeWindow: () => Promise<void>;
  closeWindow: () => Promise<void>;
  getAppVersion: () => Promise<string>;
  exportCsv?: (filename: string, content: string) => Promise<{ ok: boolean; path?: string; error?: string }>;
  resetUsage?: (scope: 'session' | 'today' | 'month') => Promise<void>;
  pingTargets?: (targets: { id: string; host: string; port: number }[]) => Promise<{ id: string; latencyMs: number | null; ok: boolean }[]>;
  getDeviceConfigs?: () => Promise<DeviceConfigsResponse>;
  getSatellites?: () => Promise<SatelliteOrbitItem[]>;
  getLocationApprox?: () => Promise<ApproxLocation>;
  getSpeedTestHistory?: () => Promise<SpeedTestResult[]>;
}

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
  role?: string;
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
}

export type TaskbarMetricId = 'downlink' | 'uplink' | 'ping' | 'power' | 'uptime' | 'obstruction';

export interface AppSettings {
  dishAddress: string;
  dataSource: DataSourceMode;
  pollIntervalMs: number;
  minimizeToTray: boolean;
  launchAtLogin: boolean;
  widgetVisible: boolean;
  widgetAlwaysOnTop: boolean;
  widgetCompact: boolean;
  widgetPosition?: { x: number; y: number };
  taskbarEnabled: boolean;
  taskbarMetrics: TaskbarMetricId[];
  taskbarPosition?: { x: number; y: number };
}

export type DishAction =
  | { type: 'stow'; stow: boolean }
  | { type: 'reboot' }
  | { type: 'setSnowMelt'; mode: SnowMeltMode }
  | { type: 'clearObstructionMap' };

export type SpeedTestTarget = 'device' | 'router';

export type SpeedTestPhase = 'idle' | 'latency' | 'download' | 'upload' | 'complete' | 'error';

export interface SpeedTestProgress {
  running: boolean;
  target: SpeedTestTarget;
  phase: SpeedTestPhase;
  progressPct: number;
  currentMbps: number;
  latencyMs: number | null;
  downloadMbps: number | null;
  uploadMbps: number | null;
  error?: string;
}

export interface SpeedTestResult {
  id: string;
  timestamp: number;
  target: SpeedTestTarget;
  latencyMs: number;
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
}

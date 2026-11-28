import { EventEmitter } from 'events';
import {
  ConnectionState,
  DataSourceMode,
  DishAction,
  DishAlert,
  HistorySeries,
  ObstructionMapData,
  OutageEvent,
  RouterInfo,
  SnowMeltMode,
  StarlinkSnapshot,
  WifiClientInfo,
} from '../../src/types/starlink';
import { StarlinkGrpcClient } from './grpcClient';
import { DemoTelemetryProvider } from './demoProvider';

const ALERT_LABELS: Record<string, { label: string; severity: 'info' | 'warning' | 'critical' }> = {
  motorsStuck: { label: 'Motors stuck', severity: 'critical' },
  thermalThrottle: { label: 'Thermal throttling', severity: 'warning' },
  thermalShutdown: { label: 'Thermal shutdown', severity: 'critical' },
  mastNotNearVertical: { label: 'Mast not vertical', severity: 'warning' },
  unexpectedLocation: { label: 'Unexpected location', severity: 'warning' },
  slowEthernetSpeeds: { label: 'Slow Ethernet link (<1 Gbps)', severity: 'warning' },
  slowEthernetSpeeds100: { label: 'Ethernet link limited to 100 Mbps', severity: 'warning' },
  roaming: { label: 'Roaming active', severity: 'info' },
  installPending: { label: 'Software update ready to install', severity: 'info' },
  isHeating: { label: 'Snow melt heating active', severity: 'info' },
  powerSupplyThermalThrottle: { label: 'Power supply thermal throttle', severity: 'warning' },
  isPowerSaveIdle: { label: 'Power save idle', severity: 'info' },
  movingWhileNotAllowed: { label: 'Moving while not allowed', severity: 'warning' },
  dbfTelemStale: { label: 'Telemetry stale', severity: 'warning' },
};

function unwrapRingBuffer(arr: number[] | undefined, current: number): number[] {
  if (!arr || arr.length === 0) return [];
  const len = arr.length;
  const idx = ((current % len) + len) % len;
  return [...arr.slice(idx), ...arr.slice(0, idx)];
}

export class StarlinkService extends EventEmitter {
  private grpcClient: StarlinkGrpcClient;
  private routerClient: StarlinkGrpcClient;
  private demo = new DemoTelemetryProvider();
  private mode: DataSourceMode = 'auto';
  private pollIntervalMs = 1000;
  private timer: NodeJS.Timeout | null = null;
  private polling = false;
  private tickCount = 0;

  private lastHistory: HistorySeries = {
    downlinkBps: [],
    uplinkBps: [],
    pingLatencyMs: [],
    pingDropRate: [],
    powerWatts: [],
    outages: [],
  };
  private lastObstructionMap: ObstructionMapData | null = null;
  private lastHardwareSelfTest = 'UNKNOWN';
  private lastRouterInfo: RouterInfo | null = null;
  private latestSnapshot: StarlinkSnapshot;

  constructor(address = '192.168.100.1:9200', mode: DataSourceMode = 'auto', pollIntervalMs = 1000) {
    super();
    this.grpcClient = new StarlinkGrpcClient(address);
    this.routerClient = new StarlinkGrpcClient('192.168.1.1:9000');
    this.mode = mode;
    this.pollIntervalMs = pollIntervalMs;
    this.latestSnapshot = this.demo.nextSnapshot();
  }

  public configure(address: string, mode: DataSourceMode, pollIntervalMs: number): void {
    this.grpcClient.setAddress(address);
    this.mode = mode;
    const intervalChanged = this.pollIntervalMs !== pollIntervalMs;
    this.pollIntervalMs = Math.max(500, pollIntervalMs);
    if (intervalChanged && this.timer) {
      this.stop();
      this.start();
    }
  }

  public getLatestSnapshot(): StarlinkSnapshot {
    return this.latestSnapshot;
  }

  public start(): void {
    if (this.timer) return;
    void this.pollOnce();
    this.timer = setInterval(() => {
      void this.pollOnce();
    }, this.pollIntervalMs);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async performAction(action: DishAction): Promise<{ ok: boolean; error?: string }> {
    try {
      if (this.latestSnapshot.mode === 'demo') {
        if (action.type === 'stow') this.demo.setStowed(action.stow);
        else if (action.type === 'setSnowMelt') this.demo.setSnowMeltMode(action.mode);
        else if (action.type === 'clearObstructionMap') this.demo.clearObstructionMap();
        await this.pollOnce();
        return { ok: true };
      }

      if (action.type === 'stow') {
        await this.grpcClient.dishStow(!action.stow);
      } else if (action.type === 'reboot') {
        await this.grpcClient.reboot();
      } else if (action.type === 'setSnowMelt') {
        await this.grpcClient.setSnowMeltMode(action.mode);
      } else if (action.type === 'clearObstructionMap') {
        await this.grpcClient.clearObstructionMap();
        this.lastObstructionMap = null;
      }
      await this.pollOnce();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  private async pollOnce(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    this.tickCount += 1;

    try {
      if (this.mode === 'demo') {
        this.latestSnapshot = this.demo.nextSnapshot();
        this.emit('update', this.latestSnapshot);
        return;
      }

      const status = await this.grpcClient.getStatus();

      // Refresh history every 3 polls (or on first live poll)
      if (this.tickCount % 3 === 1 || this.lastHistory.downlinkBps.length === 0) {
        try {
          const hist = await this.grpcClient.getHistory();
          const current = Number(hist.current ?? 0);
          const outages: OutageEvent[] = Array.isArray(hist.outages)
            ? hist.outages.map((o: Record<string, any>) => ({
                cause: String(o.cause ?? 'UNKNOWN'),
                startTimestampNs: Number(o.startTimestampNs ?? 0),
                durationNs: Number(o.durationNs ?? 0),
                didSwitch: Boolean(o.didSwitch),
              }))
            : [];

          this.lastHistory = {
            downlinkBps: unwrapRingBuffer(hist.downlinkThroughputBps, current).slice(-300),
            uplinkBps: unwrapRingBuffer(hist.uplinkThroughputBps, current).slice(-300),
            pingLatencyMs: unwrapRingBuffer(hist.popPingLatencyMs, current).slice(-300),
            pingDropRate: unwrapRingBuffer(hist.popPingDropRate, current).slice(-300),
            powerWatts: unwrapRingBuffer(hist.powerIn, current).slice(-300),
            outages: outages.slice(-25).reverse(),
          };
        } catch {
          // Non-fatal; keep previous history
        }
      }

      // Refresh obstruction map every 15 polls (or if missing)
      if (this.tickCount % 15 === 1 || !this.lastObstructionMap) {
        try {
          const map = await this.grpcClient.getObstructionMap();
          if (map && Array.isArray(map.snr) && map.snr.length > 0) {
            this.lastObstructionMap = {
              numRows: Number(map.numRows ?? 123),
              numCols: Number(map.numCols ?? 123),
              snr: map.snr as number[],
              mapReferenceFrame: Number(map.mapReferenceFrame ?? 1),
            };
          }
        } catch {
          // Non-fatal
        }
      }

      // Refresh diagnostics every 30 polls (or on first poll)
      if (this.tickCount % 30 === 1 || this.lastHardwareSelfTest === 'UNKNOWN') {
        try {
          const diag = await this.grpcClient.getDiagnostics();
          if (diag?.hardwareSelfTest) {
            this.lastHardwareSelfTest = String(diag.hardwareSelfTest);
          }
        } catch {
          // Non-fatal
        }
      }

      // Refresh router status every 5 polls (non-fatal if router is in bypass mode)
      if (this.tickCount % 5 === 1 || !this.lastRouterInfo) {
        try {
          const wifi = await this.routerClient.getWifiStatus();
          if (wifi && wifi.deviceInfo) {
            const clients: WifiClientInfo[] = Array.isArray(wifi.clients)
              ? wifi.clients.map((cl: Record<string, any>) => ({
                  name: String(cl.name || cl.givenName || cl.macAddress || 'Device'),
                  macAddress: String(cl.macAddress ?? ''),
                  ipAddress: cl.ipAddress ? String(cl.ipAddress) : undefined,
                  iface: String(cl.iface ?? 'WIFI'),
                  signalStrength:
                    typeof cl.signalStrength === 'number' ? cl.signalStrength : undefined,
                  role: cl.role ? String(cl.role) : undefined,
                }))
              : [];
            this.lastRouterInfo = {
              reachable: true,
              hardwareVersion: String(wifi.deviceInfo.hardwareVersion ?? 'Starlink Router'),
              softwareVersion: String(wifi.deviceInfo.softwareVersion ?? ''),
              uptimeSeconds: Number(wifi.deviceState?.uptimeS ?? 0),
              publicIpv4: String(wifi.publicIpv4 ?? ''),
              wanIpv4: String(wifi.ipv4WanAddress ?? ''),
              dishPingMs: Number(wifi.dishPingLatencyMs ?? 0),
              clients,
            };
          }
        } catch {
          // Non-fatal
        }
      }

      this.latestSnapshot = this.mapStatusToSnapshot(status);
      this.emit('update', this.latestSnapshot);
    } catch (err) {
      if (this.mode === 'auto') {
        this.latestSnapshot = {
          ...this.demo.nextSnapshot(),
          errorMessage: 'Dish unreachable at configured address — showing Demo mode',
        };
      } else {
        this.latestSnapshot = {
          ...this.latestSnapshot,
          timestamp: Date.now(),
          mode: 'live',
          reachable: false,
          state: 'DISCONNECTED',
          downlinkBps: 0,
          uplinkBps: 0,
          popPingLatencyMs: 0,
          errorMessage: err instanceof Error ? err.message : 'Unable to reach Starlink dish',
        };
      }
      this.emit('update', this.latestSnapshot);
    } finally {
      this.polling = false;
    }
  }

  private mapStatusToSnapshot(status: Record<string, any>): StarlinkSnapshot {
    const dev = status.deviceInfo ?? {};
    const devState = status.deviceState ?? {};
    const obs = status.obstructionStats ?? {};
    const align = status.alignmentStats ?? {};
    const gps = status.gpsStats ?? {};
    const ready = status.readyStates ?? {};
    const alertsObj = status.alerts ?? {};
    const config = status.config ?? {};

    const alerts: DishAlert[] = [];
    for (const [key, val] of Object.entries(alertsObj)) {
      if (val === true) {
        const meta = ALERT_LABELS[key] ?? { label: key, severity: 'info' as const };
        alerts.push({ key, label: meta.label, severity: meta.severity });
      }
    }

    const disablementCode = String(status.disablementCode ?? 'OKAY');
    const stowed = Boolean(status.stowRequested);
    const uptimeSeconds = Number(devState.uptimeS ?? 0);
    const pingDrop = Number(status.popPingDropRate ?? 0);
    const obsPct = Number(obs.fractionObstructed ?? 0);

    let state: ConnectionState = 'ONLINE';
    if (stowed) {
      state = 'STOWED';
    } else if (uptimeSeconds < 60 && !ready.rf) {
      state = 'BOOTING';
    } else if (pingDrop >= 0.9 || (!ready.scp && !ready.l1l2)) {
      state = 'SEARCHING';
    } else if (obs.currentlyObstructed || obsPct > 0.08) {
      state = 'OBSTRUCTED';
    }

    const rawSnow = String(config.snowMeltMode ?? 'AUTO');
    const snowMeltMode: SnowMeltMode =
      rawSnow === 'ALWAYS_ON' || rawSnow === 'ALWAYS_OFF' ? rawSnow : 'AUTO';

    const avgProlonged = Number(obs.avgProlongedObstructionIntervalS);

    return {
      timestamp: Date.now(),
      mode: 'live',
      reachable: true,
      state,
      deviceInfo: {
        id: String(dev.id ?? 'Unknown'),
        hardwareVersion: String(dev.hardwareVersion ?? 'Unknown'),
        softwareVersion: String(dev.softwareVersion ?? 'Unknown'),
        countryCode: String(dev.countryCode ?? '--'),
        bootcount: Number(dev.bootcount ?? 0),
        buildId: String(dev.buildId ?? ''),
      },
      uptimeSeconds,
      downlinkBps: Number(status.downlinkThroughputBps ?? 0),
      uplinkBps: Number(status.uplinkThroughputBps ?? 0),
      popPingLatencyMs: Number(status.popPingLatencyMs ?? 0),
      popPingDropRate: pingDrop,
      powerWatts:
        this.lastHistory.powerWatts.length > 0
          ? this.lastHistory.powerWatts[this.lastHistory.powerWatts.length - 1]
          : 0,
      hardwareSelfTest: this.lastHardwareSelfTest,
      signalQuality: Number(status.signalQuality ?? 1),
      isSnrAboveNoiseFloor: Boolean(status.isSnrAboveNoiseFloor ?? true),
      ethSpeedMbps: Number(status.ethSpeedMbps ?? 0),
      classOfService: String(status.classOfService ?? 'CONSUMER'),
      disablementCode,
      softwareUpdateState: String(status.softwareUpdateState ?? 'IDLE'),
      connectedRouters: Array.isArray(status.connectedRouters) ? status.connectedRouters : [],
      snowMeltMode,
      obstruction: {
        fractionObstructed: obsPct,
        validSeconds: Number(obs.validS ?? 0),
        patchesValid: Number(obs.patchesValid ?? 0),
        mapValid: Boolean(obs.mapValid),
        avgProlongedIntervalS: Number.isFinite(avgProlonged) ? avgProlonged : null,
      },
      alignment: {
        hasActuators: String(align.hasActuators ?? status.hasActuators ?? '') === 'HAS_ACTUATORS_YES',
        tiltAngleDeg: Number(align.tiltAngleDeg ?? 0),
        boresightAzimuthDeg: Number(align.boresightAzimuthDeg ?? status.boresightAzimuthDeg ?? 0),
        boresightElevationDeg: Number(align.boresightElevationDeg ?? status.boresightElevationDeg ?? 0),
        desiredAzimuthDeg: Number(align.desiredBoresightAzimuthDeg ?? 0),
        desiredElevationDeg: Number(align.desiredBoresightElevationDeg ?? 0),
        attitudeUncertaintyDeg: Number(align.attitudeUncertaintyDeg ?? 0),
        attitudeEstimationState: String(align.attitudeEstimationState ?? 'UNKNOWN'),
      },
      gps: {
        valid: Boolean(gps.gpsValid),
        sats: Number(gps.gpsSats ?? 0),
        convergenceState: String(gps.pntFilterConvergenceState ?? 'UNKNOWN'),
      },
      readyStates: {
        scp: Boolean(ready.scp),
        l1l2: Boolean(ready.l1l2),
        xphy: Boolean(ready.xphy),
        aap: Boolean(ready.aap),
        rf: Boolean(ready.rf),
      },
      alerts,
      history: this.lastHistory,
      obstructionMap: this.lastObstructionMap,
      router: this.lastRouterInfo,
    };
  }
}

import { SnowMeltMode, StarlinkSnapshot } from '../../src/types/starlink';

const GRID_SIZE = 123;

export class DemoTelemetryProvider {
  private tick = 0;
  private stowed = false;
  private snowMeltMode: SnowMeltMode = 'AUTO';
  private downlinkHistory: number[] = [];
  private uplinkHistory: number[] = [];
  private pingHistory: number[] = [];
  private dropHistory: number[] = [];
  private powerHistory: number[] = [];
  private snrGrid: number[] = [];

  constructor() {
    for (let i = 0; i < 300; i++) {
      this.downlinkHistory.push(115_000_000 + Math.sin(i * 0.08) * 35_000_000 + Math.random() * 18_000_000);
      this.uplinkHistory.push(16_000_000 + Math.cos(i * 0.1) * 4_500_000 + Math.random() * 3_000_000);
      this.pingHistory.push(31 + Math.sin(i * 0.15) * 6 + Math.random() * 5);
      this.dropHistory.push(i % 97 === 0 ? 0.02 : 0);
      this.powerHistory.push(32 + Math.sin(i * 0.12) * 5 + Math.random() * 4);
    }
    this.generateObstructionMap();
  }

  private generateObstructionMap(): void {
    const snr: number[] = [];
    const center = (GRID_SIZE - 1) / 2;
    const radius = center - 2;
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const dx = c - center;
        const dy = r - center;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > radius) {
          snr.push(-1);
        } else {
          // Small simulated tree obstruction on lower-right edge
          const angle = Math.atan2(dy, dx);
          const inTree = dist > radius * 0.72 && angle > 0.35 && angle < 1.05;
          snr.push(inTree ? 0.05 : 0.85 + Math.random() * 0.15);
        }
      }
    }
    this.snrGrid = snr;
  }

  public setStowed(stowed: boolean): void {
    this.stowed = stowed;
  }

  public setSnowMeltMode(mode: SnowMeltMode): void {
    this.snowMeltMode = mode;
  }

  public clearObstructionMap(): void {
    this.generateObstructionMap();
  }

  public nextSnapshot(): StarlinkSnapshot {
    this.tick += 1;
    const dl = this.stowed
      ? 0
      : Math.max(2_000_000, 128_000_000 + Math.sin(this.tick * 0.25) * 42_000_000 + (Math.random() - 0.5) * 24_000_000);
    const ul = this.stowed
      ? 0
      : Math.max(500_000, 18_500_000 + Math.cos(this.tick * 0.2) * 5_000_000 + (Math.random() - 0.5) * 3_500_000);
    const ping = this.stowed ? 0 : Math.max(22, 33 + Math.sin(this.tick * 0.3) * 7 + Math.random() * 6);
    const drop = this.stowed ? 1 : Math.random() < 0.015 ? 0.02 : 0;
    const power = this.stowed ? 11.5 : 31 + Math.sin(this.tick * 0.22) * 6 + Math.random() * 4;

    this.downlinkHistory = [...this.downlinkHistory.slice(1), dl];
    this.uplinkHistory = [...this.uplinkHistory.slice(1), ul];
    this.pingHistory = [...this.pingHistory.slice(1), ping];
    this.dropHistory = [...this.dropHistory.slice(1), drop];
    this.powerHistory = [...this.powerHistory.slice(1), power];

    const nowNs = Date.now() * 1_000_000;

    return {
      timestamp: Date.now(),
      mode: 'demo',
      reachable: true,
      state: this.stowed ? 'STOWED' : 'DEMO',
      deviceInfo: {
        id: 'ut01000000-00000000-0000demo',
        hardwareVersion: 'rev4_catapult_proto1 (Demo)',
        softwareVersion: '2026.11.16.cr91484-demo',
        countryCode: 'US',
        bootcount: 42,
        buildId: 'demo-simulator-v1',
      },
      uptimeSeconds: 186_420 + this.tick,
      downlinkBps: dl,
      uplinkBps: ul,
      popPingLatencyMs: ping,
      popPingDropRate: drop,
      powerWatts: power,
      hardwareSelfTest: 'PASSED',
      signalQuality: this.stowed ? 0 : 0.98,
      isSnrAboveNoiseFloor: !this.stowed,
      ethSpeedMbps: 1000,
      classOfService: 'CONSUMER',
      disablementCode: 'OKAY',
      softwareUpdateState: 'IDLE',
      connectedRouters: ['Router-DEMO-01'],
      snowMeltMode: this.snowMeltMode,
      obstruction: {
        fractionObstructed: 0.018,
        validSeconds: 86400 + this.tick,
        patchesValid: 4920,
        mapValid: true,
        avgProlongedIntervalS: null,
      },
      alignment: {
        hasActuators: false,
        tiltAngleDeg: 19.4,
        boresightAzimuthDeg: 1.2 + Math.sin(this.tick * 0.05) * 0.2,
        boresightElevationDeg: 70.6,
        desiredAzimuthDeg: 0.5,
        desiredElevationDeg: 72.0,
        attitudeUncertaintyDeg: 0.41,
        attitudeEstimationState: 'FILTER_CONVERGED',
      },
      gps: {
        valid: true,
        sats: 17,
        convergenceState: 'FILTER_CONVERGED',
      },
      readyStates: {
        scp: !this.stowed,
        l1l2: !this.stowed,
        xphy: !this.stowed,
        aap: !this.stowed,
        rf: !this.stowed,
      },
      alerts: this.stowed
        ? [{ key: 'stowed', label: 'Dish is stowed (Demo)', severity: 'warning' }]
        : [],
      history: {
        downlinkBps: this.downlinkHistory,
        uplinkBps: this.uplinkHistory,
        pingLatencyMs: this.pingHistory,
        pingDropRate: this.dropHistory,
        powerWatts: this.powerHistory,
        outages: [
          {
            cause: 'NO_SATS',
            startTimestampNs: nowNs - 3_600_000_000_000,
            durationNs: 2_100_000_000,
            didSwitch: true,
          },
          {
            cause: 'OBSTRUCTED',
            startTimestampNs: nowNs - 1_400_000_000_000,
            durationNs: 850_000_000,
            didSwitch: false,
          },
        ],
      },
      obstructionMap: {
        numRows: GRID_SIZE,
        numCols: GRID_SIZE,
        snr: this.snrGrid,
        mapReferenceFrame: 1,
      },
      router: {
        reachable: true,
        hardwareVersion: 'v3 (Demo)',
        softwareVersion: '2026.11.16.mr-demo',
        uptimeSeconds: 186_420 + this.tick,
        publicIpv4: '198.51.100.42',
        wanIpv4: '100.64.12.88',
        dishPingMs: 0.6,
        clients: [
          { name: 'Workstation-PC', macAddress: 'aa:bb:cc:11:22:33', ipAddress: '192.168.1.101', iface: 'ETH' },
          { name: 'Phone-5GHz', macAddress: 'aa:bb:cc:44:55:66', ipAddress: '192.168.1.108', iface: 'WL5', signalStrength: -54 },
        ],
      },
    };
  }
}

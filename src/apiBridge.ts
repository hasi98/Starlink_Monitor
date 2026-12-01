import {
  AppSettings,
  ApproxLocation,
  DeviceConfigsResponse,
  DishAction,
  SatelliteOrbitItem,
  SpeedTestProgress,
  SpeedTestResult,
  SpeedTestTarget,
  StarlinkAPI,
  StarlinkSnapshot,
} from './types/starlink';

type TelemetryCb = (s: StarlinkSnapshot) => void;
type ProgressCb = (p: SpeedTestProgress) => void;
type SettingsCb = (s: AppSettings) => void;

interface PendingCall {
  resolve: (v: any) => void;
  reject: (e: any) => void;
}

declare global {
  interface Window {
    ipc?: { postMessage: (msg: string) => void };
    __wryResolve?: (id: number, ok: boolean, payload: any) => void;
    __wryEmit?: (event: string, payload: any) => void;
  }
}

if (!window.starlinkAPI && window.ipc) {
  let nextId = 1;
  const pending = new Map<number, PendingCall>();
  const telemetryCbs = new Set<TelemetryCb>();
  const progressCbs = new Set<ProgressCb>();
  const settingsCbs = new Set<SettingsCb>();

  window.__wryResolve = (id: number, ok: boolean, payload: any) => {
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (ok) p.resolve(payload);
    else p.reject(new Error(typeof payload === 'string' ? payload : 'IPC error'));
  };

  window.__wryEmit = (event: string, payload: any) => {
    if (event === 'telemetry:update') {
      telemetryCbs.forEach((cb) => cb(payload));
    } else if (event === 'speedtest:progress') {
      progressCbs.forEach((cb) => cb(payload));
    } else if (event === 'settings:updated') {
      settingsCbs.forEach((cb) => cb(payload));
    }
  };

  const invoke = <T,>(cmd: string, args?: any): Promise<T> => {
    const id = nextId++;
    return new Promise<T>((resolve, reject) => {
      pending.set(id, { resolve, reject });
      window.ipc!.postMessage(JSON.stringify({ id, cmd, args: args ?? null }));
    });
  };

  const api: StarlinkAPI = {
    getSnapshot: () => invoke<StarlinkSnapshot>('getSnapshot'),
    onTelemetry: (cb) => {
      telemetryCbs.add(cb);
      return () => telemetryCbs.delete(cb);
    },
    sendDishAction: (action: DishAction) =>
      invoke<{ ok: boolean; error?: string }>('sendDishAction', action),
    runSpeedTest: (target: SpeedTestTarget) =>
      invoke<SpeedTestResult>('runSpeedTest', target),
    cancelSpeedTest: () => invoke<void>('cancelSpeedTest'),
    onSpeedTestProgress: (cb) => {
      progressCbs.add(cb);
      return () => progressCbs.delete(cb);
    },
    getSettings: () => invoke<AppSettings>('getSettings'),
    updateSettings: (partial: Partial<AppSettings>) =>
      invoke<AppSettings>('updateSettings', partial),
    onSettingsUpdate: (cb) => {
      settingsCbs.add(cb);
      return () => settingsCbs.delete(cb);
    },
    toggleWidget: (visible?: boolean) => invoke<boolean>('toggleWidget', visible),
    setWidgetCompact: (compact: boolean) => invoke<void>('setWidgetCompact', compact),
    openMainWindow: () => invoke<void>('openMainWindow'),
    minimizeWindow: () => invoke<void>('minimizeWindow'),
    maximizeWindow: () => invoke<void>('maximizeWindow'),
    closeWindow: () => invoke<void>('closeWindow'),
    getAppVersion: () => invoke<string>('getAppVersion'),
    exportCsv: (filename: string, content: string) =>
      invoke<{ ok: boolean; path?: string; error?: string }>('exportCsv', { filename, content }),
    resetUsage: (scope: 'session' | 'today' | 'month') => invoke<void>('resetUsage', scope),
    pingTargets: (targets: { id: string; host: string; port: number }[]) =>
      invoke<{ id: string; latencyMs: number | null; ok: boolean }[]>('pingTargets', targets),
    getDeviceConfigs: () => invoke<DeviceConfigsResponse>('getDeviceConfigs'),
    getSatellites: () => invoke<SatelliteOrbitItem[]>('getSatellites'),
    getLocationApprox: () => invoke<ApproxLocation>('getLocationApprox'),
    getSpeedTestHistory: () => invoke<SpeedTestResult[]>('getSpeedTestHistory'),
  };

  window.starlinkAPI = api;
}

import { contextBridge, ipcRenderer } from 'electron';
import {
  AppSettings,
  DishAction,
  SpeedTestProgress,
  SpeedTestTarget,
  StarlinkAPI,
  StarlinkSnapshot,
} from '../src/types/starlink';

const api: StarlinkAPI = {
  getSnapshot: () => ipcRenderer.invoke('telemetry:getSnapshot'),
  onTelemetry: (cb: (snapshot: StarlinkSnapshot) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, snapshot: StarlinkSnapshot) => cb(snapshot);
    ipcRenderer.on('telemetry:update', handler);
    return () => ipcRenderer.removeListener('telemetry:update', handler);
  },
  sendDishAction: (action: DishAction) => ipcRenderer.invoke('dish:action', action),
  runSpeedTest: (target: SpeedTestTarget) => ipcRenderer.invoke('speedtest:run', target),
  cancelSpeedTest: () => ipcRenderer.invoke('speedtest:cancel'),
  onSpeedTestProgress: (cb: (progress: SpeedTestProgress) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: SpeedTestProgress) => cb(progress);
    ipcRenderer.on('speedtest:progress', handler);
    return () => ipcRenderer.removeListener('speedtest:progress', handler);
  },
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (partial: Partial<AppSettings>) => ipcRenderer.invoke('settings:update', partial),
  onSettingsUpdate: (cb: (settings: AppSettings) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, next: AppSettings) => cb(next);
    ipcRenderer.on('settings:updated', handler);
    return () => ipcRenderer.removeListener('settings:updated', handler);
  },
  toggleWidget: (visible?: boolean) => ipcRenderer.invoke('widget:toggle', visible),
  setWidgetCompact: (compact: boolean) => ipcRenderer.invoke('widget:setCompact', compact),
  openMainWindow: () => ipcRenderer.invoke('window:openMain'),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  maximizeWindow: () => ipcRenderer.invoke('window:maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  getAppVersion: () => ipcRenderer.invoke('app:version'),
};

contextBridge.exposeInMainWorld('starlinkAPI', api);

import fs from 'fs';
import path from 'path';
import { app, BrowserWindow, dialog, ipcMain, Menu, screen, Tray } from 'electron';
import { AppSettings, DishAction, SpeedTestProgress, SpeedTestTarget, StarlinkSnapshot } from '../src/types/starlink';
import { StarlinkService } from './starlink/service';
import { SpeedTestRunner } from './starlink/speedtest';
import { getTrayIconForState } from './trayIcon';

const isDev = !app.isPackaged;
const DEV_URL = 'http://localhost:5173';

const DEFAULT_SETTINGS: AppSettings = {
  dishAddress: '192.168.100.1:9200',
  dataSource: 'auto',
  pollIntervalMs: 1000,
  minimizeToTray: true,
  launchAtLogin: false,
  widgetVisible: true,
  widgetAlwaysOnTop: true,
  widgetCompact: false,
  taskbarEnabled: true,
  taskbarMetrics: ['downlink', 'power'],
};

let mainWindow: BrowserWindow | null = null;
let widgetWindow: BrowserWindow | null = null;
let taskbarWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let settings: AppSettings = { ...DEFAULT_SETTINGS };
let service: StarlinkService;
const speedTestRunner = new SpeedTestRunner();

function getSettingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings(): AppSettings {
  try {
    const raw = fs.readFileSync(getSettingsPath(), 'utf-8');
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(next: AppSettings): void {
  settings = next;
  try {
    fs.mkdirSync(path.dirname(getSettingsPath()), { recursive: true });
    fs.writeFileSync(getSettingsPath(), JSON.stringify(next, null, 2), 'utf-8');
  } catch {
    // Ignore disk write issues
  }
}

function formatMbps(bps: number): string {
  const mbps = bps / 1_000_000;
  if (mbps >= 100) return `${mbps.toFixed(0)} Mbps`;
  if (mbps >= 10) return `${mbps.toFixed(1)} Mbps`;
  return `${mbps.toFixed(2)} Mbps`;
}

function getRendererUrl(hash = ''): string {
  if (isDev) return `${DEV_URL}${hash}`;
  return `file://${path.join(__dirname, '../../dist/index.html')}${hash}`;
}

function createMainWindow(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    return;
  }

  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 940,
    minHeight: 620,
    frame: false,
    backgroundColor: '#050811',
    show: false,
    icon: getTrayIconForState('ONLINE'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadURL(getRendererUrl());
  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting && settings.minimizeToTray) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createWidgetWindow(): void {
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.showInactive();
    return;
  }

  const primary = screen.getPrimaryDisplay().workArea;
  const width = settings.widgetCompact ? 268 : 308;
  const height = settings.widgetCompact ? 76 : 196;
  const defaultX = primary.x + primary.width - width - 24;
  const defaultY = primary.y + primary.height - height - 24;

  widgetWindow = new BrowserWindow({
    width,
    height,
    x: settings.widgetPosition?.x ?? defaultX,
    y: settings.widgetPosition?.y ?? defaultY,
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: settings.widgetAlwaysOnTop,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  widgetWindow.loadURL(getRendererUrl('#widget'));
  widgetWindow.once('ready-to-show', () => {
    if (settings.widgetVisible) {
      widgetWindow?.showInactive();
    }
  });

  let moveTimer: NodeJS.Timeout | null = null;
  widgetWindow.on('move', () => {
    if (moveTimer) clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      if (!widgetWindow || widgetWindow.isDestroyed()) return;
      const [x, y] = widgetWindow.getPosition();
      saveSettings({ ...settings, widgetPosition: { x, y } });
    }, 300);
  });

  widgetWindow.on('closed', () => {
    widgetWindow = null;
  });
}

function createTaskbarWindow(): void {
  if (taskbarWindow && !taskbarWindow.isDestroyed()) {
    taskbarWindow.showInactive();
    return;
  }

  const display = screen.getPrimaryDisplay();
  const metricCount = Math.max(1, Math.min(2, settings.taskbarMetrics.length));
  const width = 128;
  const height = metricCount === 1 ? 22 : 34;

  const taskbarHeight = Math.max(36, display.bounds.height - display.workArea.height);
  const defaultX = display.workArea.x + display.workArea.width - width - 220;
  const defaultY =
    display.bounds.height - display.workArea.height > 8
      ? display.workArea.y + display.workArea.height + Math.max(1, Math.floor((taskbarHeight - height) / 2))
      : display.bounds.height - height - 4;

  taskbarWindow = new BrowserWindow({
    width,
    height,
    x: settings.taskbarPosition?.x ?? defaultX,
    y: settings.taskbarPosition?.y ?? defaultY,
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    focusable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  taskbarWindow.setAlwaysOnTop(true, 'screen-saver');
  taskbarWindow.loadURL(getRendererUrl('#taskbar'));
  taskbarWindow.once('ready-to-show', () => {
    if (settings.taskbarEnabled) {
      taskbarWindow?.showInactive();
    }
  });

  let moveTimer: NodeJS.Timeout | null = null;
  taskbarWindow.on('move', () => {
    if (moveTimer) clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      if (!taskbarWindow || taskbarWindow.isDestroyed()) return;
      const [x, y] = taskbarWindow.getPosition();
      saveSettings({ ...settings, taskbarPosition: { x, y } });
    }, 300);
  });

  taskbarWindow.on('closed', () => {
    taskbarWindow = null;
  });
}

function updateTray(snapshot: StarlinkSnapshot): void {
  if (!tray) return;
  tray.setImage(getTrayIconForState(snapshot.state));
  const dl = formatMbps(snapshot.downlinkBps);
  const ul = formatMbps(snapshot.uplinkBps);
  const ping = snapshot.popPingLatencyMs > 0 ? `${Math.round(snapshot.popPingLatencyMs)} ms` : '-- ms';
  tray.setToolTip(`Starlink • ${snapshot.state}\n↓ ${dl}  ↑ ${ul}  • ${ping}`);
}

function buildTrayMenu(snapshot: StarlinkSnapshot): void {
  if (!tray) return;
  const isStowed = snapshot.state === 'STOWED';

  const menu = Menu.buildFromTemplate([
    {
      label: `Starlink Monitor (${snapshot.state})`,
      enabled: false,
    },
    { type: 'separator' },
    {
      label: 'Open Dashboard',
      click: () => createMainWindow(),
    },
    {
      label: settings.widgetVisible ? 'Hide Desktop Widget' : 'Show Desktop Widget',
      click: () => {
        void toggleWidget(!settings.widgetVisible);
      },
    },
    {
      label: settings.taskbarEnabled ? 'Hide Taskbar Monitor' : 'Show Taskbar Monitor',
      click: () => {
        applySettings({ taskbarEnabled: !settings.taskbarEnabled });
      },
    },
    { type: 'separator' },
    {
      label: 'Data Source',
      submenu: [
        {
          label: 'Auto (Live Dish + Demo Fallback)',
          type: 'radio',
          checked: settings.dataSource === 'auto',
          click: () => applySettings({ dataSource: 'auto' }),
        },
        {
          label: 'Live Dish Only',
          type: 'radio',
          checked: settings.dataSource === 'live',
          click: () => applySettings({ dataSource: 'live' }),
        },
        {
          label: 'Demo Simulation',
          type: 'radio',
          checked: settings.dataSource === 'demo',
          click: () => applySettings({ dataSource: 'demo' }),
        },
      ],
    },
    {
      label: 'Dish Actions',
      submenu: [
        {
          label: isStowed ? 'Unstow Dish' : 'Stow Dish',
          click: async () => {
            const res = await dialog.showMessageBox({
              type: 'question',
              buttons: ['Cancel', isStowed ? 'Unstow' : 'Stow'],
              defaultId: 1,
              title: isStowed ? 'Unstow Starlink Dish' : 'Stow Starlink Dish',
              message: isStowed
                ? 'Unstow your Starlink dish to resume normal operation?'
                : 'Stow your Starlink dish? This will interrupt your internet connection.',
            });
            if (res.response === 1) {
              await service.performAction({ type: 'stow', stow: !isStowed });
            }
          },
        },
        {
          label: 'Reboot Dish',
          click: async () => {
            const res = await dialog.showMessageBox({
              type: 'warning',
              buttons: ['Cancel', 'Reboot'],
              defaultId: 0,
              title: 'Reboot Starlink Dish',
              message: 'Rebooting the dish will temporarily disconnect Starlink for ~1-2 minutes.',
            });
            if (res.response === 1) {
              await service.performAction({ type: 'reboot' });
            }
          },
        },
      ],
    },
    { type: 'separator' },
    {
      label: 'Launch at Login',
      type: 'checkbox',
      checked: settings.launchAtLogin,
      click: (item) => {
        applySettings({ launchAtLogin: item.checked });
      },
    },
    { type: 'separator' },
    {
      label: 'Quit Starlink Monitor',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
}

function applySettings(partial: Partial<AppSettings>): AppSettings {
  const sanitizedPartial = { ...partial };
  if (sanitizedPartial.taskbarMetrics) {
    sanitizedPartial.taskbarMetrics = sanitizedPartial.taskbarMetrics.slice(0, 2);
  }
  const next = { ...settings, ...sanitizedPartial };
  saveSettings(next);

  service.configure(next.dishAddress, next.dataSource, next.pollIntervalMs);

  if (partial.launchAtLogin !== undefined && app.isPackaged) {
    app.setLoginItemSettings({ openAtLogin: next.launchAtLogin });
  }

  if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.setAlwaysOnTop(next.widgetAlwaysOnTop);
    if (partial.widgetVisible !== undefined) {
      if (next.widgetVisible) widgetWindow.showInactive();
      else widgetWindow.hide();
    }
  } else if (next.widgetVisible) {
    createWidgetWindow();
  }

  if (taskbarWindow && !taskbarWindow.isDestroyed()) {
    const metricCount = Math.max(1, Math.min(2, next.taskbarMetrics.length));
    taskbarWindow.setSize(128, metricCount === 1 ? 22 : 34, false);
    if (partial.taskbarEnabled !== undefined) {
      if (next.taskbarEnabled) taskbarWindow.showInactive();
      else taskbarWindow.hide();
    }
  } else if (next.taskbarEnabled) {
    createTaskbarWindow();
  }

  for (const win of [mainWindow, widgetWindow, taskbarWindow]) {
    if (win && !win.isDestroyed()) {
      win.webContents.send('settings:updated', next);
    }
  }

  buildTrayMenu(service.getLatestSnapshot());
  return next;
}

async function toggleWidget(visible?: boolean): Promise<boolean> {
  const nextVisible = visible ?? !settings.widgetVisible;
  applySettings({ widgetVisible: nextVisible });
  return nextVisible;
}

function setupIpc(): void {
  ipcMain.handle('telemetry:getSnapshot', () => service.getLatestSnapshot());
  ipcMain.handle('dish:action', (_e, action: DishAction) => service.performAction(action));
  ipcMain.handle('speedtest:run', (_e, target: SpeedTestTarget) =>
    speedTestRunner.run(target, service.getLatestSnapshot().mode)
  );
  ipcMain.handle('speedtest:cancel', () => speedTestRunner.cancel());
  ipcMain.handle('settings:get', () => settings);
  ipcMain.handle('settings:update', (_e, partial: Partial<AppSettings>) => applySettings(partial));
  ipcMain.handle('widget:toggle', (_e, visible?: boolean) => toggleWidget(visible));
  ipcMain.handle('widget:setCompact', (_e, compact: boolean) => {
    saveSettings({ ...settings, widgetCompact: compact });
    if (widgetWindow && !widgetWindow.isDestroyed()) {
      widgetWindow.setSize(compact ? 268 : 308, compact ? 76 : 196, true);
    }
  });
  ipcMain.handle('window:openMain', () => createMainWindow());
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.handle('window:close', () => mainWindow?.close());
  ipcMain.handle('app:version', () => app.getVersion());
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    createMainWindow();
  });

  app.whenReady().then(() => {
    settings = loadSettings();
    service = new StarlinkService(settings.dishAddress, settings.dataSource, settings.pollIntervalMs);

    setupIpc();

    speedTestRunner.on('progress', (progress: SpeedTestProgress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('speedtest:progress', progress);
      }
    });

    tray = new Tray(getTrayIconForState('ONLINE'));
    tray.on('double-click', () => createMainWindow());
    updateTray(service.getLatestSnapshot());
    buildTrayMenu(service.getLatestSnapshot());

    createMainWindow();
    if (settings.widgetVisible) {
      createWidgetWindow();
    }
    if (settings.taskbarEnabled) {
      createTaskbarWindow();
    }

    let lastMenuState = '';
    service.on('update', (snapshot: StarlinkSnapshot) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('telemetry:update', snapshot);
      }
      if (widgetWindow && !widgetWindow.isDestroyed()) {
        widgetWindow.webContents.send('telemetry:update', snapshot);
      }
      if (taskbarWindow && !taskbarWindow.isDestroyed()) {
        taskbarWindow.webContents.send('telemetry:update', snapshot);
      }
      updateTray(snapshot);
      if (snapshot.state !== lastMenuState) {
        lastMenuState = snapshot.state;
        buildTrayMenu(snapshot);
      }
    });

    service.start();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    service?.stop();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !settings.minimizeToTray) {
      app.quit();
    }
  });
}

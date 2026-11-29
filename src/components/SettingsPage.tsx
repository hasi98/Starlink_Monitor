import React, { useState } from 'react';
import { AppSettings, DataSourceMode, TaskbarMetricId } from '../types/starlink';

const TASKBAR_METRIC_OPTIONS: { id: TaskbarMetricId; label: string; sample: string }[] = [
  { id: 'downlink', label: 'Downlink Speed', sample: '↓ 124M' },
  { id: 'uplink', label: 'Uplink Speed', sample: '↑ 18.5M' },
  { id: 'ping', label: 'Ping Latency', sample: '42ms' },
  { id: 'power', label: 'Power Draw', sample: '34W' },
  { id: 'uptime', label: 'Dish Uptime', sample: '1d17h' },
  { id: 'obstruction', label: 'Obstruction %', sample: '0.0%' },
];

interface SettingsPageProps {
  settings: AppSettings;
  onUpdate: (partial: Partial<AppSettings>) => Promise<void>;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ settings, onUpdate }) => {
  const [address, setAddress] = useState(settings.dishAddress);
  const [saved, setSaved] = useState(false);

  const saveAddress = async () => {
    await onUpdate({ dishAddress: address.trim() || '192.168.100.1:9200' });
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-white">Application Settings</h1>
        <p className="text-sm text-slate-400">Configure dish endpoint, desktop widget, and system tray behavior</p>
      </div>

      <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-400">Starlink Dish gRPC Address</label>
          <div className="mt-1.5 flex gap-2">
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
              placeholder="192.168.100.1:9200"
            />
            <button
              onClick={() => void saveAddress()}
              className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
            >
              {saved ? 'Saved!' : 'Apply'}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-400">Data Source Mode</label>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {(['auto', 'live', 'demo'] as DataSourceMode[]).map((m) => (
              <button
                key={m}
                onClick={() => void onUpdate({ dataSource: m })}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold capitalize transition ${
                  settings.dataSource === m
                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                    : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                {m === 'auto' ? 'Auto (Live + Demo)' : m === 'live' ? 'Live Dish Only' : 'Demo Simulation'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-400">Telemetry Refresh Interval</label>
          <select
            value={settings.pollIntervalMs}
            onChange={(e) => void onUpdate({ pollIntervalMs: Number(e.target.value) })}
            className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
          >
            <option value={500}>500 ms (Ultra Fast)</option>
            <option value={1000}>1 second (Default)</option>
            <option value={2000}>2 seconds</option>
            <option value={5000}>5 seconds (Low Overhead)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-400">
            Scheduled Speed Test (Skipped in Match Mode)
          </label>
          <select
            value={settings.autoSpeedtestHours ?? 0}
            onChange={(e) => void onUpdate({ autoSpeedtestHours: Number(e.target.value) })}
            className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
          >
            <option value={0}>Off (Manual Only)</option>
            <option value={6}>Every 6 hours</option>
            <option value={12}>Every 12 hours</option>
            <option value={24}>Daily (Every 24 hours)</option>
          </select>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-4">
        <h2 className="text-sm font-semibold text-white">Desktop Widget & Tray</h2>

        {[
          {
            key: 'widgetVisible' as const,
            title: 'Show Floating Desktop Widget',
            desc: 'Display a compact always-accessible telemetry widget on your desktop',
          },
          {
            key: 'widgetAlwaysOnTop' as const,
            title: 'Keep Widget Always on Top',
            desc: 'Pin the floating widget above other application windows',
          },
          {
            key: 'notificationsEnabled' as const,
            title: 'Connection & Outage Notifications',
            desc: 'Show Windows notifications when Starlink goes offline (>10s) or recovers',
          },
          {
            key: 'minimizeToTray' as const,
            title: 'Minimize to System Tray on Close',
            desc: 'Keep monitoring in the background when closing the main window',
          },
          {
            key: 'launchAtLogin' as const,
            title: 'Launch at Windows Startup',
            desc: 'Automatically start Starlink Monitor when you sign in',
          },
        ].map((item) => (
          <label key={item.key} className="flex cursor-pointer items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-slate-200">{item.title}</div>
              <div className="text-xs text-slate-400">{item.desc}</div>
            </div>
            <input
              type="checkbox"
              checked={settings[item.key]}
              onChange={(e) => void onUpdate({ [item.key]: e.target.checked })}
              className="h-4 w-4 accent-sky-500"
            />
          </label>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">Taskbar Live Monitor</h2>
            <p className="text-xs text-slate-400">
              Show up to 2 live metrics directly on your Windows 10/11 taskbar (transparent 2-line readout, drag to align)
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.taskbarEnabled}
            onChange={(e) => void onUpdate({ taskbarEnabled: e.target.checked })}
            className="h-4 w-4 accent-sky-500"
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">Choose metrics to display</span>
            <span className="text-slate-400">{settings.taskbarMetrics.length} / 2 selected</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {TASKBAR_METRIC_OPTIONS.map((opt) => {
              const selected = settings.taskbarMetrics.includes(opt.id);
              const atLimit = !selected && settings.taskbarMetrics.length >= 2;
              return (
                <button
                  key={opt.id}
                  disabled={atLimit}
                  onClick={() => {
                    const next = selected
                      ? settings.taskbarMetrics.filter((m) => m !== opt.id)
                      : [...settings.taskbarMetrics, opt.id].slice(0, 2);
                    if (next.length > 0) {
                      void onUpdate({ taskbarMetrics: next });
                    }
                  }}
                  className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition ${
                    selected
                      ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                      : atLimit
                        ? 'cursor-not-allowed border-slate-800/60 bg-slate-900/40 text-slate-600'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span className="text-xs font-semibold">{opt.label}</span>
                  <span className="mt-0.5 font-mono text-[10px] opacity-75">{opt.sample}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

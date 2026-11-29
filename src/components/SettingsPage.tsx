import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Monitor,
  Power,
  RefreshCw,
  RotateCcw,
  Router,
  Satellite,
  Snowflake,
  Wifi,
} from 'lucide-react';
import {
  AppSettings,
  DeviceConfigsResponse,
  DishAction,
  SnowMeltMode,
  StarlinkSnapshot,
  TaskbarMetricId,
} from '../types/starlink';

const TASKBAR_METRIC_OPTIONS: { id: TaskbarMetricId; label: string; sample: string }[] = [
  { id: 'downlink', label: 'Downlink Speed', sample: '↓ 124M' },
  { id: 'uplink', label: 'Uplink Speed', sample: '↑ 18.5M' },
  { id: 'ping', label: 'Ping Latency', sample: '42ms' },
  { id: 'power', label: 'Power Draw', sample: '34W' },
  { id: 'uptime', label: 'Dish Uptime', sample: '1d17h' },
  { id: 'obstruction', label: 'Obstruction %', sample: '0.0%' },
];

type SettingsTab = 'dish' | 'router' | 'app';

interface SettingsPageProps {
  settings: AppSettings;
  snapshot: StarlinkSnapshot;
  onUpdate: (partial: Partial<AppSettings>) => Promise<void>;
  onAction: (action: DishAction) => Promise<{ ok: boolean; error?: string }>;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  snapshot,
  onUpdate,
  onAction,
}) => {
  const [tab, setTab] = useState<SettingsTab>('dish');
  const [address, setAddress] = useState(settings.dishAddress);
  const [savedAddr, setSavedAddr] = useState(false);

  const [configs, setConfigs] = useState<DeviceConfigsResponse | null>(null);
  const [loadingCfg, setLoadingCfg] = useState(false);

  // Dish update controls
  const [rebootHour, setRebootHour] = useState<number>(3);
  const [deferUpdates, setDeferUpdates] = useState<boolean>(false);

  // Dish sleep / power save controls
  const [sleepEnabled, setSleepEnabled] = useState<boolean>(false);
  const [sleepStartMin, setSleepStartMin] = useState<number>(1380); // 23:00
  const [sleepDurationMin, setSleepDurationMin] = useState<number>(360); // 6h

  // Router controls
  const [ssidEdits, setSsidEdits] = useState<Record<string, string>>({});
  const [dns1, setDns1] = useState('');
  const [dns2, setDns2] = useState('');
  const [bypassMode, setBypassMode] = useState(false);

  // Feedback & confirmations
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    'stow' | 'rebootDish' | 'rebootRouter' | 'factoryResetRouter' | 'bypass' | null
  >(null);
  const [resetText, setResetText] = useState('');

  const loadConfigs = async () => {
    if (!window.starlinkAPI?.getDeviceConfigs) return;
    setLoadingCfg(true);
    try {
      const res = await window.starlinkAPI.getDeviceConfigs();
      setConfigs(res);
      if (res.dishConfig) {
        if (typeof res.dishConfig.swupdateRebootHour === 'number') {
          setRebootHour(res.dishConfig.swupdateRebootHour);
        }
        if (typeof res.dishConfig.swupdateThreeDayDeferralEnabled === 'boolean') {
          setDeferUpdates(res.dishConfig.swupdateThreeDayDeferralEnabled);
        }
        if (typeof res.dishConfig.powerSaveMode === 'boolean') {
          setSleepEnabled(res.dishConfig.powerSaveMode);
        }
        if (typeof res.dishConfig.powerSaveStartMinutes === 'number' && res.dishConfig.powerSaveStartMinutes >= 0) {
          setSleepStartMin(res.dishConfig.powerSaveStartMinutes);
        }
        if (typeof res.dishConfig.powerSaveDurationMinutes === 'number' && res.dishConfig.powerSaveDurationMinutes > 0) {
          setSleepDurationMin(res.dishConfig.powerSaveDurationMinutes);
        }
      }
      if (res.wifiConfig) {
        const ns = res.wifiConfig.nameservers ?? [];
        setDns1(ns[0] ?? '');
        setDns2(ns[1] ?? '');
        setBypassMode(Boolean(res.wifiConfig.bypassMode));
        const map: Record<string, string> = {};
        for (const net of res.wifiConfig.networks ?? []) {
          for (const bss of net.basicServiceSets ?? []) {
            const key = bss.bssid || bss.band;
            if (key) map[key] = bss.ssid;
          }
        }
        setSsidEdits(map);
      }
    } catch {
      // Ignore transient errors
    } finally {
      setLoadingCfg(false);
    }
  };

  useEffect(() => {
    void loadConfigs();
  }, []);

  const runAction = async (action: DishAction, okMsg: string) => {
    setBusy(true);
    setFeedback(null);
    const res = await onAction(action);
    setBusy(false);
    setConfirmAction(null);
    setResetText('');
    if (res.ok) {
      setFeedback({ ok: true, msg: okMsg });
      void loadConfigs();
    } else {
      setFeedback({ ok: false, msg: res.error ?? 'Command failed' });
    }
  };

  const saveAddress = async () => {
    await onUpdate({ dishAddress: address.trim() || '192.168.100.1:9200' });
    setSavedAddr(true);
    setTimeout(() => setSavedAddr(false), 1800);
  };

  const toggleTaskbarMetric = (id: TaskbarMetricId) => {
    const current = settings.taskbarMetrics;
    if (current.includes(id)) {
      if (current.length <= 1) return;
      void onUpdate({ taskbarMetrics: current.filter((m) => m !== id) });
    } else {
      const next = current.length >= 2 ? [current[1], id] : [...current, id];
      void onUpdate({ taskbarMetrics: next });
    }
  };

  const isStowed = snapshot.state === 'STOWED';
  const pendingRebootSec = snapshot.secondsUntilSwupdateRebootPossible;

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Settings</h1>
          <p className="text-sm text-slate-400">
            Dish updates, router Wi-Fi & DNS, Windows taskbar, and app preferences
          </p>
        </div>
        <button
          onClick={() => void loadConfigs()}
          disabled={loadingCfg}
          className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingCfg ? 'animate-spin' : ''}`} />
          Refresh Config
        </button>
      </div>

      {/* Segmented Tabs */}
      <div className="inline-flex rounded-xl border border-slate-800 bg-[#0b1120] p-1">
        {(
          [
            { id: 'dish', label: 'Starlink Dish', Icon: Satellite },
            { id: 'router', label: 'Router & Wi-Fi', Icon: Router },
            { id: 'app', label: 'App & Taskbar', Icon: Monitor },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => {
              setTab(id);
              setFeedback(null);
              setConfirmAction(null);
            }}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              tab === id
                ? 'bg-sky-500/15 text-sky-300 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm ${
            feedback.ok
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* TAB 1: STARLINK DISH */}
      {tab === 'dish' && (
        <div className="space-y-4">
          {/* Software Updates */}
          <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-sky-400" />
                <div>
                  <h2 className="text-sm font-semibold text-white">Software Update Schedule</h2>
                  <p className="text-xs text-slate-400">
                    Choose preferred overnight reboot hour or defer pending updates for 3 days
                  </p>
                </div>
              </div>
              {typeof pendingRebootSec === 'number' && pendingRebootSec >= 0 && (
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                  Update reboot in {Math.ceil(pendingRebootSec / 60)}m
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-400">
                  Preferred Update Hour (Local Time)
                </label>
                <select
                  value={rebootHour}
                  onChange={(e) => setRebootHour(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-slate-200">Defer Updates (3 Days)</div>
                  <div className="text-[11px] text-slate-400">Postpone automatic firmware reboots</div>
                </div>
                <input
                  type="checkbox"
                  checked={deferUpdates}
                  onChange={(e) => setDeferUpdates(e.target.checked)}
                  className="h-4 w-4 accent-sky-500"
                />
              </label>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                Firmware: <span className="font-mono text-slate-300">{snapshot.deviceInfo.softwareVersion}</span>
              </span>
              <button
                disabled={busy}
                onClick={() =>
                  void runAction(
                    { type: 'setDishUpdateConfig', rebootHour, deferUpdates },
                    'Dish software update preferences applied.'
                  )
                }
                className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
              >
                Save Update Settings
              </button>
            </div>
          </div>

          {/* Sleep Schedule (Power Save Mode) */}
          <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-white">Dish Sleep Schedule (Power Save)</h2>
                <p className="text-xs text-slate-400">
                  Put the Starlink dish to sleep during a daily schedule to save power
                </p>
              </div>
              <input
                type="checkbox"
                checked={sleepEnabled}
                onChange={(e) => setSleepEnabled(e.target.checked)}
                className="h-4 w-4 accent-sky-500"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-400">Sleep Start Time (UTC)</label>
                <input
                  type="time"
                  value={`${String(Math.floor(sleepStartMin / 60) % 24).padStart(2, '0')}:${String(sleepStartMin % 60).padStart(2, '0')}`}
                  onChange={(e) => {
                    const [hh, mm] = e.target.value.split(':').map(Number);
                    if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
                      setSleepStartMin(hh * 60 + mm);
                    }
                  }}
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400">Sleep Duration</label>
                <select
                  value={sleepDurationMin}
                  onChange={(e) => setSleepDurationMin(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
                >
                  {[60, 120, 180, 240, 300, 360, 420, 480, 600, 720].map((m) => (
                    <option key={m} value={m}>
                      {m / 60} hour{m > 60 ? 's' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                disabled={busy}
                onClick={() =>
                  void runAction(
                    {
                      type: 'setDishPowerSave',
                      enabled: sleepEnabled,
                      startMinutes: sleepStartMin,
                      durationMinutes: sleepDurationMin,
                    },
                    'Dish sleep schedule updated.'
                  )
                }
                className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
              >
                Save Sleep Schedule
              </button>
            </div>
          </div>

          {/* Snow Melt & Dish Actions */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Snowflake className="h-4 w-4 text-sky-400" />
                <span>Snow Melt Mode</span>
              </div>
              <p className="mt-1 text-xs text-slate-400">Controls dish heater power draw</p>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {(['AUTO', 'ALWAYS_ON', 'ALWAYS_OFF'] as SnowMeltMode[]).map((mode) => (
                  <button
                    key={mode}
                    disabled={busy}
                    onClick={() =>
                      void runAction({ type: 'setSnowMelt', mode }, `Snow melt set to ${mode}`)
                    }
                    className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                      snapshot.snowMeltMode === mode
                        ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mode === 'AUTO' ? 'Auto' : mode === 'ALWAYS_ON' ? 'Pre-Heat' : 'Off'}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
              <h2 className="text-sm font-semibold text-white">Dish Maintenance</h2>
              <p className="mt-1 text-xs text-slate-400">Stow or reboot the Starlink dish</p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  disabled={busy}
                  onClick={() => setConfirmAction('stow')}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
                >
                  <Power className="h-3.5 w-3.5 text-sky-400" />
                  {isStowed ? 'Unstow Dish' : 'Stow Dish'}
                </button>
                <button
                  disabled={busy}
                  onClick={() => setConfirmAction('rebootDish')}
                  className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reboot Dish
                </button>
              </div>
            </div>
          </div>

          {(confirmAction === 'stow' || confirmAction === 'rebootDish') && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
              <p className="font-medium">
                {confirmAction === 'rebootDish'
                  ? 'Rebooting the dish will disconnect Starlink for 1–2 minutes. Continue?'
                  : isStowed
                    ? 'Unstow dish and resume satellite tracking?'
                    : 'Stowing dish will disconnect Starlink. Continue?'}
              </p>
              <div className="mt-2.5 flex gap-2">
                <button
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      confirmAction === 'rebootDish'
                        ? { type: 'reboot' }
                        : { type: 'stow', stow: !isStowed },
                      confirmAction === 'rebootDish' ? 'Dish reboot command sent.' : 'Dish stow command sent.'
                    )
                  }
                  className="rounded-lg bg-amber-500 px-3 py-1 font-semibold text-slate-950 hover:bg-amber-400"
                >
                  Confirm
                </button>
                <button
                  onClick={() => setConfirmAction(null)}
                  className="rounded-lg bg-slate-800 px-3 py-1 text-slate-300 hover:bg-slate-700"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Endpoint & Telemetry */}
          <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Dish Endpoint & Polling</h2>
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
                  {savedAddr ? 'Saved!' : 'Apply'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
          </div>
        </div>
      )}

      {/* TAB 2: ROUTER & WI-FI */}
      {tab === 'router' && (
        <div className="space-y-4">
          {/* Wi-Fi Networks */}
          <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wifi className="h-4 w-4 text-sky-400" />
                <div>
                  <h2 className="text-sm font-semibold text-white">Wi-Fi Networks</h2>
                  <p className="text-xs text-slate-400">
                    Manage 2.4 GHz & 5 GHz SSIDs (passwords remain encrypted on the router)
                  </p>
                </div>
              </div>
              {configs?.wifiConfig?.countryCode && (
                <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-mono text-slate-300">
                  Country: {configs.wifiConfig.countryCode}
                </span>
              )}
            </div>

            {configs?.wifiConfig?.networks && configs.wifiConfig.networks.length > 0 ? (
              <div className="space-y-3">
                {configs.wifiConfig.networks.flatMap((net) =>
                  net.basicServiceSets.map((bss) => {
                    const key = bss.bssid || bss.band;
                    return (
                      <div
                        key={key}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3"
                      >
                        <div className="flex-1 min-w-[200px]">
                          <div className="mb-1 flex items-center gap-2">
                            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                              {bss.band.replace('RF_', '').replace('GHZ', ' GHz')}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">{bss.ifaceName}</span>
                          </div>
                          <input
                            type="text"
                            value={ssidEdits[key] ?? bss.ssid}
                            onChange={(e) => setSsidEdits({ ...ssidEdits, [key]: e.target.value })}
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white outline-none focus:border-sky-500"
                          />
                        </div>
                        <button
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              {
                                type: 'setRouterWifi',
                                ssids: [{ key: bss.bssid || bss.band, ssid: ssidEdits[key] ?? bss.ssid }],
                              },
                              `Updated SSID for ${bss.band}`
                            )
                          }
                          className="rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
                        >
                          Save SSID
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                No Wi-Fi networks reported (router may be in Bypass Mode or unreachable).
              </p>
            )}
          </div>

          {/* Custom DNS */}
          <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-white">Custom DNS Nameservers</h2>
              <p className="text-xs text-slate-400">
                Leave empty to use Starlink&apos;s default DNS, or enter e.g. 1.1.1.1 &amp; 8.8.8.8
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={dns1}
                onChange={(e) => setDns1(e.target.value)}
                placeholder="Primary DNS (e.g. 1.1.1.1)"
                className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-sm text-white outline-none focus:border-sky-500"
              />
              <input
                type="text"
                value={dns2}
                onChange={(e) => setDns2(e.target.value)}
                placeholder="Secondary DNS (e.g. 8.8.8.8)"
                className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-sm text-white outline-none focus:border-sky-500"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                disabled={busy}
                onClick={() => {
                  setDns1('');
                  setDns2('');
                  void runAction({ type: 'setRouterDns', nameservers: [] }, 'Reset DNS to Starlink default.');
                }}
                className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700"
              >
                Use Default DNS
              </button>
              <button
                disabled={busy || Boolean(configs?.wifiConfig?.customDnsDisabled)}
                onClick={() =>
                  void runAction(
                    { type: 'setRouterDns', nameservers: [dns1, dns2].filter((x) => x.trim().length > 0) },
                    'Custom DNS applied to router.'
                  )
                }
                className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                Apply DNS
              </button>
            </div>
          </div>

          {/* Router Maintenance & Bypass */}
          <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-white">Router Maintenance</h2>
                <p className="text-xs text-slate-400">
                  Firmware: <span className="font-mono text-slate-300">{snapshot.router?.softwareVersion || '--'}</span>
                </p>
              </div>
              <button
                disabled={busy}
                onClick={() => setConfirmAction('bypass')}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  bypassMode
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                Bypass Mode: {bypassMode ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
              <div>
                <div className="text-xs font-semibold text-slate-200">Reboot Router</div>
                <div className="text-[11px] text-slate-400">Wi-Fi drops for 1–2 minutes; the dish stays online</div>
              </div>
              <button
                disabled={busy}
                onClick={() => setConfirmAction('rebootRouter')}
                className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                Reboot Router
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/25 bg-rose-500/5 p-3.5">
              <div>
                <div className="text-xs font-semibold text-rose-300">Factory Reset Router</div>
                <div className="text-[11px] text-slate-400">
                  Wipes Wi-Fi name, password, DNS, and bypass mode. Cannot be undone.
                </div>
              </div>
              <button
                disabled={busy}
                onClick={() => setConfirmAction('factoryResetRouter')}
                className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
              >
                Factory Reset
              </button>
            </div>

            {confirmAction === 'rebootRouter' && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                <p className="font-medium">Reboot the Starlink Wi-Fi router now?</p>
                <div className="mt-2 flex gap-2">
                  <button
                    disabled={busy}
                    onClick={() => void runAction({ type: 'rebootRouter' }, 'Router rebooting...')}
                    className="rounded-lg bg-amber-500 px-3 py-1 font-semibold text-slate-950"
                  >
                    Confirm Reboot
                  </button>
                  <button
                    onClick={() => setConfirmAction(null)}
                    className="rounded-lg bg-slate-800 px-3 py-1 text-slate-300"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {confirmAction === 'bypass' && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                <p className="font-medium">
                  {bypassMode
                    ? 'Disable Bypass Mode? (Note: if already in bypass mode, a factory reset is normally required to re-enable Wi-Fi.)'
                    : 'Enable Bypass Mode? This disables the Starlink router Wi-Fi and requires a third-party router (or factory reset to undo).'}
                </p>
                <div className="mt-2 flex gap-2">
                  <button
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        { type: 'setRouterBypass', enabled: !bypassMode },
                        `Bypass mode ${!bypassMode ? 'enabled' : 'disabled'}.`
                      )
                    }
                    className="rounded-lg bg-amber-500 px-3 py-1 font-semibold text-slate-950"
                  >
                    Confirm
                  </button>
                  <button
                    onClick={() => setConfirmAction(null)}
                    className="rounded-lg bg-slate-800 px-3 py-1 text-slate-300"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {confirmAction === 'factoryResetRouter' && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200 space-y-2.5">
                <p className="font-semibold">
                  Type RESET to permanently wipe the router back to factory defaults:
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={resetText}
                    onChange={(e) => setResetText(e.target.value)}
                    placeholder="Type RESET"
                    className="rounded-lg border border-rose-500/40 bg-slate-950 px-3 py-1.5 font-mono text-xs text-white outline-none"
                  />
                  <button
                    disabled={busy || resetText.trim().toUpperCase() !== 'RESET'}
                    onClick={() =>
                      void runAction({ type: 'factoryResetRouter' }, 'Router factory reset triggered.')
                    }
                    className="rounded-lg bg-rose-500 px-3 py-1.5 font-semibold text-white disabled:opacity-40"
                  >
                    Wipe Router
                  </button>
                  <button
                    onClick={() => {
                      setConfirmAction(null);
                      setResetText('');
                    }}
                    className="rounded-lg bg-slate-800 px-3 py-1.5 text-slate-300"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: APP & TASKBAR */}
      {tab === 'app' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Desktop Widget, Alerts & Startup</h2>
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
                  Show up to 2 live metrics on your Windows 10/11 taskbar (click to open Quick Popover)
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
                  const active = settings.taskbarMetrics.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleTaskbarMetric(opt.id)}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                        active
                          ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                          : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      <span className="font-medium">{opt.label}</span>
                      <span className="font-mono text-[10px] opacity-80">{opt.sample}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-400">
              Preview:{' '}
              <span className="ml-1 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-[11px] text-slate-100">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                {settings.taskbarMetrics
                  .map((id) => TASKBAR_METRIC_OPTIONS.find((o) => o.id === id)?.sample ?? id)
                  .join(' · ')}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

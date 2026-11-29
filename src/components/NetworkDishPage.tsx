import React, { useState } from 'react';
import { CheckCircle2, Power, RotateCcw, Snowflake, XCircle } from 'lucide-react';
import { DishAction, SnowMeltMode, StarlinkSnapshot } from '../types/starlink';
import { formatHardwareName } from '../utils/format';

interface NetworkDishPageProps {
  snapshot: StarlinkSnapshot;
  onAction: (action: DishAction) => Promise<{ ok: boolean; error?: string }>;
}

export const NetworkDishPage: React.FC<NetworkDishPageProps> = ({ snapshot, onAction }) => {
  const [busy, setBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'stow' | 'reboot' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isStowed = snapshot.state === 'STOWED';

  const runAction = async (action: DishAction) => {
    setBusy(true);
    setFeedback(null);
    const res = await onAction(action);
    setBusy(false);
    setConfirmAction(null);
    if (!res.ok) setFeedback(res.error ?? 'Action failed');
  };

  const readyItems = [
    { key: 'scp', label: 'Dish Control', ok: snapshot.readyStates.scp },
    { key: 'l1l2', label: 'Satellite Link', ok: snapshot.readyStates.l1l2 },
    { key: 'xphy', label: 'Ethernet Connection', ok: snapshot.readyStates.xphy },
    { key: 'aap', label: 'Network Routing', ok: snapshot.readyStates.aap },
    { key: 'rf', label: 'Antenna Array', ok: snapshot.readyStates.rf },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-white">Network & Dish Hardware</h1>
        <p className="text-sm text-slate-400">Device diagnostics, snow melt heating, and dish controls</p>
      </div>

      {feedback && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-3 text-sm">
          <h2 className="text-sm font-semibold text-white">Device Identity</h2>
          <div className="flex justify-between">
            <span className="text-slate-400">Dish ID</span>
            <span className="font-mono text-xs text-slate-200">{snapshot.deviceInfo.id}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Dish Model</span>
            <span className="text-slate-200">{formatHardwareName(snapshot.deviceInfo.hardwareVersion)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Software Version</span>
            <span className="font-mono text-slate-200">{snapshot.deviceInfo.softwareVersion}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Boot Count</span>
            <span className="font-mono text-slate-200">{snapshot.deviceInfo.bootcount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Ethernet Link</span>
            <span className="font-mono text-emerald-300">{snapshot.ethSpeedMbps} Mbps</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Power Consumption</span>
            <span className="font-mono text-amber-300">
              {snapshot.powerWatts > 0 ? `${snapshot.powerWatts.toFixed(1)} W` : '-- W'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Hardware Self-Test</span>
            <span
              className={`font-mono ${
                snapshot.hardwareSelfTest === 'PASSED' ? 'text-emerald-300' : 'text-slate-300'
              }`}
            >
              {snapshot.hardwareSelfTest}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Class of Service</span>
            <span className="font-mono text-slate-200">{snapshot.classOfService}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Connected Routers</span>
            <span className="font-mono text-xs text-slate-200">
              {snapshot.connectedRouters.length > 0 ? snapshot.connectedRouters.join(', ') : 'None'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
          <h2 className="mb-3 text-sm font-semibold text-white">Subsystem Readiness</h2>
          <div className="space-y-2.5">
            {readyItems.map((item) => (
              <div key={item.key} className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 text-sm">
                <span className="text-slate-300">{item.label}</span>
                {item.ok ? (
                  <span className="flex items-center gap-1 text-xs font-medium text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" /> Ready
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-xs font-medium text-rose-400">
                    <XCircle className="h-4 w-4" /> Not Ready
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Snow Melt & Dish Controls */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Snowflake className="h-4 w-4 text-sky-400" />
            <span>Snow Melt Mode</span>
          </div>
          <p className="mt-1 text-xs text-slate-400">Controls dish heater power consumption</p>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {(['AUTO', 'ALWAYS_ON', 'ALWAYS_OFF'] as SnowMeltMode[]).map((mode) => (
              <button
                key={mode}
                disabled={busy}
                onClick={() => void runAction({ type: 'setSnowMelt', mode })}
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                  snapshot.snowMeltMode === mode
                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode === 'AUTO' ? 'Automatic' : mode === 'ALWAYS_ON' ? 'Pre-Heat' : 'Off'}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
          <h2 className="text-sm font-semibold text-white">Dish Actions</h2>
          <p className="mt-1 text-xs text-slate-400">Remote power and stow controls</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              disabled={busy}
              onClick={() => setConfirmAction('stow')}
              className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
            >
              <Power className="h-4 w-4 text-sky-400" />
              {isStowed ? 'Unstow Dish' : 'Stow Dish'}
            </button>

            <button
              disabled={busy}
              onClick={() => setConfirmAction('reboot')}
              className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
            >
              <RotateCcw className="h-4 w-4" />
              Reboot Starlink
            </button>
          </div>

          {confirmAction && (
            <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              <p className="font-medium">
                {confirmAction === 'reboot'
                  ? 'Rebooting will disconnect Starlink for 1–2 minutes. Continue?'
                  : isStowed
                    ? 'Unstow dish and resume connection?'
                    : 'Stowing dish will disconnect Starlink. Continue?'}
              </p>
              <div className="mt-2.5 flex gap-2">
                <button
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      confirmAction === 'reboot' ? { type: 'reboot' } : { type: 'stow', stow: !isStowed }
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
        </div>
      </div>

      {/* Router & Connected Devices */}
      {snapshot.router && (
        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">Starlink Router & Connected Devices</h2>
              <p className="text-xs text-slate-400">
                {snapshot.router.hardwareVersion} • {snapshot.router.softwareVersion}
              </p>
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              {snapshot.router.publicIpv4 && (
                <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-slate-300">
                  Public IP: {snapshot.router.publicIpv4}
                </span>
              )}
              {snapshot.router.wanIpv4 && (
                <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-slate-300">
                  WAN IP: {snapshot.router.wanIpv4}
                </span>
              )}
            </div>
          </div>

          {snapshot.router.clients.length === 0 ? (
            <p className="text-sm text-slate-400">No connected clients reported.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="pb-2 font-medium">Device</th>
                    <th className="pb-2 font-medium">Interface</th>
                    <th className="pb-2 font-medium">MAC Address</th>
                    <th className="pb-2 font-medium">Signal / IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {snapshot.router.clients.map((cl, idx) => (
                    <tr key={`${cl.macAddress}-${idx}`} className="text-slate-300">
                      <td className="py-2 font-medium text-slate-100">{cl.name}</td>
                      <td className="py-2 font-mono text-sky-300">{cl.iface}</td>
                      <td className="py-2 font-mono text-slate-400">{cl.macAddress}</td>
                      <td className="py-2 font-mono text-slate-300">
                        {cl.signalStrength !== undefined
                          ? `${cl.signalStrength} dBm`
                          : cl.ipAddress ?? '--'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

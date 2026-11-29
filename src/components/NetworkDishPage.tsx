import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Laptop,
  Power,
  RotateCcw,
  Router as RouterIcon,
  Snowflake,
  Wifi,
  XCircle,
} from 'lucide-react';
import { DishAction, SnowMeltMode, StarlinkSnapshot, WifiClientInfo } from '../types/starlink';
import { formatBytes, formatHardwareName, formatSpeed, formatUptime } from '../utils/format';
import { lookupMacVendor } from '../utils/oui';
import { LiveChart } from './LiveChart';

interface NetworkDishPageProps {
  snapshot: StarlinkSnapshot;
  onAction: (action: DishAction) => Promise<{ ok: boolean; error?: string }>;
}

interface ClientSample {
  ts: number;
  rxBps: number;
  txBps: number;
}

function formatIface(iface: string): string {
  if (iface === 'ETH') return 'Ethernet';
  if (iface.includes('5')) return '5 GHz';
  if (iface.includes('2') || iface.includes('WL0')) return '2.4 GHz';
  return iface || 'Wi-Fi';
}

function signalQualityLabel(dbm?: number): { label: string; color: string } {
  if (dbm === undefined) return { label: '--', color: 'text-slate-400' };
  if (dbm >= -55) return { label: 'Excellent', color: 'text-emerald-400' };
  if (dbm >= -67) return { label: 'Good', color: 'text-sky-400' };
  if (dbm >= -75) return { label: 'Fair', color: 'text-amber-400' };
  return { label: 'Weak', color: 'text-rose-400' };
}

function slowWifiReason(cl: WifiClientInfo): string | null {
  if (cl.iface === 'ETH') return null;
  if (cl.signalStrength !== undefined && cl.signalStrength < -72) {
    return `Weak Signal (${cl.signalStrength} dBm)`;
  }
  if (cl.snr !== undefined && cl.snr !== null && cl.snr > 0 && cl.snr < 15) {
    return `Low SNR (${cl.snr} dB)`;
  }
  if (
    (cl.iface.includes('2') || cl.iface.includes('WL0')) &&
    cl.channelWidthMhz !== undefined &&
    cl.channelWidthMhz !== null &&
    cl.channelWidthMhz <= 20
  ) {
    return '2.4 GHz · 20 MHz';
  }
  return null;
}

export const NetworkDishPage: React.FC<NetworkDishPageProps> = ({ snapshot, onAction }) => {
  const [busy, setBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'stow' | 'reboot' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [netTab, setNetTab] = useState<'clients' | 'nodes'>('clients');
  const [selectedMac, setSelectedMac] = useState<string | null>(null);
  const [rangeMins, setRangeMins] = useState<15 | 60 | 360>(15);

  const clientHistoryRef = useRef<Map<string, ClientSample[]>>(new Map());

  useEffect(() => {
    const clients = snapshot.router?.clients ?? [];
    const now = Date.now();
    for (const cl of clients) {
      if (!cl.macAddress) continue;
      const arr = clientHistoryRef.current.get(cl.macAddress) ?? [];
      arr.push({
        ts: now,
        rxBps: cl.rxBps ?? 0,
        txBps: cl.txBps ?? 0,
      });
      // Retain up to 6 hours of 5s samples (~4320 points)
      if (arr.length > 4320) arr.shift();
      clientHistoryRef.current.set(cl.macAddress, arr);
    }
  }, [snapshot.timestamp, snapshot.router?.clients]);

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

  const clients = snapshot.router?.clients ?? [];
  const meshNodes = snapshot.router?.meshNodes ?? [];
  const selectedClient: WifiClientInfo | undefined = selectedMac
    ? clients.find((c) => c.macAddress === selectedMac)
    : undefined;

  const selectedSamples = selectedClient
    ? (clientHistoryRef.current.get(selectedClient.macAddress) ?? []).filter(
        (s) => Date.now() - s.ts <= rangeMins * 60_000
      )
    : [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-white">Network & Dish Hardware</h1>
        <p className="text-sm text-slate-400">
          Device diagnostics, snow melt heating, connected clients, and mesh nodes
        </p>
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
            <span
              className={`font-mono ${
                snapshot.ethSpeedMbps > 0 && snapshot.ethSpeedMbps < 1000
                  ? 'text-amber-300'
                  : 'text-emerald-300'
              }`}
            >
              {snapshot.ethSpeedMbps} Mbps
              {snapshot.ethSpeedMbps > 0 && snapshot.ethSpeedMbps < 1000 ? ' (Slow Cable)' : ''}
            </span>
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
              <div
                key={item.key}
                className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 text-sm"
              >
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

      {/* Router & Connected Devices / Mesh Nodes */}
      {snapshot.router && (
        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Starlink Router & Network</h2>
              <p className="text-xs text-slate-400">
                {snapshot.router.hardwareVersion} • {snapshot.router.softwareVersion}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-0.5">
                <button
                  onClick={() => {
                    setNetTab('clients');
                    setSelectedMac(null);
                  }}
                  className={`rounded-lg px-3 py-1 font-semibold transition ${
                    netTab === 'clients' ? 'bg-sky-500/15 text-sky-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Connected ({clients.length})
                </button>
                <button
                  onClick={() => {
                    setNetTab('nodes');
                    setSelectedMac(null);
                  }}
                  className={`rounded-lg px-3 py-1 font-semibold transition ${
                    netTab === 'nodes' ? 'bg-sky-500/15 text-sky-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Nodes ({meshNodes.length})
                </button>
              </div>
              {snapshot.router.publicIpv4 && (
                <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-slate-300">
                  Public: {snapshot.router.publicIpv4}
                </span>
              )}
              {snapshot.router.wanIpv4 && (
                <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-slate-300">
                  WAN: {snapshot.router.wanIpv4}
                </span>
              )}
            </div>
          </div>

          {netTab === 'nodes' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {meshNodes.map((node) => (
                <div
                  key={node.deviceId}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 p-3.5"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/10 text-sky-400">
                      <RouterIcon className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white">{node.displayName}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {node.hardwareVersion || 'Starlink Router'} • {node.role}
                      </div>
                    </div>
                  </div>
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    {node.lastSeen}
                  </span>
                </div>
              ))}
            </div>
          ) : selectedClient ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <button
                  onClick={() => setSelectedMac(null)}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  All Devices
                </button>
                <div className="text-right">
                  <div className="text-sm font-bold text-white">{selectedClient.name}</div>
                  <div className="font-mono text-[11px] text-slate-400">
                    {lookupMacVendor(selectedClient.macAddress)}
                    {selectedClient.clientId ? ` • ID ${selectedClient.clientId}` : ''}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div className="rounded-xl bg-slate-900/70 p-3">
                  <div className="text-slate-400">Connection</div>
                  <div className="mt-1 font-semibold text-sky-300">{formatIface(selectedClient.iface)}</div>
                </div>
                <div className="rounded-xl bg-slate-900/70 p-3">
                  <div className="text-slate-400">Signal / SNR</div>
                  <div className={`mt-1 font-mono font-semibold ${signalQualityLabel(selectedClient.signalStrength).color}`}>
                    {selectedClient.signalStrength !== undefined
                      ? `${selectedClient.signalStrength} dBm · ${signalQualityLabel(selectedClient.signalStrength).label}`
                      : 'Wired'}
                    {selectedClient.snr !== null && selectedClient.snr !== undefined
                      ? ` (${selectedClient.snr} dB)`
                      : ''}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-900/70 p-3">
                  <div className="text-slate-400">Channel Width</div>
                  <div className="mt-1 font-mono font-semibold text-slate-200">
                    {selectedClient.channelWidthMhz ? `${selectedClient.channelWidthMhz} MHz` : '--'}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-900/70 p-3">
                  <div className="text-slate-400">Connected Time</div>
                  <div className="mt-1 font-mono font-semibold text-slate-200">
                    {selectedClient.associatedTimeS ? formatUptime(selectedClient.associatedTimeS) : '--'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs sm:grid-cols-4">
                <div>
                  <span className="text-slate-400">IP Address: </span>
                  <span className="font-mono text-slate-200">{selectedClient.ipAddress || '--'}</span>
                </div>
                <div>
                  <span className="text-slate-400">MAC: </span>
                  <span className="font-mono text-slate-200">{selectedClient.macAddress}</span>
                </div>
                <div>
                  <span className="text-slate-400">Total Rx: </span>
                  <span className="font-mono text-sky-300">{formatBytes(selectedClient.rxBytes ?? 0)}</span>
                </div>
                <div>
                  <span className="text-slate-400">Total Tx: </span>
                  <span className="font-mono text-violet-300">{formatBytes(selectedClient.txBytes ?? 0)}</span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-white">Live Device Throughput</div>
                    <div className="text-[11px] text-slate-400">
                      {(() => {
                        const dl = formatSpeed(selectedClient.rxBps ?? 0);
                        const ul = formatSpeed(selectedClient.txBps ?? 0);
                        return `DL ${dl.value} ${dl.unit} • UL ${ul.value} ${ul.unit}`;
                      })()}
                    </div>
                  </div>
                  <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[11px]">
                    {([15, 60, 360] as const).map((m) => (
                      <button
                        key={m}
                        onClick={() => setRangeMins(m)}
                        className={`rounded-md px-2 py-0.5 font-medium ${
                          rangeMins === m ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400'
                        }`}
                      >
                        {m < 60 ? `${m}M` : `${m / 60}H`}
                      </button>
                    ))}
                  </div>
                </div>
                <LiveChart
                  data={selectedSamples.map((s) => s.rxBps / 1_000_000)}
                  secondaryData={selectedSamples.map((s) => s.txBps / 1_000_000)}
                  color="#38bdf8"
                  secondaryColor="#a855f7"
                  height={130}
                  unit="Mbps"
                />
              </div>
            </div>
          ) : clients.length === 0 ? (
            <p className="text-sm text-slate-400">No connected clients reported.</p>
          ) : (
            <div className="space-y-2">
              {clients.map((cl, idx) => {
                const vendor = lookupMacVendor(cl.macAddress);
                const sig = signalQualityLabel(cl.signalStrength);
                const slowReason = slowWifiReason(cl);
                return (
                  <button
                    key={`${cl.macAddress}-${idx}`}
                    onClick={() => setSelectedMac(cl.macAddress)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-900/50 px-3.5 py-2.5 text-left transition hover:border-sky-500/40 hover:bg-slate-900"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-300">
                        {cl.iface === 'ETH' ? <Cpu className="h-4 w-4" /> : cl.iface.includes('5') ? <Laptop className="h-4 w-4" /> : <Wifi className="h-4 w-4" />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold text-white">{cl.name}</span>
                          {slowReason && (
                            <span
                              title={slowReason}
                              className="shrink-0 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300"
                            >
                              Slow Wi-Fi
                            </span>
                          )}
                        </div>
                        <div className="truncate font-mono text-[11px] text-slate-400">
                          {vendor} • {cl.ipAddress || cl.macAddress}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-right">
                      {(cl.rxBps ?? 0) > 1000 && (() => {
                        const spd = formatSpeed(cl.rxBps ?? 0);
                        return (
                          <span className="hidden font-mono text-[11px] text-sky-300 sm:inline">
                            ↓ {spd.value} {spd.unit}
                          </span>
                        );
                      })()}
                      {cl.signalStrength !== undefined && (
                        <span className={`font-mono text-[11px] ${sig.color}`}>
                          {cl.signalStrength} dBm
                        </span>
                      )}
                      <span className="rounded-md border border-slate-700 bg-slate-800/90 px-2 py-0.5 font-mono text-[11px] text-slate-200">
                        {formatIface(cl.iface)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

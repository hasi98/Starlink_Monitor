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
  if (dbm === undefined) return { label: '--', color: 'text-[#62718C]' };
  if (dbm >= -55) return { label: 'Excellent', color: 'text-[#4EE6AA]' };
  if (dbm >= -67) return { label: 'Good', color: 'text-[#8ED5FF]' };
  if (dbm >= -75) return { label: 'Fair', color: 'text-[#FBBF24]' };
  return { label: 'Weak', color: 'text-[#FB7185]' };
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
    <div className="animate-page-in space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold tracking-tight text-[#EAF0FA]">Network &amp; Dish Hardware</h1>
          <p className="mt-0.5 text-[12px] text-[#9AA8C0]">
            Device diagnostics, snow melt heating, connected clients, and mesh nodes
          </p>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-[#FB7185]/35 bg-[#FB7185]/10 px-4 py-2.5 text-[12px] text-[#FB7185]">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="orbital-card p-4 space-y-2.5 text-[12px]">
          <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
            <h2 className="text-[13px] font-semibold text-[#EAF0FA]">Device Identity</h2>
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#62718C]">
              {snapshot.hardwareSelfTest}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#9AA8C0]">Dish ID</span>
            <span className="font-mono text-[11px] text-[#EAF0FA]">{snapshot.deviceInfo.id}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#9AA8C0]">Dish Model</span>
            <span className="text-[#EAF0FA]">{formatHardwareName(snapshot.deviceInfo.hardwareVersion)}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#9AA8C0]">Software Version</span>
            <span className="font-mono text-[11px] text-[#EAF0FA]">{snapshot.deviceInfo.softwareVersion}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#9AA8C0]">Boot Count</span>
            <span className="font-mono tabular-nums text-[#EAF0FA]">{snapshot.deviceInfo.bootcount}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#9AA8C0]">Ethernet Link</span>
            <span
              className={`font-mono tabular-nums ${
                snapshot.ethSpeedMbps > 0 && snapshot.ethSpeedMbps < 1000
                  ? 'text-[#FBBF24]'
                  : 'text-[#4EE6AA]'
              }`}
            >
              {snapshot.ethSpeedMbps} Mbps
              {snapshot.ethSpeedMbps > 0 && snapshot.ethSpeedMbps < 1000 ? ' (Slow Cable)' : ''}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#9AA8C0]">Power Consumption</span>
            <span className="font-mono tabular-nums text-[#FBBF24]">
              {snapshot.powerWatts > 0 ? `${snapshot.powerWatts.toFixed(1)} W` : '-- W'}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#9AA8C0]">Hardware Self-Test</span>
            <span
              className={`font-mono ${
                snapshot.hardwareSelfTest === 'PASSED' ? 'text-[#4EE6AA]' : 'text-[#EAF0FA]'
              }`}
            >
              {snapshot.hardwareSelfTest}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#9AA8C0]">Class of Service</span>
            <span className="font-mono text-[#EAF0FA]">{snapshot.classOfService}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#9AA8C0]">Connected Routers</span>
            <span className="font-mono text-[11px] text-[#EAF0FA]">
              {snapshot.connectedRouters.length > 0 ? snapshot.connectedRouters.join(', ') : 'None'}
            </span>
          </div>
        </div>

        <div className="orbital-card p-4">
          <div className="mb-3 flex items-center justify-between border-b border-white/[0.06] pb-2">
            <h2 className="text-[13px] font-semibold text-[#EAF0FA]">Subsystem Readiness</h2>
            <span className="font-mono text-[10px] text-[#62718C]">
              {readyItems.filter((i) => i.ok).length}/{readyItems.length} NOMINAL
            </span>
          </div>
          <div className="space-y-2">
            {readyItems.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between rounded-[10px] border border-white/[0.06] bg-[#0A0F18] px-3 py-2 text-[12px]"
              >
                <span className="text-[#9AA8C0]">{item.label}</span>
                {item.ok ? (
                  <span className="flex items-center gap-1.5 font-mono text-[11px] font-medium text-[#4EE6AA]">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Ready
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 font-mono text-[11px] font-medium text-[#FB7185]">
                    <XCircle className="h-3.5 w-3.5" /> Not Ready
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Snow Melt & Dish Controls */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="orbital-card p-4">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[#EAF0FA]">
            <Snowflake className="h-4 w-4 text-[#8ED5FF]" />
            <span>Snow Melt Mode</span>
          </div>
          <p className="mt-1 text-[11px] text-[#62718C]">Controls dish heater power consumption</p>
          <div className="mt-3.5 grid grid-cols-3 gap-2">
            {(['AUTO', 'ALWAYS_ON', 'ALWAYS_OFF'] as SnowMeltMode[]).map((mode) => (
              <button
                key={mode}
                disabled={busy}
                onClick={() => void runAction({ type: 'setSnowMelt', mode })}
                className={`rounded-[10px] border px-3 py-2 text-[12px] font-semibold transition ${
                  snapshot.snowMeltMode === mode
                    ? 'border-[#8ED5FF]/40 bg-[#8ED5FF]/15 text-[#8ED5FF]'
                    : 'border-white/[0.06] bg-[#0A0F18] text-[#9AA8C0] hover:border-white/[0.14] hover:text-[#EAF0FA]'
                }`}
              >
                {mode === 'AUTO' ? 'Automatic' : mode === 'ALWAYS_ON' ? 'Pre-Heat' : 'Off'}
              </button>
            ))}
          </div>
        </div>

        <div className="orbital-card p-4">
          <h2 className="text-[13px] font-semibold text-[#EAF0FA]">Dish Actions</h2>
          <p className="mt-1 text-[11px] text-[#62718C]">Remote power and stow controls</p>
          <div className="mt-3.5 flex flex-wrap gap-2.5">
            <button
              disabled={busy}
              onClick={() => setConfirmAction('stow')}
              className="flex items-center gap-2 rounded-[10px] border border-white/[0.10] bg-[#162033] px-3.5 py-2 text-[12px] font-semibold text-[#EAF0FA] transition hover:border-white/[0.2] hover:bg-[#1E2B44]"
            >
              <Power className="h-3.5 w-3.5 text-[#8ED5FF]" />
              {isStowed ? 'Unstow Dish' : 'Stow Dish'}
            </button>

            <button
              disabled={busy}
              onClick={() => setConfirmAction('reboot')}
              className="flex items-center gap-2 rounded-[10px] border border-[#FB7185]/35 bg-[#FB7185]/10 px-3.5 py-2 text-[12px] font-semibold text-[#FB7185] transition hover:bg-[#FB7185]/20"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reboot Starlink
            </button>
          </div>

          {confirmAction && (
            <div className="mt-3.5 rounded-[10px] border border-[#FBBF24]/35 bg-[#FBBF24]/10 p-3 text-[12px] text-[#FDE68A]">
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
                  className="rounded-lg bg-[#FBBF24] px-3 py-1 text-[11px] font-semibold text-[#070B12] hover:bg-[#FCD34D]"
                >
                  Confirm
                </button>
                <button
                  onClick={() => setConfirmAction(null)}
                  className="rounded-lg border border-white/[0.08] bg-[#0A0F18] px-3 py-1 text-[11px] text-[#9AA8C0] hover:text-[#EAF0FA]"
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
        <div className="orbital-card p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[13px] font-semibold text-[#EAF0FA]">Starlink Router &amp; Network</h2>
              <p className="font-mono text-[11px] text-[#62718C]">
                {snapshot.router.hardwareVersion} • {snapshot.router.softwareVersion}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <div className="inline-flex rounded-[10px] border border-white/[0.06] bg-[#0A0F18] p-0.5">
                <button
                  onClick={() => {
                    setNetTab('clients');
                    setSelectedMac(null);
                  }}
                  className={`rounded-lg px-3 py-1 font-semibold transition ${
                    netTab === 'clients' ? 'bg-[#162033] text-[#8ED5FF]' : 'text-[#9AA8C0] hover:text-[#EAF0FA]'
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
                    netTab === 'nodes' ? 'bg-[#162033] text-[#8ED5FF]' : 'text-[#9AA8C0] hover:text-[#EAF0FA]'
                  }`}
                >
                  Nodes ({meshNodes.length})
                </button>
              </div>
              {snapshot.router.publicIpv4 && (
                <span className="rounded-lg border border-white/[0.06] bg-[#0A0F18] px-2.5 py-1 font-mono text-[#9AA8C0]">
                  Public: <span className="text-[#EAF0FA]">{snapshot.router.publicIpv4}</span>
                </span>
              )}
              {snapshot.router.wanIpv4 && (
                <span className="rounded-lg border border-white/[0.06] bg-[#0A0F18] px-2.5 py-1 font-mono text-[#9AA8C0]">
                  WAN: <span className="text-[#EAF0FA]">{snapshot.router.wanIpv4}</span>
                </span>
              )}
            </div>
          </div>

          {netTab === 'nodes' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {meshNodes.map((node) => (
                <div
                  key={node.deviceId}
                  className="flex items-center justify-between rounded-[12px] border border-white/[0.06] bg-[#0A0F18] p-3.5"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#8ED5FF]/20 bg-[#8ED5FF]/10 text-[#8ED5FF]">
                      <RouterIcon className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-[13px] font-semibold text-[#EAF0FA]">{node.displayName}</div>
                      <div className="font-mono text-[11px] text-[#62718C]">
                        {node.hardwareVersion || 'Starlink Router'} • {node.role}
                      </div>
                    </div>
                  </div>
                  <span className="rounded-full border border-[#4EE6AA]/25 bg-[#4EE6AA]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#4EE6AA]">
                    {node.lastSeen}
                  </span>
                </div>
              ))}
            </div>
          ) : selectedClient ? (
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
                <button
                  onClick={() => setSelectedMac(null)}
                  className="flex items-center gap-1.5 rounded-[8px] border border-white/[0.08] bg-[#162033] px-3 py-1.5 text-[11px] font-medium text-[#EAF0FA] hover:border-white/[0.16]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  All Devices
                </button>
                <div className="text-right">
                  <div className="text-[14px] font-semibold text-[#EAF0FA]">{selectedClient.name}</div>
                  <div className="font-mono text-[11px] text-[#62718C]">
                    {lookupMacVendor(selectedClient.macAddress)}
                    {selectedClient.clientId ? ` • ID ${selectedClient.clientId}` : ''}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-[12px] sm:grid-cols-4">
                <div className="rounded-[10px] border border-white/[0.06] bg-[#0A0F18] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[#62718C]">Connection</div>
                  <div className="mt-1 font-semibold text-[#8ED5FF]">{formatIface(selectedClient.iface)}</div>
                </div>
                <div className="rounded-[10px] border border-white/[0.06] bg-[#0A0F18] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[#62718C]">Signal / SNR</div>
                  <div className={`mt-1 font-mono font-semibold ${signalQualityLabel(selectedClient.signalStrength).color}`}>
                    {selectedClient.signalStrength !== undefined
                      ? `${selectedClient.signalStrength} dBm · ${signalQualityLabel(selectedClient.signalStrength).label}`
                      : 'Wired'}
                    {selectedClient.snr !== null && selectedClient.snr !== undefined
                      ? ` (${selectedClient.snr} dB)`
                      : ''}
                  </div>
                </div>
                <div className="rounded-[10px] border border-white/[0.06] bg-[#0A0F18] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[#62718C]">Channel Width</div>
                  <div className="mt-1 font-mono font-semibold text-[#EAF0FA]">
                    {selectedClient.channelWidthMhz ? `${selectedClient.channelWidthMhz} MHz` : '--'}
                  </div>
                </div>
                <div className="rounded-[10px] border border-white/[0.06] bg-[#0A0F18] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[#62718C]">Connected Time</div>
                  <div className="mt-1 font-mono font-semibold text-[#EAF0FA]">
                    {selectedClient.associatedTimeS ? formatUptime(selectedClient.associatedTimeS) : '--'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-[10px] border border-white/[0.06] bg-[#0A0F18] p-3 text-[11px] sm:grid-cols-4">
                <div>
                  <span className="text-[#62718C]">IP Address: </span>
                  <span className="font-mono text-[#EAF0FA]">{selectedClient.ipAddress || '--'}</span>
                </div>
                <div>
                  <span className="text-[#62718C]">MAC: </span>
                  <span className="font-mono text-[#EAF0FA]">{selectedClient.macAddress}</span>
                </div>
                <div>
                  <span className="text-[#62718C]">Total Rx: </span>
                  <span className="font-mono text-[#8ED5FF]">{formatBytes(selectedClient.rxBytes ?? 0)}</span>
                </div>
                <div>
                  <span className="text-[#62718C]">Total Tx: </span>
                  <span className="font-mono text-[#CEBDFF]">{formatBytes(selectedClient.txBytes ?? 0)}</span>
                </div>
              </div>

              <div className="rounded-[12px] border border-white/[0.06] bg-[#0A0F18] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[12px] font-semibold text-[#EAF0FA]">Live Device Throughput</div>
                    <div className="font-mono text-[11px] text-[#62718C]">
                      {(() => {
                        const dl = formatSpeed(selectedClient.rxBps ?? 0);
                        const ul = formatSpeed(selectedClient.txBps ?? 0);
                        return `DL ${dl.value} ${dl.unit} • UL ${ul.value} ${ul.unit}`;
                      })()}
                    </div>
                  </div>
                  <div className="inline-flex rounded-[8px] border border-white/[0.06] bg-[#0F1623] p-0.5 text-[11px]">
                    {([15, 60, 360] as const).map((m) => (
                      <button
                        key={m}
                        onClick={() => setRangeMins(m)}
                        className={`rounded-md px-2 py-0.5 font-mono font-medium transition ${
                          rangeMins === m ? 'bg-[#162033] text-[#8ED5FF]' : 'text-[#9AA8C0] hover:text-[#EAF0FA]'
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
                  color="#38BDF8"
                  secondaryColor="#CEBDFF"
                  height={130}
                  unit="Mbps"
                />
              </div>
            </div>
          ) : clients.length === 0 ? (
            <p className="text-[12px] text-[#62718C]">No connected clients reported.</p>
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
                    className="flex w-full items-center justify-between gap-3 rounded-[10px] border border-white/[0.06] bg-[#0A0F18] px-3.5 py-2.5 text-left transition hover:border-white/[0.14] hover:bg-[#131C2D]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-white/[0.06] bg-[#162033] text-[#9AA8C0]">
                        {cl.iface === 'ETH' ? <Cpu className="h-4 w-4" /> : cl.iface.includes('5') ? <Laptop className="h-4 w-4" /> : <Wifi className="h-4 w-4" />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[12px] font-semibold text-[#EAF0FA]">{cl.name}</span>
                          {slowReason && (
                            <span
                              title={slowReason}
                              className="shrink-0 rounded-full border border-[#FBBF24]/35 bg-[#FBBF24]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#FBBF24]"
                            >
                              Slow Wi-Fi
                            </span>
                          )}
                        </div>
                        <div className="truncate font-mono text-[11px] text-[#62718C]">
                          {vendor} • {cl.ipAddress || cl.macAddress}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-right">
                      {(cl.rxBps ?? 0) > 1000 && (() => {
                        const spd = formatSpeed(cl.rxBps ?? 0);
                        return (
                          <span className="hidden font-mono text-[11px] text-[#8ED5FF] sm:inline">
                            ↓ {spd.value} {spd.unit}
                          </span>
                        );
                      })()}
                      {cl.signalStrength !== undefined && (
                        <span className={`font-mono text-[11px] ${sig.color}`}>
                          {cl.signalStrength} dBm
                        </span>
                      )}
                      <span className="rounded-md border border-white/[0.08] bg-[#162033] px-2 py-0.5 font-mono text-[10px] text-[#EAF0FA]">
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

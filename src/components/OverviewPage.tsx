import React from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  Gauge,
  Radio,
  Wifi,
  Zap,
} from 'lucide-react';
import { StarlinkSnapshot } from '../types/starlink';
import { formatDurationNs, formatOutageCause, formatSpeed, formatUptime, getStateTheme } from '../utils/format';
import { LiveChart } from './LiveChart';

interface OverviewPageProps {
  snapshot: StarlinkSnapshot;
  onNavigate: (tab: 'statistics' | 'obstructions' | 'alignment' | 'dish') => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({ snapshot, onNavigate }) => {
  const theme = getStateTheme(snapshot.state);
  const dl = formatSpeed(snapshot.downlinkBps);
  const ul = formatSpeed(snapshot.uplinkBps);
  const ping = snapshot.popPingLatencyMs > 0 ? Math.round(snapshot.popPingLatencyMs) : '--';
  const obsPct = (snapshot.obstruction.fractionObstructed * 100).toFixed(2);

  const dlSeries = snapshot.history.downlinkBps.map((b) => b / 1_000_000);
  const ulSeries = snapshot.history.uplinkBps.map((b) => b / 1_000_000);
  const pingSeries = snapshot.history.pingLatencyMs;

  return (
    <div className="space-y-5">
      {/* Hero Status Banner */}
      <div className={`relative overflow-hidden rounded-2xl border border-slate-800/80 bg-gradient-to-br ${theme.glow} bg-[#0b1120] p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <span className={`h-3 w-3 rounded-full ${theme.dot} shadow-lg`} />
              <h1 className="text-2xl font-bold tracking-tight text-white">
                {snapshot.state === 'ONLINE'
                  ? 'Starlink is Online'
                  : snapshot.state === 'DEMO'
                    ? 'Starlink Demo Mode'
                    : snapshot.state === 'STOWED'
                      ? 'Dish is Stowed'
                      : snapshot.state === 'DISCONNECTED'
                        ? 'Dish Unreachable'
                        : `Status: ${snapshot.state}`}
              </h1>
            </div>
            <p className="mt-1.5 text-sm text-slate-400">
              {snapshot.errorMessage
                ? snapshot.errorMessage
                : `Connected for ${formatUptime(snapshot.uptimeSeconds)} • Software ${snapshot.deviceInfo.softwareVersion}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-slate-300">
              <Radio className="h-3.5 w-3.5 text-emerald-400" />
              <span>
                {snapshot.usage ? `${snapshot.usage.todayUptimePct.toFixed(2)}% Uptime Today` : `SNR ${snapshot.isSnrAboveNoiseFloor ? 'Good' : 'Low'}`}
              </span>
            </div>
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-slate-300">
              <Zap className="h-3.5 w-3.5 text-amber-400" />
              <span>{snapshot.powerWatts > 0 ? `${snapshot.powerWatts.toFixed(1)} W` : '-- W'}</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-slate-300">
              <Wifi className="h-3.5 w-3.5 text-sky-400" />
              <span>{snapshot.ethSpeedMbps} Mbps Eth</span>
            </div>
            <button
              onClick={() => onNavigate('obstructions')}
              className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-slate-300 transition hover:border-slate-700 hover:text-white"
            >
              <Eye className="h-3.5 w-3.5 text-sky-400" />
              <span>{obsPct}% Obstructed</span>
            </button>
          </div>
        </div>

        {snapshot.alerts.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {snapshot.alerts.map((a) => (
              <span
                key={a.key}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-300"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                {a.label}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 4 Primary Metric Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>DOWNLOAD</span>
            <ArrowDown className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-bold tracking-tight text-sky-300">{dl.value}</span>
            <span className="text-sm text-slate-400">{dl.unit}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>UPLOAD</span>
            <ArrowUp className="h-4 w-4 text-violet-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-bold tracking-tight text-violet-300">{ul.value}</span>
            <span className="text-sm text-slate-400">{ul.unit}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>LATENCY (PING)</span>
            <Gauge className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-bold tracking-tight text-emerald-300">{ping}</span>
            <span className="text-sm text-slate-400">ms</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>PACKET DROP</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-bold tracking-tight text-white">
              {(snapshot.popPingDropRate * 100).toFixed(1)}
            </span>
            <span className="text-sm text-slate-400">%</span>
          </div>
        </div>
      </div>

      {/* Live Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Throughput</h2>
              <p className="text-xs text-slate-400">Live Downlink & Uplink (Mbps)</p>
            </div>
            <button
              onClick={() => onNavigate('statistics')}
              className="text-xs font-medium text-sky-400 hover:text-sky-300"
            >
              Details →
            </button>
          </div>
          <LiveChart
            data={dlSeries}
            secondaryData={ulSeries}
            color="#38bdf8"
            secondaryColor="#a855f7"
            unit="Mbps"
            label="Down"
            secondaryLabel="Up"
            height={150}
          />
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Ping Latency</h2>
              <p className="text-xs text-slate-400">POP round-trip time (ms)</p>
            </div>
            <button
              onClick={() => onNavigate('statistics')}
              className="text-xs font-medium text-sky-400 hover:text-sky-300"
            >
              Outages ({snapshot.history.outages.length}) →
            </button>
          </div>
          <LiveChart
            data={pingSeries}
            color="#34d399"
            unit="ms"
            label="Ping"
            height={150}
          />
        </div>
      </div>

      {/* Recent Outages */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Recent Events & Outages</h2>
          <span className="text-xs text-slate-400">
            GPS: {snapshot.gps.sats} satellites • Tilt {snapshot.alignment.tiltAngleDeg.toFixed(1)}°
          </span>
        </div>
        {snapshot.history.outages.length === 0 ? (
          <p className="text-sm text-slate-400">No recent outages recorded in the current history window.</p>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {snapshot.history.outages.slice(0, 5).map((o, idx) => (
              <div key={idx} className="flex items-center justify-between py-2.5 text-sm">
                <div className="flex items-center gap-3">
                  <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-200">
                    {formatOutageCause(o.cause)}
                  </span>
                  <span className="text-xs text-slate-400">
                    {o.didSwitch ? 'Switched satellite' : 'Brief interruption'}
                  </span>
                  {o.startTimeMs && o.startTimeMs > 0 ? (
                    <span className="font-mono text-xs text-slate-500">
                      {new Date(o.startTimeMs).toLocaleTimeString()}
                    </span>
                  ) : null}
                </div>
                <span className="font-mono text-xs text-slate-300">{formatDurationNs(o.durationNs)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

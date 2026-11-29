import React, { useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  ExternalLink,
  Eye,
  Gauge,
  Router,
  Satellite,
  Zap,
} from 'lucide-react';
import { StarlinkSnapshot } from '../types/starlink';
import { formatBytes, formatDurationNs, formatHardwareName, formatOutageCause, formatSpeed, formatUptime, getStateTheme } from '../utils/format';
import { LiveChart } from './LiveChart';

interface PopoverViewProps {
  snapshot: StarlinkSnapshot;
}

type SectionId = 'sky' | 'alignment' | 'history' | 'dish';

export const PopoverView: React.FC<PopoverViewProps> = ({ snapshot }) => {
  const [openSection, setOpenSection] = useState<SectionId | null>('history');
  const theme = getStateTheme(snapshot.state);
  const dl = formatSpeed(snapshot.downlinkBps);
  const ul = formatSpeed(snapshot.uplinkBps);
  const ping = snapshot.popPingLatencyMs > 0 ? Math.round(snapshot.popPingLatencyMs) : '--';
  const obsPct = (snapshot.obstruction.fractionObstructed * 100).toFixed(2);

  const toggle = (id: SectionId) => {
    setOpenSection((prev) => (prev === id ? null : id));
  };

  const dlSeries = snapshot.history.downlinkBps.slice(-90).map((b) => b / 1_000_000);
  const ulSeries = snapshot.history.uplinkBps.slice(-90).map((b) => b / 1_000_000);
  const pingSeries = snapshot.history.pingLatencyMs.slice(-90);
  const dropSeries = snapshot.history.pingDropRate.slice(-90).map((d) => d * 100);
  const powerSeries = snapshot.history.powerWatts.slice(-90);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#050811] text-slate-100 shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-800/80 bg-[#070b14] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800/90 ring-1 ring-slate-700/70">
            <Satellite className="h-4 w-4 text-sky-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold tracking-wide text-white">STARLINK</span>
              <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${theme.badge}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${theme.dot}`} />
                {theme.label}
              </span>
            </div>
            <div className="text-[10px] text-slate-400">{formatHardwareName(snapshot.deviceInfo.hardwareVersion)}</div>
          </div>
        </div>

        <button
          onClick={() => void window.starlinkAPI.openMainWindow()}
          className="flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:bg-slate-700"
        >
          <span>Dashboard</span>
          <ExternalLink className="h-3 w-3" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {/* Primary Metrics Card */}
        <div className="rounded-xl border border-slate-800/80 bg-[#0b1120] p-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-slate-900/70 py-2">
              <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400">
                <ArrowDown className="h-3 w-3 text-sky-400" /> DOWN
              </div>
              <div className="mt-0.5 text-lg font-bold text-white">{dl.value}</div>
              <div className="text-[10px] text-slate-400">{dl.unit}</div>
            </div>
            <div className="rounded-lg bg-slate-900/70 py-2">
              <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400">
                <ArrowUp className="h-3 w-3 text-violet-400" /> UP
              </div>
              <div className="mt-0.5 text-lg font-bold text-white">{ul.value}</div>
              <div className="text-[10px] text-slate-400">{ul.unit}</div>
            </div>
            <div className="rounded-lg bg-slate-900/70 py-2">
              <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400">
                <Gauge className="h-3 w-3 text-emerald-400" /> PING
              </div>
              <div className="mt-0.5 text-lg font-bold text-white">{ping}</div>
              <div className="text-[10px] text-slate-400">ms</div>
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between border-t border-slate-800/70 pt-2 text-[11px] text-slate-300">
            <span className="flex items-center gap-1">
              <Eye className="h-3 w-3 text-sky-400" /> {obsPct}%
            </span>
            <span className="flex items-center gap-1">
              <Zap className="h-3 w-3 text-amber-400" />{' '}
              {snapshot.powerWatts > 0 ? `${snapshot.powerWatts.toFixed(1)} W` : '-- W'}
            </span>
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3 text-slate-400" /> {formatUptime(snapshot.uptimeSeconds)}
            </span>
          </div>
          {snapshot.usage && (
            <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
              <span>Today: ↓ {formatBytes(snapshot.usage.todayDownBytes)} • ↑ {formatBytes(snapshot.usage.todayUpBytes)}</span>
              <span className="text-amber-300/90 font-mono">{snapshot.usage.todayKwh.toFixed(3)} kWh</span>
            </div>
          )}
        </div>

        {/* Accordion: Sky & Obstructions */}
        <div className="rounded-xl border border-slate-800/80 bg-[#0b1120]">
          <button
            onClick={() => toggle('sky')}
            className="flex w-full items-center justify-between px-3 py-2.5 text-xs font-medium"
          >
            <span className="flex items-center gap-2 text-slate-200">
              <Eye className="h-3.5 w-3.5 text-sky-400" /> Sky & Obstructions
            </span>
            <span className="flex items-center gap-1.5 text-slate-400">
              <span>{obsPct}% blocked</span>
              {openSection === 'sky' ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </span>
          </button>
          {openSection === 'sky' && (
            <div className="border-t border-slate-800/70 px-3 py-2.5 text-xs text-slate-300 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-400">Map Status</span>
                <span>{snapshot.obstruction.mapValid ? 'Valid' : 'Collecting'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Valid Patches</span>
                <span className="font-mono">{snapshot.obstruction.patchesValid.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Observation Window</span>
                <span className="font-mono">{formatUptime(snapshot.obstruction.validSeconds)}</span>
              </div>
            </div>
          )}
        </div>

        {/* Accordion: Alignment */}
        <div className="rounded-xl border border-slate-800/80 bg-[#0b1120]">
          <button
            onClick={() => toggle('alignment')}
            className="flex w-full items-center justify-between px-3 py-2.5 text-xs font-medium"
          >
            <span className="flex items-center gap-2 text-slate-200">
              <Compass className="h-3.5 w-3.5 text-emerald-400" /> Alignment
            </span>
            <span className="flex items-center gap-1.5 text-slate-400">
              <span>Tilt {snapshot.alignment.tiltAngleDeg.toFixed(1)}°</span>
              {openSection === 'alignment' ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </span>
          </button>
          {openSection === 'alignment' && (
            <div className="border-t border-slate-800/70 px-3 py-2.5 text-xs text-slate-300 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-400">Azimuth (Actual / Target)</span>
                <span className="font-mono">
                  {snapshot.alignment.boresightAzimuthDeg.toFixed(1)}° / {snapshot.alignment.desiredAzimuthDeg.toFixed(1)}°
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Elevation (Actual / Target)</span>
                <span className="font-mono">
                  {snapshot.alignment.boresightElevationDeg.toFixed(1)}° / {snapshot.alignment.desiredElevationDeg.toFixed(1)}°
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">GPS Satellites</span>
                <span className="font-mono">{snapshot.gps.sats}</span>
              </div>
            </div>
          )}
        </div>

        {/* Accordion: Recent Telemetry & Outages */}
        <div className="rounded-xl border border-slate-800/80 bg-[#0b1120]">
          <button
            onClick={() => toggle('history')}
            className="flex w-full items-center justify-between px-3 py-2.5 text-xs font-medium"
          >
            <span className="flex items-center gap-2 text-slate-200">
              <Activity className="h-3.5 w-3.5 text-sky-400" /> Recent Telemetry
            </span>
            <span className="flex items-center gap-1.5 text-slate-400">
              <span>{snapshot.history.outages.length} outages</span>
              {openSection === 'history' ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </span>
          </button>
          {openSection === 'history' && (
            <div className="border-t border-slate-800/70 px-3 py-2.5 space-y-3">
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Throughput</span>
                  <span className="font-mono text-sky-300">
                    ↓ {dl.value} {dl.unit} • ↑ {ul.value} {ul.unit}
                  </span>
                </div>
                <LiveChart data={dlSeries} secondaryData={ulSeries} color="#38bdf8" secondaryColor="#a855f7" height={54} showGrid={false} unit="Mbps" label="Down" secondaryLabel="Up" />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Latency</span>
                  <span className="font-mono text-emerald-300">{ping} ms</span>
                </div>
                <LiveChart data={pingSeries} color="#34d399" height={48} showGrid={false} unit="ms" label="Ping" />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Packet Loss</span>
                  <span className="font-mono text-rose-300">{(snapshot.popPingDropRate * 100).toFixed(1)}%</span>
                </div>
                <LiveChart data={dropSeries} color="#fb7185" height={40} maxOverride={100} showGrid={false} unit="%" label="Drop" />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Power</span>
                  <span className="font-mono text-amber-300">{snapshot.powerWatts.toFixed(1)} W</span>
                </div>
                <LiveChart data={powerSeries} color="#fbbf24" height={48} showGrid={false} unit="W" label="Power" />
              </div>

              {snapshot.history.outages.length > 0 && (
                <div className="border-t border-slate-800/70 pt-2 text-[11px]">
                  <div className="mb-1 text-slate-400">Latest Outage</div>
                  <div className="flex justify-between text-slate-200">
                    <span>{formatOutageCause(snapshot.history.outages[0].cause)}</span>
                    <span className="font-mono">{formatDurationNs(snapshot.history.outages[0].durationNs)}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Accordion: Dish & Hardware */}
        <div className="rounded-xl border border-slate-800/80 bg-[#0b1120]">
          <button
            onClick={() => toggle('dish')}
            className="flex w-full items-center justify-between px-3 py-2.5 text-xs font-medium"
          >
            <span className="flex items-center gap-2 text-slate-200">
              <Router className="h-3.5 w-3.5 text-violet-400" /> Dish & Network
            </span>
            <span className="flex items-center gap-1.5 text-slate-400">
              <span>Up {formatUptime(snapshot.uptimeSeconds)}</span>
              {openSection === 'dish' ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </span>
          </button>
          {openSection === 'dish' && (
            <div className="border-t border-slate-800/70 px-3 py-2.5 text-xs text-slate-300 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-400">Software</span>
                <span className="font-mono text-[11px]">{snapshot.deviceInfo.softwareVersion}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Ethernet</span>
                <span className="font-mono text-emerald-300">{snapshot.ethSpeedMbps} Mbps</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Self-Test</span>
                <span className="font-mono">{snapshot.hardwareSelfTest}</span>
              </div>
              {snapshot.router?.publicIpv4 && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Public IP</span>
                  <span className="font-mono">{snapshot.router.publicIpv4}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

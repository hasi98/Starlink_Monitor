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
    <div className="flex h-full w-full flex-col overflow-hidden rounded-[14px] border border-white/[0.10] bg-[#070B12] text-[#EAF0FA] shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/[0.06] bg-[#0A0F18] px-3.5 py-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-white/[0.08] bg-[#162033]">
            <Satellite className="h-4 w-4 text-[#8ED5FF]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-semibold tracking-wider text-[#EAF0FA]">STARLINK</span>
              <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${theme.badge}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${theme.dot}`} />
                {theme.label}
              </span>
            </div>
            <div className="text-[10px] text-[#62718C]">{formatHardwareName(snapshot.deviceInfo.hardwareVersion)}</div>
          </div>
        </div>

        <button
          onClick={() => void window.starlinkAPI.openMainWindow()}
          className="flex items-center gap-1 rounded-[8px] border border-white/[0.08] bg-[#162033] px-2.5 py-1 text-[11px] font-medium text-[#EAF0FA] transition hover:border-white/[0.16] hover:bg-[#1E2B44]"
        >
          <span>Dashboard</span>
          <ExternalLink className="h-3 w-3 text-[#8ED5FF]" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {/* Primary Metrics Card */}
        <div className="orbital-card p-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-[10px] border border-white/[0.05] bg-[#0A0F18] py-2">
              <div className="flex items-center justify-center gap-1 text-[10px] font-semibold tracking-wider text-[#62718C]">
                <ArrowDown className="h-3 w-3 text-[#8ED5FF]" /> DOWN
              </div>
              <div className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums text-[#8ED5FF]">{dl.value}</div>
              <div className="font-mono text-[10px] text-[#62718C]">{dl.unit}</div>
            </div>
            <div className="rounded-[10px] border border-white/[0.05] bg-[#0A0F18] py-2">
              <div className="flex items-center justify-center gap-1 text-[10px] font-semibold tracking-wider text-[#62718C]">
                <ArrowUp className="h-3 w-3 text-[#CEBDFF]" /> UP
              </div>
              <div className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums text-[#CEBDFF]">{ul.value}</div>
              <div className="font-mono text-[10px] text-[#62718C]">{ul.unit}</div>
            </div>
            <div className="rounded-[10px] border border-white/[0.05] bg-[#0A0F18] py-2">
              <div className="flex items-center justify-center gap-1 text-[10px] font-semibold tracking-wider text-[#62718C]">
                <Gauge className="h-3 w-3 text-[#4EE6AA]" /> PING
              </div>
              <div className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums text-[#4EE6AA]">{ping}</div>
              <div className="font-mono text-[10px] text-[#62718C]">ms</div>
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.06] pt-2 font-mono text-[11px] text-[#9AA8C0]">
            <span className="flex items-center gap-1">
              <Eye className="h-3 w-3 text-[#8ED5FF]" /> {obsPct}%
            </span>
            <span className="flex items-center gap-1 text-[#FBBF24]">
              <Zap className="h-3 w-3" />{' '}
              {snapshot.powerWatts > 0 ? `${snapshot.powerWatts.toFixed(1)} W` : '-- W'}
            </span>
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3 text-[#62718C]" /> {formatUptime(snapshot.uptimeSeconds)}
            </span>
          </div>
          {snapshot.usage && (
            <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-[#62718C]">
              <span>Today: ↓ {formatBytes(snapshot.usage.todayDownBytes)} • ↑ {formatBytes(snapshot.usage.todayUpBytes)}</span>
              <span className="text-[#FBBF24]">{snapshot.usage.todayKwh.toFixed(3)} kWh</span>
            </div>
          )}
        </div>

        {/* Accordion: Sky & Obstructions */}
        <div className="orbital-card overflow-hidden">
          <button
            onClick={() => toggle('sky')}
            className="flex w-full items-center justify-between px-3 py-2.5 text-[12px] font-medium hover:bg-[#131C2D]"
          >
            <span className="flex items-center gap-2 text-[#EAF0FA]">
              <Eye className="h-3.5 w-3.5 text-[#8ED5FF]" /> Sky &amp; Obstructions
            </span>
            <span className="flex items-center gap-1.5 font-mono text-[11px] text-[#9AA8C0]">
              <span>{obsPct}% blocked</span>
              {openSection === 'sky' ? <ChevronDown className="h-3.5 w-3.5 text-[#62718C]" /> : <ChevronRight className="h-3.5 w-3.5 text-[#62718C]" />}
            </span>
          </button>
          {openSection === 'sky' && (
            <div className="border-t border-white/[0.06] bg-[#0A0F18] px-3 py-2.5 text-[11px] text-[#EAF0FA] space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#62718C]">Map Status</span>
                <span className="font-mono text-[#4EE6AA]">{snapshot.obstruction.mapValid ? 'Valid' : 'Collecting'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#62718C]">Valid Patches</span>
                <span className="font-mono">{snapshot.obstruction.patchesValid.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#62718C]">Observation Window</span>
                <span className="font-mono">{formatUptime(snapshot.obstruction.validSeconds)}</span>
              </div>
            </div>
          )}
        </div>

        {/* Accordion: Alignment */}
        <div className="orbital-card overflow-hidden">
          <button
            onClick={() => toggle('alignment')}
            className="flex w-full items-center justify-between px-3 py-2.5 text-[12px] font-medium hover:bg-[#131C2D]"
          >
            <span className="flex items-center gap-2 text-[#EAF0FA]">
              <Compass className="h-3.5 w-3.5 text-[#4EE6AA]" /> Alignment
            </span>
            <span className="flex items-center gap-1.5 font-mono text-[11px] text-[#9AA8C0]">
              <span>Tilt {snapshot.alignment.tiltAngleDeg.toFixed(1)}°</span>
              {openSection === 'alignment' ? <ChevronDown className="h-3.5 w-3.5 text-[#62718C]" /> : <ChevronRight className="h-3.5 w-3.5 text-[#62718C]" />}
            </span>
          </button>
          {openSection === 'alignment' && (
            <div className="border-t border-white/[0.06] bg-[#0A0F18] px-3 py-2.5 text-[11px] text-[#EAF0FA] space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#62718C]">Azimuth (Actual / Target)</span>
                <span className="font-mono">
                  {snapshot.alignment.boresightAzimuthDeg.toFixed(1)}° / {snapshot.alignment.desiredAzimuthDeg.toFixed(1)}°
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#62718C]">Elevation (Actual / Target)</span>
                <span className="font-mono">
                  {snapshot.alignment.boresightElevationDeg.toFixed(1)}° / {snapshot.alignment.desiredElevationDeg.toFixed(1)}°
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#62718C]">GPS Satellites</span>
                <span className="font-mono text-[#4EE6AA]">{snapshot.gps.sats}</span>
              </div>
            </div>
          )}
        </div>

        {/* Accordion: Recent Telemetry & Outages */}
        <div className="orbital-card overflow-hidden">
          <button
            onClick={() => toggle('history')}
            className="flex w-full items-center justify-between px-3 py-2.5 text-[12px] font-medium hover:bg-[#131C2D]"
          >
            <span className="flex items-center gap-2 text-[#EAF0FA]">
              <Activity className="h-3.5 w-3.5 text-[#8ED5FF]" /> Recent Telemetry
            </span>
            <span className="flex items-center gap-1.5 font-mono text-[11px] text-[#9AA8C0]">
              <span>{snapshot.history.outages.length} outages</span>
              {openSection === 'history' ? <ChevronDown className="h-3.5 w-3.5 text-[#62718C]" /> : <ChevronRight className="h-3.5 w-3.5 text-[#62718C]" />}
            </span>
          </button>
          {openSection === 'history' && (
            <div className="border-t border-white/[0.06] bg-[#0A0F18] px-3 py-2.5 space-y-3">
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-[#62718C]">Throughput</span>
                  <span className="font-mono text-[#8ED5FF]">
                    ↓ {dl.value} {dl.unit} • ↑ {ul.value} {ul.unit}
                  </span>
                </div>
                <LiveChart data={dlSeries} secondaryData={ulSeries} color="#38BDF8" secondaryColor="#CEBDFF" height={54} showGrid={false} unit="Mbps" label="Down" secondaryLabel="Up" />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-[#62718C]">Latency</span>
                  <span className="font-mono text-[#4EE6AA]">{ping} ms</span>
                </div>
                <LiveChart data={pingSeries} color="#4EE6AA" height={48} showGrid={false} unit="ms" label="Ping" />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-[#62718C]">Packet Loss</span>
                  <span className="font-mono text-[#FB7185]">{(snapshot.popPingDropRate * 100).toFixed(1)}%</span>
                </div>
                <LiveChart data={dropSeries} color="#FB7185" height={40} maxOverride={100} showGrid={false} unit="%" label="Drop" />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-[#62718C]">Power</span>
                  <span className="font-mono text-[#FBBF24]">{snapshot.powerWatts.toFixed(1)} W</span>
                </div>
                <LiveChart data={powerSeries} color="#FBBF24" height={48} showGrid={false} unit="W" label="Power" />
              </div>

              {snapshot.history.outages.length > 0 && (
                <div className="border-t border-white/[0.06] pt-2 text-[11px]">
                  <div className="mb-1 text-[#62718C]">Latest Outage</div>
                  <div className="flex justify-between text-[#EAF0FA]">
                    <span>{formatOutageCause(snapshot.history.outages[0].cause)}</span>
                    <span className="font-mono text-[#FB7185]">{formatDurationNs(snapshot.history.outages[0].durationNs)}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Accordion: Dish & Hardware */}
        <div className="orbital-card overflow-hidden">
          <button
            onClick={() => toggle('dish')}
            className="flex w-full items-center justify-between px-3 py-2.5 text-[12px] font-medium hover:bg-[#131C2D]"
          >
            <span className="flex items-center gap-2 text-[#EAF0FA]">
              <Router className="h-3.5 w-3.5 text-[#CEBDFF]" /> Dish &amp; Network
            </span>
            <span className="flex items-center gap-1.5 font-mono text-[11px] text-[#9AA8C0]">
              <span>Up {formatUptime(snapshot.uptimeSeconds)}</span>
              {openSection === 'dish' ? <ChevronDown className="h-3.5 w-3.5 text-[#62718C]" /> : <ChevronRight className="h-3.5 w-3.5 text-[#62718C]" />}
            </span>
          </button>
          {openSection === 'dish' && (
            <div className="border-t border-white/[0.06] bg-[#0A0F18] px-3 py-2.5 text-[11px] text-[#EAF0FA] space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#62718C]">Software</span>
                <span className="font-mono">{snapshot.deviceInfo.softwareVersion}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#62718C]">Ethernet</span>
                <span className="font-mono text-[#4EE6AA]">{snapshot.ethSpeedMbps} Mbps</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#62718C]">Self-Test</span>
                <span className="font-mono">{snapshot.hardwareSelfTest}</span>
              </div>
              {snapshot.router?.publicIpv4 && (
                <div className="flex justify-between">
                  <span className="text-[#62718C]">Public IP</span>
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

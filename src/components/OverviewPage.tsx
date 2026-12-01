import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Download,
  Eye,
  Gauge,
  History,
  Network,
  RefreshCw,
  Satellite,
  Zap,
} from 'lucide-react';
import { StarlinkSnapshot } from '../types/starlink';
import { formatDurationNs, formatOutageCause, formatSpeed, formatUptime, getStateTheme } from '../utils/format';
import { LiveChart } from './LiveChart';

interface OverviewPageProps {
  snapshot: StarlinkSnapshot;
  onNavigate: (tab: 'speedtest' | 'statistics' | 'obstructions' | 'alignment' | 'dish') => void;
}

function MiniSparkline({ data, color }: { data: number[]; color: string }) {
  const gradId = React.useId();
  const w = 160;
  const h = 36;
  const slice = data.slice(-36);
  const maxV = Math.max(...slice, 1);
  const pts = slice.map((v, i) => {
    const x = slice.length > 1 ? (i / (slice.length - 1)) * w : w;
    const y = h - 4 - (Math.max(0, v) / maxV) * (h - 8);
    return [x, y] as [number, number];
  });

  let line = '';
  if (pts.length > 0) {
    line = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const xc = (pts[i][0] + pts[i + 1][0]) / 2;
      const yc = (pts[i][1] + pts[i + 1][1]) / 2;
      line += ` Q ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${xc.toFixed(1)} ${yc.toFixed(1)}`;
    }
    const last = pts[pts.length - 1];
    line += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
  }
  const area = line ? `${line} L ${w} ${h} L 0 ${h} Z` : '';
  const tip = pts[pts.length - 1];

  return (
    <svg className="h-9 w-full overflow-visible" fill="none" viewBox={`0 0 ${w} ${h}`}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2={h} gradientUnits="userSpaceOnUse">
          <stop stopColor={color} stopOpacity="0.32" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {area && <path d={area} fill={`url(#${gradId})`} />}
      {line && <path d={line} stroke={color} strokeWidth="1.8" strokeLinecap="round" />}
      {tip && <circle cx={tip[0]} cy={tip[1]} r="2.8" fill={color} className="animate-pulse" />}
    </svg>
  );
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
  const dropSeries = snapshot.history.pingDropRate.map((d) => d * 100);

  const avgDl = dlSeries.length ? dlSeries.reduce((a, b) => a + b, 0) / dlSeries.length : 0;
  const peakDl = dlSeries.length ? Math.max(...dlSeries) : 0;
  const dlDelta = avgDl > 0.1 ? ((snapshot.downlinkBps / 1_000_000 - avgDl) / avgDl) * 100 : 0;

  const avgUl = ulSeries.length ? ulSeries.reduce((a, b) => a + b, 0) / ulSeries.length : 0;
  const peakUl = ulSeries.length ? Math.max(...ulSeries) : 0;
  const ulDelta = avgUl > 0.1 ? ((snapshot.uplinkBps / 1_000_000 - avgUl) / avgUl) * 100 : 0;

  const validPings = pingSeries.filter((p) => p > 0);
  const minPing = validPings.length ? Math.min(...validPings) : 0;
  const maxPing = validPings.length ? Math.max(...validPings) : 0;
  const avgPing = validPings.length ? validPings.reduce((a, b) => a + b, 0) / validPings.length : 0;
  const jitter =
    validPings.length > 1
      ? validPings.slice(1).reduce((s, v, i) => s + Math.abs(v - validPings[i]), 0) /
        (validPings.length - 1)
      : 0;

  const avgDrop = dropSeries.length ? dropSeries.reduce((a, b) => a + b, 0) / dropSeries.length : 0;

  // Radar azimuth vector
  const azRad = ((snapshot.alignment.boresightAzimuthDeg - 90) * Math.PI) / 180;
  const vecLen = Math.max(18, Math.min(62, (90 - snapshot.alignment.boresightElevationDeg) * 1.9 + 24));
  const vx = 80 + Math.cos(azRad) * vecLen;
  const vy = 80 + Math.sin(azRad) * vecLen;

  return (
    <div className="space-y-3">
      {/* 1. HERO STATUS BANNER */}
      <div className="orbital-card relative overflow-hidden p-4">
        <div className="pointer-events-none absolute -top-10 -left-10 h-52 w-52 rounded-full bg-[#4EE6AA]/10 blur-3xl" />
        <div className="pointer-events-none absolute -right-10 -bottom-10 h-52 w-52 rounded-full bg-[#38BDF8]/10 blur-3xl" />

        <div className="relative z-10 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div className="flex items-start gap-3">
            <div className="relative mt-0.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-[#162033] shadow-[0_0_20px_-4px_rgba(52,211,153,0.35)]">
                <Satellite className="h-5 w-5" style={{ color: theme.hex }} />
              </div>
              <span
                className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#0F1623] ${theme.dot}`}
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold tracking-tight text-[#EAF0FA]">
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
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${theme.badge}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${theme.dot} animate-pulse`} />
                  {snapshot.state === 'ONLINE' ? 'NOMINAL LINK' : theme.label}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#9AA8C0]">
                {snapshot.errorMessage ? (
                  snapshot.errorMessage
                ) : (
                  <>
                    Connected for{' '}
                    <span className="font-mono font-medium text-[#EAF0FA]">
                      {formatUptime(snapshot.uptimeSeconds)}
                    </span>{' '}
                    · Software{' '}
                    <span className="font-mono text-[#62718C]">
                      {snapshot.deviceInfo.softwareVersion}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <div className="flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.06] bg-[#162033]/70 px-2.5 font-mono text-[11px] text-[#EAF0FA]">
              <span className="h-2 w-2 rounded-full bg-[#4EE6AA]" />
              <span>
                {snapshot.usage
                  ? `${snapshot.usage.todayUptimePct.toFixed(2)}% uptime today`
                  : `SNR ${snapshot.isSnrAboveNoiseFloor ? 'Good' : 'Low'}`}
              </span>
            </div>
            <div className="flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.06] bg-[#162033]/70 px-2.5 font-mono text-[11px] text-[#EAF0FA]">
              <Zap className="h-3.5 w-3.5 text-[#FBBF24]" />
              <span>{snapshot.powerWatts > 0 ? `${snapshot.powerWatts.toFixed(1)} W` : '-- W'}</span>
            </div>
            <button
              onClick={() => onNavigate('dish')}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.06] bg-[#162033]/70 px-2.5 font-mono text-[11px] text-[#EAF0FA] transition hover:border-white/[0.14] hover:bg-[#162033]"
            >
              <Network className="h-3.5 w-3.5 text-[#8ED5FF]" />
              <span>{snapshot.ethSpeedMbps} Mbps Eth</span>
            </button>
            <button
              onClick={() => onNavigate('obstructions')}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.06] bg-[#162033]/70 px-2.5 font-mono text-[11px] text-[#EAF0FA] transition hover:border-white/[0.14] hover:bg-[#162033]"
            >
              <Eye className="h-3.5 w-3.5 text-[#38BDF8]" />
              <span>{obsPct}% obstructed</span>
            </button>
            <div className="mx-0.5 hidden h-4 w-px bg-white/[0.1] sm:block" />
            <button
              onClick={() => onNavigate('speedtest')}
              className="flex h-8 items-center gap-1.5 rounded-lg bg-[#8ED5FF] px-3 text-xs font-semibold text-[#00354A] shadow-md transition hover:bg-[#C4E7FF]"
            >
              <Gauge className="h-3.5 w-3.5" />
              <span>Run Speed Test</span>
            </button>
          </div>
        </div>

        {snapshot.alerts.length > 0 && (
          <div className="relative z-10 mt-3 flex flex-wrap gap-2">
            {snapshot.alerts.map((a) => (
              <span
                key={a.key}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#FBBF24]/30 bg-[#FBBF24]/10 px-2.5 py-1 font-mono text-[11px] text-[#FBBF24]"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                {a.label}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 2. FOUR PRIMARY KPI CARDS WITH REAL SPARKLINES */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="orbital-card-hover flex flex-col justify-between p-3.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-medium tracking-wider text-[#62718C] uppercase">
              DOWNLOAD
            </span>
            <span className="rounded bg-[#162033] px-1.5 py-0.5 font-mono text-[10px] text-[#4EE6AA]">
              {dlDelta >= 0 ? `+${dlDelta.toFixed(1)}%` : `${dlDelta.toFixed(1)}%`}
            </span>
          </div>
          <div className="my-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-[32px] leading-none font-semibold tracking-tight text-[#EAF0FA]">
              {dl.value}
            </span>
            <span className="font-mono text-xs font-medium text-[#8ED5FF]">{dl.unit}</span>
          </div>
          <MiniSparkline data={dlSeries} color="#38BDF8" />
          <div className="mt-1 flex items-center justify-between font-mono text-[11px]">
            <span className="text-[#9AA8C0]">vs 5 min avg</span>
            <span className="text-[#62718C]">
              Peak: <strong className="font-medium text-[#EAF0FA]">{peakDl.toFixed(1)} Mbps</strong>
            </span>
          </div>
        </div>

        <div className="orbital-card-hover flex flex-col justify-between p-3.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-medium tracking-wider text-[#62718C] uppercase">
              UPLOAD
            </span>
            <span className="rounded bg-[#162033] px-1.5 py-0.5 font-mono text-[10px] text-[#9AA8C0]">
              {ulDelta >= 0 ? `+${ulDelta.toFixed(1)}%` : `${ulDelta.toFixed(1)}%`}
            </span>
          </div>
          <div className="my-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-[32px] leading-none font-semibold tracking-tight text-[#EAF0FA]">
              {ul.value}
            </span>
            <span className="font-mono text-xs font-medium text-[#CEBDFF]">{ul.unit}</span>
          </div>
          <MiniSparkline data={ulSeries} color="#A78BFA" />
          <div className="mt-1 flex items-center justify-between font-mono text-[11px]">
            <span className="text-[#9AA8C0]">vs 5 min avg</span>
            <span className="text-[#62718C]">
              Peak: <strong className="font-medium text-[#EAF0FA]">{peakUl.toFixed(1)} Mbps</strong>
            </span>
          </div>
        </div>

        <div className="orbital-card-hover flex flex-col justify-between p-3.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-medium tracking-wider text-[#62718C] uppercase">
              LATENCY (POP)
            </span>
            <span className="flex items-center gap-1 rounded bg-[#22C990]/20 px-1.5 py-0.5 font-mono text-[10px] text-[#4EE6AA]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#4EE6AA]" />
              {jitter < 12 ? 'STABLE' : 'JITTER'}
            </span>
          </div>
          <div className="my-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-[32px] leading-none font-semibold tracking-tight text-[#EAF0FA]">
              {ping}
            </span>
            <span className="font-mono text-xs font-medium text-[#4EE6AA]">ms</span>
          </div>
          <MiniSparkline data={pingSeries} color="#34D399" />
          <div className="mt-1 flex items-center justify-between font-mono text-[11px]">
            <span className="text-[#62718C]">Min {Math.round(minPing)}ms</span>
            <span className="text-[#9AA8C0]">Avg {Math.round(avgPing)}ms</span>
            <span className="text-[#62718C]">Max {Math.round(maxPing)}ms</span>
          </div>
        </div>

        <div className="orbital-card-hover flex flex-col justify-between p-3.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-medium tracking-wider text-[#62718C] uppercase">
              PACKET DROP
            </span>
            <span className="rounded bg-[#162033] px-1.5 py-0.5 font-mono text-[10px] text-[#9AA8C0]">
              {avgDrop.toFixed(2)}% 5m
            </span>
          </div>
          <div className="my-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-[32px] leading-none font-semibold tracking-tight text-[#EAF0FA]">
              {(snapshot.popPingDropRate * 100).toFixed(2)}
            </span>
            <span className="font-mono text-xs font-medium text-[#FB7185]">%</span>
          </div>
          <MiniSparkline data={dropSeries} color="#FB7185" />
          <div className="mt-1 flex items-center justify-between font-mono text-[11px]">
            <span className="text-[#4EE6AA]">
              {snapshot.popPingDropRate === 0 ? '0% live loss' : 'Loss detected'}
            </span>
            <span className="text-[#62718C]">QoS: Live</span>
          </div>
        </div>
      </div>

      {/* 3. MIDDLE CHARTS ROW */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="orbital-card p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-[#EAF0FA]">Throughput (Mbps)</span>
              <div className="flex items-center gap-2.5 font-mono text-[11px] text-[#9AA8C0]">
                <span className="flex items-center gap-1">
                  <span className="h-1 w-2.5 rounded-sm bg-[#38BDF8]" /> Down
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-1 w-2.5 rounded-sm bg-[#CEBDFF]" /> Up
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded bg-[#162033] px-2 py-0.5 font-mono text-[11px] text-[#9AA8C0]">
                Avg {avgDl.toFixed(1)} · Peak {peakDl.toFixed(1)}
              </span>
              <button
                onClick={() => onNavigate('statistics')}
                className="font-mono text-[11px] text-[#8ED5FF] hover:underline"
              >
                Details →
              </button>
            </div>
          </div>
          <LiveChart
            data={dlSeries}
            secondaryData={ulSeries}
            color="#38BDF8"
            secondaryColor="#CEBDFF"
            secondaryDashed
            height={175}
            unit="Mbps"
            label="↓"
            secondaryLabel="↑"
          />
        </div>

        <div className="orbital-card p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[#EAF0FA]">Ping Latency to POP</span>
              <span className="flex items-center gap-1 rounded bg-[#22C990]/20 px-1.5 py-0.5 font-mono text-[10px] text-[#4EE6AA]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#4EE6AA]" />
                ICMP 1s
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
              <span className="rounded bg-[#162033] px-1.5 py-0.5 text-[#62718C]">
                Min <strong className="text-[#EAF0FA]">{Math.round(minPing)}ms</strong>
              </span>
              <span className="rounded bg-[#162033] px-1.5 py-0.5 text-[#4EE6AA]">
                Avg <strong className="text-[#EAF0FA]">{Math.round(avgPing)}ms</strong>
              </span>
              <span className="rounded bg-[#162033] px-1.5 py-0.5 text-[#62718C]">
                Max <strong className="text-[#EAF0FA]">{Math.round(maxPing)}ms</strong>
              </span>
              <span className="rounded bg-[#162033] px-1.5 py-0.5 text-[#8ED5FF]">
                Jitter <strong className="text-[#EAF0FA]">{jitter.toFixed(1)}ms</strong>
              </span>
            </div>
          </div>
          <LiveChart
            data={pingSeries}
            color="#4EE6AA"
            height={175}
            unit="ms"
            label="Ping"
          />
        </div>
      </div>

      {/* 4. BOTTOM ROW: TELEMETRY TIMELINE (7 COLS) + SKY VIEW & ORIENTATION (5 COLS) */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Telemetry & Satellite Handover Events */}
        <div className="orbital-card flex flex-col justify-between p-4 lg:col-span-7">
          <div>
            <div className="flex items-center justify-between pb-2.5">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#8ED5FF]" />
                <span className="text-sm font-semibold text-[#EAF0FA]">
                  Telemetry &amp; Satellite Handover Events
                </span>
                <span className="flex items-center gap-1 rounded-full bg-[#162033] px-2 py-0.5 font-mono text-[10px] text-[#4EE6AA]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#4EE6AA] animate-pulse" />
                  Live Stream
                </span>
              </div>
              {snapshot.history.outages.length > 0 && window.starlinkAPI.exportCsv && (
                <button
                  onClick={async () => {
                    const rows = [
                      'Time,Cause,Duration_ms,Satellite_Switch',
                      ...snapshot.history.outages.map(
                        (o) =>
                          `${o.startTimeMs && o.startTimeMs > 0 ? new Date(o.startTimeMs).toISOString() : ''},${formatOutageCause(o.cause)},${Math.round(o.durationNs / 1_000_000)},${o.didSwitch}`
                      ),
                    ].join('\n');
                    await window.starlinkAPI.exportCsv!(`starlink-events-${Date.now()}.csv`, rows);
                  }}
                  className="flex items-center gap-1 rounded bg-[#162033] px-2 py-1 font-mono text-[11px] text-[#9AA8C0] transition hover:text-[#EAF0FA]"
                >
                  <Download className="h-3 w-3" /> Export Log
                </button>
              )}
            </div>

            {snapshot.history.outages.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-lg border border-white/[0.04] bg-[#0A0F18] p-4 text-xs text-[#9AA8C0]">
                <CheckCircle2 className="h-4 w-4 text-[#4EE6AA]" />
                <span>No signal drops or beam handover anomalies in the last 15 minutes.</span>
              </div>
            ) : (
              <div className="relative mt-1 space-y-2">
                <div className="absolute top-3 bottom-3 left-3.5 w-px bg-white/[0.08]" />
                {snapshot.history.outages.slice(0, 4).map((o, idx) => {
                  const isSwitch = o.didSwitch;
                  const accent = isSwitch ? '#8ED5FF' : '#FBBF24';
                  return (
                    <div key={idx} className="relative z-10 flex items-start gap-3">
                      <div
                        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                        style={{ backgroundColor: `${accent}24`, color: accent }}
                      >
                        {isSwitch ? (
                          <RefreshCw className="h-3.5 w-3.5" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        )}
                      </div>
                      <div className="flex-1 rounded-lg border border-white/[0.04] bg-[#162033]/55 px-3 py-2 transition hover:bg-[#162033]">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-semibold" style={{ color: accent }}>
                            {formatOutageCause(o.cause)}
                          </span>
                          <span className="font-mono text-[10px] text-[#62718C]">
                            {o.startTimeMs && o.startTimeMs > 0
                              ? new Date(o.startTimeMs).toLocaleTimeString()
                              : '--:--:--'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#9AA8C0]">
                          {isSwitch ? 'Satellite beam handover event' : 'Brief RF / sky link interruption'} ·
                          Duration{' '}
                          <span className="font-mono font-medium text-[#EAF0FA]">
                            {formatDurationNs(o.durationNs)}
                          </span>
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-white/[0.05] pt-2.5 font-mono text-[11px] text-[#62718C]">
            <span>{snapshot.history.outages.length} recent events buffered</span>
            <button
              onClick={() => onNavigate('statistics')}
              className="text-[#8ED5FF] hover:underline"
            >
              View full diagnostics log →
            </button>
          </div>
        </div>

        {/* Sky View & Orientation */}
        <div className="orbital-card flex flex-col justify-between p-4 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between pb-2.5">
              <div className="flex items-center gap-2">
                <Compass className="h-4 w-4 text-[#8ED5FF]" />
                <span className="text-sm font-semibold text-[#EAF0FA]">Sky View &amp; Orientation</span>
              </div>
              <span className="rounded bg-[#162033] px-2 py-0.5 font-mono text-[10px] text-[#4EE6AA]">
                {snapshot.gps.valid ? 'GPS LOCK: 3D' : 'GPS ACQUIRING'}
              </span>
            </div>

            <div className="mt-1 flex flex-col items-center gap-4 sm:flex-row">
              {/* Mini Polar Radar Plot */}
              <div className="relative flex h-40 w-40 shrink-0 items-center justify-center">
                <svg className="h-full w-full" viewBox="0 0 160 160">
                  <circle cx="80" cy="80" r="74" fill="#0A0F18" />
                  <circle cx="80" cy="80" r="22" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
                  <circle cx="80" cy="80" r="44" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
                  <circle cx="80" cy="80" r="66" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
                  <line x1="80" y1="6" x2="80" y2="154" stroke="rgba(255,255,255,0.06)" />
                  <line x1="6" y1="80" x2="154" y2="80" stroke="rgba(255,255,255,0.06)" />
                  <text x="80" y="16" textAnchor="middle" className="fill-[#8ED5FF] font-mono text-[9px] font-bold">N</text>
                  <text x="148" y="83" textAnchor="middle" className="fill-[#62718C] font-mono text-[8px]">E</text>
                  <text x="80" y="152" textAnchor="middle" className="fill-[#62718C] font-mono text-[8px]">S</text>
                  <text x="14" y="83" textAnchor="middle" className="fill-[#62718C] font-mono text-[8px]">W</text>
                  <line x1="80" y1="80" x2={vx} y2={vy} stroke="#4EE6AA" strokeWidth="2.5" strokeLinecap="round" />
                  <circle cx={vx} cy={vy} r="8" fill="#4EE6AA" fillOpacity="0.22" />
                  <circle cx={vx} cy={vy} r="3.8" fill="#4EE6AA" className="animate-pulse" />
                  <circle cx="80" cy="80" r="3.5" fill="#EAF0FA" />
                </svg>
                <span className="absolute right-1 bottom-1 font-mono text-[10px] text-[#4EE6AA]">
                  {snapshot.alignment.boresightAzimuthDeg.toFixed(0)}°
                </span>
              </div>

              {/* Orientation Rows */}
              <div className="w-full space-y-1.5 text-xs">
                <div className="flex items-center justify-between rounded-lg bg-[#162033]/80 px-2.5 py-2">
                  <span className="text-[#62718C]">Obstruction</span>
                  <span className="font-mono font-medium text-[#4EE6AA]">{obsPct}%</span>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-[#162033]/80 px-2.5 py-2">
                  <span className="text-[#62718C]">GPS Tracking</span>
                  <span className="font-mono font-medium text-[#EAF0FA]">{snapshot.gps.sats} Sats</span>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-[#162033]/80 px-2.5 py-2">
                  <span className="text-[#62718C]">Antenna Tilt</span>
                  <span className="font-mono font-medium text-[#8ED5FF]">
                    {snapshot.alignment.tiltAngleDeg.toFixed(1)}° El · {snapshot.alignment.boresightAzimuthDeg.toFixed(1)}° Az
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-[#162033]/80 px-2.5 py-2">
                  <span className="text-[#62718C]">Actuators</span>
                  <span className="flex items-center gap-1 font-mono text-[11px] text-[#4EE6AA]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {snapshot.alignment.hasActuators ? 'Motorized' : 'Fixed / Idle'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-white/[0.05] pt-2.5 font-mono text-[11px] text-[#62718C]">
            <span>Uncertainty: ±{snapshot.alignment.attitudeUncertaintyDeg.toFixed(2)}°</span>
            <button
              onClick={() => onNavigate('alignment')}
              className="flex items-center gap-1 text-[#8ED5FF] hover:underline"
            >
              <span>Alignment details</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

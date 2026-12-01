import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { StarlinkSnapshot } from '../types/starlink';
import { formatDurationNs, formatOutageCause } from '../utils/format';
import { LiveChart } from './LiveChart';

interface StatisticsPageProps {
  snapshot: StarlinkSnapshot;
}

function summarize(values: number[]): { min: number; avg: number; max: number } {
  if (values.length === 0) return { min: 0, avg: 0, max: 0 };
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  return { min, avg: sum / values.length, max };
}

export const StatisticsPage: React.FC<StatisticsPageProps> = ({ snapshot }) => {
  const [exportNote, setExportNote] = useState<string | null>(null);
  const dlMbps = snapshot.history.downlinkBps.map((b) => b / 1_000_000);
  const ulMbps = snapshot.history.uplinkBps.map((b) => b / 1_000_000);
  const ping = snapshot.history.pingLatencyMs;
  const dropPct = snapshot.history.pingDropRate.map((d) => d * 100);
  const power = snapshot.history.powerWatts;

  const dlStat = summarize(dlMbps);
  const ulStat = summarize(ulMbps);
  const pingStat = summarize(ping);
  const powerStat = summarize(power);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#EAF0FA]">Network Statistics</h1>
        <p className="text-xs text-[#9AA8C0]">Real-time telemetry from dish ring buffer (last ~5 minutes)</p>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="orbital-card p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#EAF0FA]">Downlink Throughput (Mbps)</h2>
            <span className="font-mono text-[11px] text-[#62718C]">
              Avg {dlStat.avg.toFixed(1)} · Peak {dlStat.max.toFixed(1)} Mbps
            </span>
          </div>
          <LiveChart data={dlMbps} color="#38BDF8" unit="Mbps" label="Down" height={165} />
        </div>

        <div className="orbital-card p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#EAF0FA]">Uplink Throughput (Mbps)</h2>
            <span className="font-mono text-[11px] text-[#62718C]">
              Avg {ulStat.avg.toFixed(1)} · Peak {ulStat.max.toFixed(1)} Mbps
            </span>
          </div>
          <LiveChart data={ulMbps} color="#CEBDFF" unit="Mbps" label="Up" height={165} />
        </div>

        <div className="orbital-card p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#EAF0FA]">POP Ping Latency (ms)</h2>
            <span className="font-mono text-[11px] text-[#62718C]">
              Min {pingStat.min.toFixed(0)} · Avg {pingStat.avg.toFixed(0)} · Max {pingStat.max.toFixed(0)} ms
            </span>
          </div>
          <LiveChart data={ping} color="#4EE6AA" unit="ms" label="Ping" height={165} />
        </div>

        <div className="orbital-card p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#EAF0FA]">Ping Drop Rate (%)</h2>
            <span className="font-mono text-[11px] text-[#4EE6AA]">0% is ideal</span>
          </div>
          <LiveChart data={dropPct} color="#FB7185" unit="%" label="Drop" maxOverride={100} height={165} />
        </div>

        <div className="orbital-card p-4 lg:col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#EAF0FA]">Dish Power Consumption (Watts)</h2>
            <span className="font-mono text-[11px] text-[#62718C]">
              Min {powerStat.min.toFixed(1)} W · Avg {powerStat.avg.toFixed(1)} W · Peak {powerStat.max.toFixed(1)} W
            </span>
          </div>
          <LiveChart data={power} color="#FBBF24" unit="W" label="Power" height={155} />
        </div>
      </div>

      <div className="orbital-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#EAF0FA]">Outage Log</h2>
          <div className="flex items-center gap-2">
            {exportNote && <span className="font-mono text-xs text-[#4EE6AA]">{exportNote}</span>}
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
                  const res = await window.starlinkAPI.exportCsv!(`starlink-outages-${Date.now()}.csv`, rows);
                  if (res.ok) setExportNote('Saved to Downloads');
                }}
                className="flex items-center gap-1.5 rounded-lg border border-white/[0.06] bg-[#162033] px-2.5 py-1 font-mono text-[11px] text-[#EAF0FA] transition hover:border-white/[0.14]"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
            )}
          </div>
        </div>
        {snapshot.history.outages.length === 0 ? (
          <p className="text-xs text-[#62718C]">No outages in the current window.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] font-mono text-[11px] text-[#62718C]">
                  <th className="pb-2 font-medium">Time</th>
                  <th className="pb-2 font-medium">Cause</th>
                  <th className="pb-2 font-medium">Duration</th>
                  <th className="pb-2 font-medium">Satellite Switch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {snapshot.history.outages.map((o, idx) => (
                  <tr key={idx} className="text-[#9AA8C0] transition hover:bg-[#162033]/50">
                    <td className="py-2 font-mono text-[#62718C]">
                      {o.startTimeMs && o.startTimeMs > 0 ? new Date(o.startTimeMs).toLocaleTimeString() : '--'}
                    </td>
                    <td className="py-2 font-medium text-[#EAF0FA]">{formatOutageCause(o.cause)}</td>
                    <td className="py-2 font-mono">{formatDurationNs(o.durationNs)}</td>
                    <td className="py-2 font-mono text-[#8ED5FF]">{o.didSwitch ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

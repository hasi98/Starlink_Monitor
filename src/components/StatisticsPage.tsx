import React from 'react';
import { StarlinkSnapshot } from '../types/starlink';
import { formatDurationNs } from '../utils/format';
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
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-white">Network Statistics</h1>
        <p className="text-sm text-slate-400">Real-time telemetry from dish ring buffer (last ~5 minutes)</p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Downlink Throughput (Mbps)</h2>
            <span className="text-xs text-slate-400">
              Avg {dlStat.avg.toFixed(1)} • Peak {dlStat.max.toFixed(1)} Mbps
            </span>
          </div>
          <LiveChart data={dlMbps} color="#38bdf8" unit="Mbps" label="Down" height={160} />
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Uplink Throughput (Mbps)</h2>
            <span className="text-xs text-slate-400">
              Avg {ulStat.avg.toFixed(1)} • Peak {ulStat.max.toFixed(1)} Mbps
            </span>
          </div>
          <LiveChart data={ulMbps} color="#a855f7" unit="Mbps" label="Up" height={160} />
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">POP Ping Latency (ms)</h2>
            <span className="text-xs text-slate-400">
              Min {pingStat.min.toFixed(0)} • Avg {pingStat.avg.toFixed(0)} • Max {pingStat.max.toFixed(0)} ms
            </span>
          </div>
          <LiveChart data={ping} color="#34d399" unit="ms" label="Ping" height={160} />
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Ping Drop Rate (%)</h2>
            <span className="text-xs text-slate-400">0% is ideal</span>
          </div>
          <LiveChart data={dropPct} color="#fb7185" unit="%" label="Drop" maxOverride={100} height={160} />
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Dish Power Consumption (Watts)</h2>
            <span className="text-xs text-slate-400">
              Min {powerStat.min.toFixed(1)} W • Avg {powerStat.avg.toFixed(1)} W • Peak {powerStat.max.toFixed(1)} W
            </span>
          </div>
          <LiveChart data={power} color="#fbbf24" unit="W" label="Power" height={150} />
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
        <h2 className="mb-3 text-sm font-semibold text-white">Outage Log</h2>
        {snapshot.history.outages.length === 0 ? (
          <p className="text-sm text-slate-400">No outages in the current window.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2 font-medium">Cause</th>
                  <th className="pb-2 font-medium">Duration</th>
                  <th className="pb-2 font-medium">Satellite Switch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {snapshot.history.outages.map((o, idx) => (
                  <tr key={idx} className="text-slate-300">
                    <td className="py-2.5 font-mono text-slate-100">{o.cause}</td>
                    <td className="py-2.5 font-mono">{formatDurationNs(o.durationNs)}</td>
                    <td className="py-2.5">{o.didSwitch ? 'Yes' : 'No'}</td>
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

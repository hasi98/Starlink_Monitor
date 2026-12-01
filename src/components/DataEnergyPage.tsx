import React, { useState } from 'react';
import { BatteryCharging, Download, Info, RotateCcw, Zap } from 'lucide-react';
import { AppSettings, StarlinkSnapshot } from '../types/starlink';
import { formatBytes, formatSpeed } from '../utils/format';

interface DataEnergyPageProps {
  snapshot: StarlinkSnapshot;
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
}

export const DataEnergyPage: React.FC<DataEnergyPageProps> = ({
  snapshot,
  settings,
  onUpdateSettings,
}) => {
  const [exportNote, setExportNote] = useState<string | null>(null);
  const usage = snapshot.usage;

  const todayTotalBytes = (usage?.todayDownBytes ?? 0) + (usage?.todayUpBytes ?? 0);
  const monthTotalBytes = (usage?.monthDownBytes ?? 0) + (usage?.monthUpBytes ?? 0);
  const monthTotalGb = monthTotalBytes / (1024 * 1024 * 1024);

  const capGb = settings.monthlyDataCapGb ?? 0;
  const capPct = capGb > 0 ? Math.min(100, (monthTotalGb / capGb) * 100) : 0;

  const rate = settings.electricityRate ?? 0;
  const curr = settings.currencySymbol || '$';
  const todayCost = (usage?.todayKwh ?? 0) * rate;
  const monthCost = (usage?.monthKwh ?? 0) * rate;

  const batteryWh = settings.batteryCapacityWh ?? 0;
  const currentWatts = snapshot.powerWatts > 0 ? snapshot.powerWatts : 35;
  const batteryHours = batteryWh > 0 ? batteryWh / currentWatts : 0;

  const peakDl = formatSpeed(usage?.peakDownBps ?? 0);
  const peakUl = formatSpeed(usage?.peakUpBps ?? 0);

  const handleExport = async () => {
    if (!usage?.dailyHistory?.length || !window.starlinkAPI.exportCsv) return;
    const rows = [
      'Date,Download_GB,Upload_GB,Total_GB,Energy_kWh',
      ...usage.dailyHistory.map((d) => {
        const dGb = d.downBytes / (1024 * 1024 * 1024);
        const uGb = d.upBytes / (1024 * 1024 * 1024);
        return `${d.date},${dGb.toFixed(3)},${uGb.toFixed(3)},${(dGb + uGb).toFixed(3)},${d.kwh.toFixed(4)}`;
      }),
    ].join('\n');
    const res = await window.starlinkAPI.exportCsv(`starlink-usage-${Date.now()}.csv`, rows);
    if (res.ok) setExportNote('Saved to Downloads');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#EAF0FA]">Data Usage &amp; Power Energy</h1>
          <p className="text-xs text-[#9AA8C0]">
            Network-wide Starlink bandwidth consumption, kWh energy, and cost estimates
          </p>
        </div>

        <div className="flex items-center gap-2">
          {exportNote && <span className="font-mono text-xs text-[#4EE6AA]">{exportNote}</span>}
          {usage && usage.dailyHistory.length > 0 && window.starlinkAPI.exportCsv && (
            <button
              onClick={() => void handleExport()}
              className="flex items-center gap-1.5 rounded-lg border border-white/[0.06] bg-[#0F1623] px-3 py-2 font-mono text-xs text-[#EAF0FA] transition hover:border-white/[0.14] hover:bg-[#162033]"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          )}
        </div>
      </div>

      {/* Explicit Calculation Notice */}
      <div className="rounded-xl border border-[#38BDF8]/25 bg-[#38BDF8]/8 p-3.5 text-xs text-[#EAF0FA]">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#8ED5FF]" />
          <div className="space-y-1">
            <div className="font-semibold text-[#8ED5FF]">How Data &amp; Energy Are Calculated</div>
            <p className="leading-relaxed text-[#9AA8C0]">
              • <strong className="text-[#EAF0FA]">Data (GB):</strong> Integrated from your Starlink dish&apos;s live WAN throughput (
              <code className="text-[#8ED5FF]">192.168.100.1:9200</code>) every second—includes{' '}
              <strong className="text-[#EAF0FA]">all devices</strong> on your network.
              <br />
              • <strong className="text-[#EAF0FA]">Energy (kWh):</strong> Integrated from live dish power draw (Watts ÷ 1000 × hours).
              <br />
              • <strong className="text-[#EAF0FA]">Background Tracking Only:</strong> Recorded while Starlink Monitor is running (window or system tray).
            </p>
          </div>
        </div>
      </div>

      {/* Session / Today / Month Cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {[
          {
            scope: 'session' as const,
            title: 'THIS SESSION',
            down: usage?.sessionDownBytes ?? 0,
            up: usage?.sessionUpBytes ?? 0,
            total: (usage?.sessionDownBytes ?? 0) + (usage?.sessionUpBytes ?? 0),
            kwh: usage?.sessionKwh ?? 0,
          },
          {
            scope: 'today' as const,
            title: 'TODAY',
            down: usage?.todayDownBytes ?? 0,
            up: usage?.todayUpBytes ?? 0,
            total: todayTotalBytes,
            kwh: usage?.todayKwh ?? 0,
          },
          {
            scope: 'month' as const,
            title: 'THIS MONTH',
            down: usage?.monthDownBytes ?? 0,
            up: usage?.monthUpBytes ?? 0,
            total: monthTotalBytes,
            kwh: usage?.monthKwh ?? 0,
          },
        ].map((card) => (
          <div key={card.scope} className="orbital-card-hover p-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-medium tracking-wider text-[#62718C]">{card.title}</span>
              {window.starlinkAPI.resetUsage && (
                <button
                  onClick={() => void window.starlinkAPI.resetUsage!(card.scope)}
                  title={`Reset ${card.title.toLowerCase()}`}
                  className="flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] text-[#62718C] hover:bg-[#162033] hover:text-[#EAF0FA]"
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
              )}
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold text-[#EAF0FA]">{formatBytes(card.total)}</div>
            <div className="mt-2 flex justify-between font-mono text-xs">
              <span className="text-[#8ED5FF]">↓ {formatBytes(card.down)}</span>
              <span className="text-[#CEBDFF]">↑ {formatBytes(card.up)}</span>
            </div>
            <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.06] pt-2 text-xs">
              <span className="flex items-center gap-1 font-mono text-[#FBBF24]">
                <Zap className="h-3.5 w-3.5" /> {card.kwh.toFixed(3)} kWh
              </span>
              {card.scope === 'today' && usage ? (
                <span className="font-mono text-[#4EE6AA]">{usage.todayUptimePct.toFixed(2)}% up</span>
              ) : rate > 0 ? (
                <span className="font-mono text-[#EAF0FA]">
                  {curr}
                  {(card.kwh * rate).toFixed(2)}
                </span>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      {/* Peak Speeds + Monthly Data Cap */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="orbital-card p-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#EAF0FA]">Monthly Data Cap Tracker</h2>
              <p className="text-xs text-[#9AA8C0]">Optional limit for Roam / Priority plans (0 = unlimited)</p>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                value={capGb}
                onChange={(e) => void onUpdateSettings({ monthlyDataCapGb: Math.max(0, Number(e.target.value)) })}
                className="orbital-input w-20 px-2.5 py-1 text-right text-xs"
              />
              <span className="font-mono text-xs text-[#62718C]">GB</span>
            </div>
          </div>

          {capGb > 0 ? (
            <div className="mt-4">
              <div className="mb-1.5 flex justify-between font-mono text-xs">
                <span className="text-[#EAF0FA]">
                  {monthTotalGb.toFixed(2)} GB / {capGb} GB
                </span>
                <span className="text-[#8ED5FF]">{capPct.toFixed(1)}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#162033]">
                <div
                  className={`h-full rounded-full ${
                    capPct > 90 ? 'bg-[#FB7185]' : capPct > 75 ? 'bg-[#FBBF24]' : 'bg-[#38BDF8]'
                  }`}
                  style={{ width: `${capPct}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="mt-4 flex items-center justify-between rounded-lg border border-white/[0.05] bg-[#162033]/65 px-3.5 py-2.5 text-xs">
              <span className="text-[#9AA8C0]">Peak Observed Speeds (This Month)</span>
              <div className="flex gap-3 font-mono">
                <span className="text-[#8ED5FF]">↓ {peakDl.value} {peakDl.unit}</span>
                <span className="text-[#CEBDFF]">↑ {peakUl.value} {peakUl.unit}</span>
              </div>
            </div>
          )}
        </div>

        {/* Electricity Cost & Battery Runtime */}
        <div className="orbital-card space-y-3 p-4">
          <div>
            <h2 className="text-sm font-semibold text-[#EAF0FA]">Electricity Cost &amp; UPS Runtime</h2>
            <p className="font-mono text-xs text-[#9AA8C0]">Live dish draw: {currentWatts.toFixed(1)} W</p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-white/[0.05] bg-[#162033]/55 p-3">
              <div className="text-[#9AA8C0]">Rate per kWh</div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  type="text"
                  maxLength={4}
                  value={curr}
                  onChange={(e) => void onUpdateSettings({ currencySymbol: e.target.value })}
                  className="orbital-input w-10 px-2 py-1 text-center text-xs"
                />
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={rate}
                  onChange={(e) => void onUpdateSettings({ electricityRate: Math.max(0, Number(e.target.value)) })}
                  className="orbital-input w-20 px-2 py-1 text-right text-xs"
                />
              </div>
              {rate > 0 && (
                <div className="mt-2 font-mono text-[11px] text-[#FBBF24]">
                  Today: {curr}{todayCost.toFixed(2)} · Month: {curr}{monthCost.toFixed(2)}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-white/[0.05] bg-[#162033]/55 p-3">
              <div className="flex items-center gap-1 text-[#9AA8C0]">
                <BatteryCharging className="h-3.5 w-3.5 text-[#4EE6AA]" />
                <span>Battery / UPS (Wh)</span>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={batteryWh}
                  onChange={(e) => void onUpdateSettings({ batteryCapacityWh: Math.max(0, Number(e.target.value)) })}
                  className="orbital-input w-24 px-2 py-1 text-right text-xs"
                  placeholder="e.g. 500"
                />
                <span className="font-mono text-[#62718C]">Wh</span>
              </div>
              {batteryWh > 0 && (
                <div className="mt-2 font-mono text-[11px] text-[#4EE6AA]">
                  Est. {batteryHours.toFixed(1)} hrs @ {currentWatts.toFixed(0)}W
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 30-Day Daily History */}
      <div className="orbital-card p-4">
        <h2 className="mb-3 text-sm font-semibold text-[#EAF0FA]">Daily History (Last 30 Days)</h2>
        {!usage?.dailyHistory?.length ? (
          <p className="text-xs text-[#62718C]">Collecting daily usage data...</p>
        ) : (
          <div className="max-h-56 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] font-mono text-[11px] text-[#62718C]">
                  <th className="pb-2 font-medium">Date</th>
                  <th className="pb-2 font-medium">Download</th>
                  <th className="pb-2 font-medium">Upload</th>
                  <th className="pb-2 font-medium">Total</th>
                  <th className="pb-2 font-medium">Energy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {[...usage.dailyHistory].reverse().map((d) => (
                  <tr key={d.date} className="text-[#9AA8C0] transition hover:bg-[#162033]/50">
                    <td className="py-2 font-mono text-[#EAF0FA]">{d.date}</td>
                    <td className="py-2 font-mono text-[#8ED5FF]">{formatBytes(d.downBytes)}</td>
                    <td className="py-2 font-mono text-[#CEBDFF]">{formatBytes(d.upBytes)}</td>
                    <td className="py-2 font-mono text-[#EAF0FA]">{formatBytes(d.downBytes + d.upBytes)}</td>
                    <td className="py-2 font-mono text-[#FBBF24]">{d.kwh.toFixed(3)} kWh</td>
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

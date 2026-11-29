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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Data Usage & Power Energy</h1>
          <p className="text-sm text-slate-400">
            Network-wide Starlink bandwidth consumption, kWh energy, and cost estimates
          </p>
        </div>

        <div className="flex items-center gap-2">
          {exportNote && <span className="text-xs text-emerald-300">{exportNote}</span>}
          {usage && usage.dailyHistory.length > 0 && window.starlinkAPI.exportCsv && (
            <button
              onClick={() => void handleExport()}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          )}
        </div>
      </div>

      {/* Explicit Calculation Notice */}
      <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4 text-xs text-slate-200">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
          <div className="space-y-1">
            <div className="font-semibold text-sky-300">How Data & Energy Are Calculated</div>
            <p className="text-slate-300 leading-relaxed">
              • <strong>Data (GB):</strong> Calculated by integrating your Starlink dish&apos;s live WAN throughput
              (<code className="text-sky-200">192.168.100.1:9200</code>) every second—this includes{' '}
              <strong>all devices</strong> connected to your Starlink network, not just this PC.
              <br />
              • <strong>Energy (kWh):</strong> Calculated from the dish&apos;s live power draw (Watts ÷ 1000 × hours).
              <br />
              • <strong>Background Tracking Only:</strong> Usage and kWh are{' '}
              <strong>only recorded while Starlink Monitor is running</strong> (open or minimized to the system tray).
              Traffic or power used while your PC is off or the app is closed cannot be counted.
            </p>
          </div>
        </div>
      </div>

      {/* Session / Today / Month Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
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
          <div key={card.scope} className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-400">{card.title}</span>
              {window.starlinkAPI.resetUsage && (
                <button
                  onClick={() => void window.starlinkAPI.resetUsage!(card.scope)}
                  title={`Reset ${card.title.toLowerCase()}`}
                  className="flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
              )}
            </div>
            <div className="mt-2 text-2xl font-bold text-white">{formatBytes(card.total)}</div>
            <div className="mt-2 flex justify-between text-xs font-mono">
              <span className="text-sky-300">↓ {formatBytes(card.down)}</span>
              <span className="text-violet-300">↑ {formatBytes(card.up)}</span>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-slate-800/70 pt-2 text-xs">
              <span className="flex items-center gap-1 text-amber-300 font-mono">
                <Zap className="h-3.5 w-3.5" /> {card.kwh.toFixed(3)} kWh
              </span>
              {card.scope === 'today' && usage ? (
                <span className="font-mono text-emerald-300">{usage.todayUptimePct.toFixed(2)}% up</span>
              ) : rate > 0 ? (
                <span className="font-mono text-slate-300">
                  {curr}
                  {(card.kwh * rate).toFixed(2)}
                </span>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      {/* Peak Speeds + Monthly Data Cap */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Monthly Data Cap Tracker</h2>
              <p className="text-xs text-slate-400">Optional limit for Roam / Priority plans (0 = unlimited)</p>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                value={capGb}
                onChange={(e) => void onUpdateSettings({ monthlyDataCapGb: Math.max(0, Number(e.target.value)) })}
                className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-right text-xs text-white"
              />
              <span className="text-xs text-slate-400">GB</span>
            </div>
          </div>

          {capGb > 0 ? (
            <div className="mt-4">
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="text-slate-300">
                  {monthTotalGb.toFixed(2)} GB / {capGb} GB
                </span>
                <span className="font-mono text-sky-300">{capPct.toFixed(1)}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full ${
                    capPct > 90 ? 'bg-rose-500' : capPct > 75 ? 'bg-amber-400' : 'bg-sky-400'
                  }`}
                  style={{ width: `${capPct}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-900/60 px-3.5 py-2.5 text-xs">
              <span className="text-slate-400">Peak Observed Speeds (This Month)</span>
              <div className="flex gap-3 font-mono">
                <span className="text-sky-300">↓ {peakDl.value} {peakDl.unit}</span>
                <span className="text-violet-300">↑ {peakUl.value} {peakUl.unit}</span>
              </div>
            </div>
          )}
        </div>

        {/* Electricity Cost & Battery Runtime */}
        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Electricity Cost & UPS Runtime</h2>
              <p className="text-xs text-slate-400">Live dish draw: {currentWatts.toFixed(1)} W</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-slate-900/60 p-3">
              <div className="text-slate-400">Rate per kWh</div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  type="text"
                  maxLength={4}
                  value={curr}
                  onChange={(e) => void onUpdateSettings({ currencySymbol: e.target.value })}
                  className="w-10 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-center text-white"
                />
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={rate}
                  onChange={(e) => void onUpdateSettings({ electricityRate: Math.max(0, Number(e.target.value)) })}
                  className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-right text-white"
                />
              </div>
              {rate > 0 && (
                <div className="mt-2 text-amber-300 font-mono">
                  Today: {curr}{todayCost.toFixed(2)} • Month: {curr}{monthCost.toFixed(2)}
                </div>
              )}
            </div>

            <div className="rounded-xl bg-slate-900/60 p-3">
              <div className="flex items-center gap-1 text-slate-400">
                <BatteryCharging className="h-3.5 w-3.5 text-emerald-400" />
                <span>Battery / UPS (Wh)</span>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={batteryWh}
                  onChange={(e) => void onUpdateSettings({ batteryCapacityWh: Math.max(0, Number(e.target.value)) })}
                  className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-right text-white"
                  placeholder="e.g. 500"
                />
                <span className="text-slate-400">Wh</span>
              </div>
              {batteryWh > 0 && (
                <div className="mt-2 text-emerald-300 font-mono">
                  Est. {batteryHours.toFixed(1)} hrs @ {currentWatts.toFixed(0)}W
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 30-Day Daily History */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
        <h2 className="mb-3 text-sm font-semibold text-white">Daily History (Last 30 Days)</h2>
        {!usage?.dailyHistory?.length ? (
          <p className="text-sm text-slate-400">Collecting daily usage data...</p>
        ) : (
          <div className="max-h-56 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2 font-medium">Date</th>
                  <th className="pb-2 font-medium">Download</th>
                  <th className="pb-2 font-medium">Upload</th>
                  <th className="pb-2 font-medium">Total</th>
                  <th className="pb-2 font-medium">Energy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {[...usage.dailyHistory].reverse().map((d) => (
                  <tr key={d.date} className="text-slate-300">
                    <td className="py-2 font-mono">{d.date}</td>
                    <td className="py-2 font-mono text-sky-300">{formatBytes(d.downBytes)}</td>
                    <td className="py-2 font-mono text-violet-300">{formatBytes(d.upBytes)}</td>
                    <td className="py-2 font-mono text-white">{formatBytes(d.downBytes + d.upBytes)}</td>
                    <td className="py-2 font-mono text-amber-300">{d.kwh.toFixed(3)} kWh</td>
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

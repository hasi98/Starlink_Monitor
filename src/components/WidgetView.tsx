import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Maximize2, Minimize2, ExternalLink, X } from 'lucide-react';
import { StarlinkSnapshot } from '../types/starlink';
import { formatSpeed, formatUptime, getStateTheme } from '../utils/format';

interface WidgetViewProps {
  snapshot: StarlinkSnapshot;
  initialCompact: boolean;
}

export const WidgetView: React.FC<WidgetViewProps> = ({ snapshot, initialCompact }) => {
  const [compact, setCompact] = useState(initialCompact);

  useEffect(() => {
    setCompact(initialCompact);
  }, [initialCompact]);

  const toggleCompact = () => {
    const next = !compact;
    setCompact(next);
    void window.starlinkAPI.setWidgetCompact(next);
  };

  const theme = getStateTheme(snapshot.state);
  const dl = formatSpeed(snapshot.downlinkBps);
  const ul = formatSpeed(snapshot.uplinkBps);
  const ping = snapshot.popPingLatencyMs > 0 ? Math.round(snapshot.popPingLatencyMs) : '--';

  // Mini sparkline from last 45 samples
  const samples = snapshot.history.downlinkBps.slice(-45).map((b) => b / 1_000_000);
  const maxS = Math.max(...samples, 1);
  const sparkPath =
    samples.length > 1
      ? samples
          .map((v, i) => {
            const x = (i / (samples.length - 1)) * 276;
            const y = 36 - (v / maxS) * 32;
            return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
          })
          .join(' ')
      : '';

  if (compact) {
    return (
      <div className="app-drag flex h-full w-full items-center justify-between rounded-2xl border border-slate-700/70 bg-[#070b14]/92 px-3.5 py-2.5 text-slate-100 shadow-2xl backdrop-blur-xl">
        <div className="flex items-center gap-2.5">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${theme.dot}`} />
          <div className="flex items-center gap-3 text-xs font-semibold">
            <span className="flex items-center gap-0.5 text-sky-300">
              <ArrowDown className="h-3 w-3" />
              {dl.value}
              <span className="text-[10px] font-normal text-slate-400">{dl.unit}</span>
            </span>
            <span className="flex items-center gap-0.5 text-violet-300">
              <ArrowUp className="h-3 w-3" />
              {ul.value}
            </span>
            <span className="font-mono text-emerald-300">{ping}ms</span>
          </div>
        </div>

        <div className="app-no-drag flex items-center gap-1">
          <button
            onClick={toggleCompact}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            title="Expand Widget"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
          <button
            onClick={() => void window.starlinkAPI.openMainWindow()}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            title="Open Dashboard"
          >
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="app-drag flex h-full w-full flex-col justify-between rounded-2xl border border-slate-700/70 bg-[#070b14]/92 p-3.5 text-slate-100 shadow-2xl backdrop-blur-xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={`h-2.5 w-2.5 rounded-full ${theme.dot} animate-pulse`} />
          <span className="text-xs font-bold tracking-wider text-slate-200">STARLINK</span>
          <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${theme.badge}`}>
            {theme.label}
          </span>
        </div>

        <div className="app-no-drag flex items-center gap-1">
          <button
            onClick={toggleCompact}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            title="Compact Mode"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => void window.starlinkAPI.openMainWindow()}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            title="Open Dashboard"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => void window.starlinkAPI.toggleWidget(false)}
            className="rounded-md p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
            title="Hide Widget"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 pt-1">
        <div className="rounded-xl bg-slate-900/75 px-2.5 py-1.5">
          <div className="text-[10px] text-slate-400">DOWN</div>
          <div className="text-sm font-bold text-sky-300">
            {dl.value} <span className="text-[10px] font-normal text-slate-400">{dl.unit}</span>
          </div>
        </div>
        <div className="rounded-xl bg-slate-900/75 px-2.5 py-1.5">
          <div className="text-[10px] text-slate-400">UP</div>
          <div className="text-sm font-bold text-violet-300">
            {ul.value} <span className="text-[10px] font-normal text-slate-400">{ul.unit}</span>
          </div>
        </div>
        <div className="rounded-xl bg-slate-900/75 px-2.5 py-1.5">
          <div className="text-[10px] text-slate-400">PING</div>
          <div className="text-sm font-bold text-emerald-300">
            {ping} <span className="text-[10px] font-normal text-slate-400">ms</span>
          </div>
        </div>
      </div>

      <div className="pt-1">
        <svg viewBox="0 0 276 40" className="h-9 w-full overflow-visible">
          {sparkPath && (
            <path d={sparkPath} fill="none" stroke="#38bdf8" strokeWidth="1.8" strokeLinejoin="round" />
          )}
        </svg>
        <div className="flex justify-between text-[10px] text-slate-400">
          <span>Up {formatUptime(snapshot.uptimeSeconds)}</span>
          <span>{snapshot.powerWatts > 0 ? `${snapshot.powerWatts.toFixed(0)}W` : '--W'}</span>
          <span>Obs {(snapshot.obstruction.fractionObstructed * 100).toFixed(2)}%</span>
        </div>
      </div>
    </div>
  );
};

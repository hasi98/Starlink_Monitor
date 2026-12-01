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
      <div className="app-drag flex h-full w-full items-center justify-between rounded-[14px] border border-white/[0.12] bg-[#0A0F18]/95 px-3.5 py-2.5 text-[#EAF0FA] shadow-2xl backdrop-blur-xl">
        <div className="flex items-center gap-2.5">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${theme.dot}`} />
          <div className="flex items-center gap-3 font-mono text-[12px] font-semibold tabular-nums">
            <span className="flex items-center gap-0.5 text-[#8ED5FF]">
              <ArrowDown className="h-3 w-3" />
              {dl.value}
              <span className="text-[10px] font-normal text-[#62718C]">{dl.unit}</span>
            </span>
            <span className="flex items-center gap-0.5 text-[#CEBDFF]">
              <ArrowUp className="h-3 w-3" />
              {ul.value}
            </span>
            <span className="text-[#4EE6AA]">{ping}ms</span>
          </div>
        </div>

        <div className="app-no-drag flex items-center gap-1">
          <button
            onClick={toggleCompact}
            className="rounded-md p-1 text-[#9AA8C0] hover:bg-[#162033] hover:text-[#EAF0FA]"
            title="Expand Widget"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
          <button
            onClick={() => void window.starlinkAPI.openMainWindow()}
            className="rounded-md p-1 text-[#9AA8C0] hover:bg-[#162033] hover:text-[#EAF0FA]"
            title="Open Dashboard"
          >
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="app-drag flex h-full w-full flex-col justify-between rounded-[14px] border border-white/[0.12] bg-[#0A0F18]/95 p-3.5 text-[#EAF0FA] shadow-2xl backdrop-blur-xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${theme.dot}`} />
          <span className="font-mono text-[11px] font-semibold tracking-wider text-[#EAF0FA]">STARLINK</span>
          <span className={`rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${theme.badge}`}>
            {theme.label}
          </span>
        </div>

        <div className="app-no-drag flex items-center gap-1">
          <button
            onClick={toggleCompact}
            className="rounded-md p-1 text-[#9AA8C0] hover:bg-[#162033] hover:text-[#EAF0FA]"
            title="Compact Mode"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => void window.starlinkAPI.openMainWindow()}
            className="rounded-md p-1 text-[#9AA8C0] hover:bg-[#162033] hover:text-[#EAF0FA]"
            title="Open Dashboard"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => void window.starlinkAPI.toggleWidget(false)}
            className="rounded-md p-1 text-[#9AA8C0] hover:bg-[#FB7185]/20 hover:text-[#FB7185]"
            title="Hide Widget"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 pt-1">
        <div className="rounded-[10px] border border-white/[0.06] bg-[#0F1623] px-2.5 py-1.5">
          <div className="text-[10px] font-semibold tracking-wider text-[#62718C]">DOWN</div>
          <div className="font-mono text-[14px] font-semibold tabular-nums text-[#8ED5FF]">
            {dl.value} <span className="text-[10px] font-normal text-[#62718C]">{dl.unit}</span>
          </div>
        </div>
        <div className="rounded-[10px] border border-white/[0.06] bg-[#0F1623] px-2.5 py-1.5">
          <div className="text-[10px] font-semibold tracking-wider text-[#62718C]">UP</div>
          <div className="font-mono text-[14px] font-semibold tabular-nums text-[#CEBDFF]">
            {ul.value} <span className="text-[10px] font-normal text-[#62718C]">{ul.unit}</span>
          </div>
        </div>
        <div className="rounded-[10px] border border-white/[0.06] bg-[#0F1623] px-2.5 py-1.5">
          <div className="text-[10px] font-semibold tracking-wider text-[#62718C]">PING</div>
          <div className="font-mono text-[14px] font-semibold tabular-nums text-[#4EE6AA]">
            {ping} <span className="text-[10px] font-normal text-[#62718C]">ms</span>
          </div>
        </div>
      </div>

      <div className="pt-1">
        <svg viewBox="0 0 276 40" className="h-9 w-full overflow-visible">
          {sparkPath && (
            <path d={sparkPath} fill="none" stroke="#38BDF8" strokeWidth="1.8" strokeLinejoin="round" />
          )}
        </svg>
        <div className="flex justify-between font-mono text-[10px] text-[#62718C]">
          <span>Up {formatUptime(snapshot.uptimeSeconds)}</span>
          <span className="text-[#FBBF24]">{snapshot.powerWatts > 0 ? `${snapshot.powerWatts.toFixed(0)}W` : '--W'}</span>
          <span>Obs {(snapshot.obstruction.fractionObstructed * 100).toFixed(2)}%</span>
        </div>
      </div>
    </div>
  );
};

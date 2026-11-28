import React, { useEffect, useRef } from 'react';
import { RefreshCw } from 'lucide-react';
import { DishAction, StarlinkSnapshot } from '../types/starlink';
import { formatUptime } from '../utils/format';

interface ObstructionsPageProps {
  snapshot: StarlinkSnapshot;
  onAction: (action: DishAction) => void;
}

export const ObstructionsPage: React.FC<ObstructionsPageProps> = ({ snapshot, onAction }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const map = snapshot.obstructionMap;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !map || map.snr.length === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 360;
    canvas.width = size;
    canvas.height = size;
    ctx.clearRect(0, 0, size, size);

    const rows = map.numRows;
    const cols = map.numCols;
    const cellW = size / cols;
    const cellH = size / rows;

    // Circular mask
    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, size, size);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const snr = map.snr[r * cols + c];
        if (snr === undefined || snr < 0) continue;

        if (snr < 0.25) {
          ctx.fillStyle = 'rgba(244, 63, 94, 0.9)'; // Obstructed (red)
        } else if (snr < 0.55) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.85)'; // Marginal (amber)
        } else {
          const alpha = Math.min(0.95, 0.35 + snr * 0.6);
          ctx.fillStyle = `rgba(56, 189, 248, ${alpha.toFixed(2)})`; // Clear sky (sky blue)
        }
        ctx.fillRect(c * cellW, r * cellH, Math.ceil(cellW), Math.ceil(cellH));
      }
    }
    ctx.restore();

    // Outer ring & compass ticks
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.25, 0, Math.PI * 2);
    ctx.stroke();
  }, [map]);

  const obsPct = (snapshot.obstruction.fractionObstructed * 100).toFixed(2);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Sky Obstruction Map</h1>
          <p className="text-sm text-slate-400">
            Live {map ? `${map.numRows}×${map.numCols}` : 'radial'} satellite visibility dome
          </p>
        </div>
        <button
          onClick={() => onAction({ type: 'clearObstructionMap' })}
          className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Reset Map
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800/80 bg-[#0b1120] p-6 lg:col-span-7">
          <div className="relative flex items-center justify-center">
            <span className="absolute -top-5 text-[11px] font-semibold tracking-widest text-slate-400">N</span>
            <span className="absolute -bottom-5 text-[11px] font-semibold tracking-widest text-slate-400">S</span>
            <span className="absolute -left-5 text-[11px] font-semibold tracking-widest text-slate-400">W</span>
            <span className="absolute -right-5 text-[11px] font-semibold tracking-widest text-slate-400">E</span>
            <canvas ref={canvasRef} className="h-[320px] w-[320px] rounded-full" />
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-5 text-xs text-slate-300">
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-sky-400" />
              <span>Clear Sky</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-amber-400" />
              <span>Marginal Signal</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-rose-500" />
              <span>Obstructed</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-slate-800 ring-1 ring-slate-600" />
              <span>Unmeasured</span>
            </div>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
            <div className="text-xs font-medium text-slate-400">FRACTION OBSTRUCTED</div>
            <div className="mt-1.5 text-3xl font-bold text-white">{obsPct}%</div>
            <p className="mt-2 text-xs text-slate-400">
              {Number(obsPct) < 1
                ? 'Excellent sky view. No meaningful obstructions detected.'
                : Number(obsPct) < 5
                  ? 'Minor obstructions near horizon. Minimal impact expected.'
                  : 'Significant obstructions detected. Consider relocating dish for clearer sky.'}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-400">Map Valid</span>
              <span className="font-medium text-slate-200">{snapshot.obstruction.mapValid ? 'Yes' : 'Collecting'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Observation Window</span>
              <span className="font-mono text-slate-200">{formatUptime(snapshot.obstruction.validSeconds)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Valid Sky Patches</span>
              <span className="font-mono text-slate-200">{snapshot.obstruction.patchesValid.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Avg Prolonged Interval</span>
              <span className="font-mono text-slate-200">
                {snapshot.obstruction.avgProlongedIntervalS !== null
                  ? `${snapshot.obstruction.avgProlongedIntervalS.toFixed(0)}s`
                  : 'None'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

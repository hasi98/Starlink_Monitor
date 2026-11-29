import React from 'react';
import { Compass, Satellite } from 'lucide-react';
import { StarlinkSnapshot } from '../types/starlink';
import { formatFilterState } from '../utils/format';

interface AlignmentPageProps {
  snapshot: StarlinkSnapshot;
}

export const AlignmentPage: React.FC<AlignmentPageProps> = ({ snapshot }) => {
  const { alignment, gps } = snapshot;
  const azDiff = alignment.boresightAzimuthDeg - alignment.desiredAzimuthDeg;
  const elDiff = alignment.boresightElevationDeg - alignment.desiredElevationDeg;
  const aligned = Math.abs(azDiff) < 5 && Math.abs(elDiff) < 8;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-white">Dish Alignment & GPS</h1>
        <p className="text-sm text-slate-400">
          {alignment.hasActuators ? 'Motorized dish orientation' : 'Fixed-mount boresight & attitude telemetry'}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800/80 bg-[#0b1120] p-6 lg:col-span-6">
          <div className="relative flex h-64 w-64 items-center justify-center rounded-full border-2 border-slate-800 bg-slate-950/60">
            <span className="absolute top-2 text-[11px] font-semibold text-slate-400">N (0°)</span>
            <span className="absolute bottom-2 text-[11px] font-semibold text-slate-400">S (180°)</span>
            <span className="absolute left-3 text-[11px] font-semibold text-slate-400">W</span>
            <span className="absolute right-3 text-[11px] font-semibold text-slate-400">E</span>

            {/* Desired vector */}
            <div
              className="absolute h-24 w-0.5 origin-bottom bg-emerald-400/40"
              style={{
                bottom: '50%',
                transform: `rotate(${alignment.desiredAzimuthDeg}deg)`,
              }}
            />

            {/* Actual boresight */}
            <div
              className="absolute h-24 w-1 origin-bottom rounded-full bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.6)]"
              style={{
                bottom: '50%',
                transform: `rotate(${alignment.boresightAzimuthDeg}deg)`,
              }}
            />

            <div className="z-10 flex h-10 w-10 items-center justify-center rounded-full border border-slate-700 bg-slate-900">
              <Compass className="h-5 w-5 text-sky-400" />
            </div>
          </div>

          <div className="mt-5 flex items-center gap-5 text-xs text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-400" /> Actual Boresight
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/60" /> Target Direction
            </span>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-6">
          <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">ALIGNMENT STATUS</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  aligned ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                {aligned ? 'Aligned' : 'Adjustment Recommended'}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
              <div className="rounded-xl bg-slate-900/70 p-3">
                <div className="text-xs text-slate-400">Tilt Angle</div>
                <div className="mt-1 font-mono text-lg font-semibold text-white">
                  {alignment.tiltAngleDeg.toFixed(1)}°
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/70 p-3">
                <div className="text-xs text-slate-400">Uncertainty</div>
                <div className="mt-1 font-mono text-lg font-semibold text-white">
                  ±{alignment.attitudeUncertaintyDeg.toFixed(2)}°
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/70 p-3">
                <div className="text-xs text-slate-400">Azimuth (Actual / Target)</div>
                <div className="mt-1 font-mono text-sm font-semibold text-white">
                  {alignment.boresightAzimuthDeg.toFixed(1)}° / {alignment.desiredAzimuthDeg.toFixed(1)}°
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/70 p-3">
                <div className="text-xs text-slate-400">Elevation (Actual / Target)</div>
                <div className="mt-1 font-mono text-sm font-semibold text-white">
                  {alignment.boresightElevationDeg.toFixed(1)}° / {alignment.desiredElevationDeg.toFixed(1)}°
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Satellite className="h-4 w-4 text-sky-400" />
              <span>GPS & Attitude Filter</span>
            </div>
            <div className="mt-3 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-400">GPS Lock</span>
                <span className={gps.valid ? 'text-emerald-300' : 'text-amber-300'}>
                  {gps.valid ? 'Valid' : 'Acquiring'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">GPS Satellites</span>
                <span className="font-mono text-slate-200">{gps.sats}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Attitude Filter</span>
                <span className="text-xs font-medium text-slate-200">
                  {formatFilterState(alignment.attitudeEstimationState)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

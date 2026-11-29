import React from 'react';
import { ArrowUpRight, Compass, Satellite } from 'lucide-react';
import { StarlinkSnapshot } from '../types/starlink';
import { formatFilterState } from '../utils/format';

interface AlignmentPageProps {
  snapshot: StarlinkSnapshot;
  onOpenSkyView?: () => void;
}

function normalizeDegDiff(diff: number): number {
  let d = ((diff + 180) % 360 + 360) % 360 - 180;
  return d;
}

export const AlignmentPage: React.FC<AlignmentPageProps> = ({ snapshot, onOpenSkyView }) => {
  const { alignment, gps } = snapshot;
  const azDiff = normalizeDegDiff(alignment.desiredAzimuthDeg - alignment.boresightAzimuthDeg);
  const elDiff = alignment.desiredElevationDeg - alignment.boresightElevationDeg;
  const boresightError = Math.hypot(azDiff, elDiff);
  const aligned = Math.abs(azDiff) < 15 && Math.abs(elDiff) < 8;

  const isMobile = alignment.mobilityClass === 'MOBILE';
  const acceptableRange = isMobile ? '0–90°' : '65–80°';
  const actuatorLabel = alignment.actuatorState
    ? alignment.actuatorState.replace('ACTUATOR_STATE_', '').replace(/_/g, ' ')
    : 'Idle';

  // Tilt dial angle: 0° = straight up (zenith), 90° = horizon
  const actualTiltFromZenith = 90 - alignment.boresightElevationDeg;
  const targetTiltFromZenith = 90 - alignment.desiredElevationDeg;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Dish Alignment & GPS</h1>
          <p className="text-sm text-slate-400">
            {aligned
              ? 'Starlink is aligned — pointed in the correct direction.'
              : 'Adjustment recommended — rotate or tilt dish toward the target wedge.'}
          </p>
        </div>
        {onOpenSkyView && (
          <button
            onClick={onOpenSkyView}
            className="flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/20"
          >
            Live 3D Sky View
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Dual Dials: Rotation & Tilt */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Rotation Dial */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800/80 bg-[#0b1120] p-6">
          <div className="mb-3 flex w-full items-center justify-between text-xs">
            <span className="font-semibold tracking-wider text-slate-400">ROTATION</span>
            <span className={`font-mono font-semibold ${Math.abs(azDiff) < 15 ? 'text-emerald-400' : 'text-amber-400'}`}>
              {alignment.boresightAzimuthDeg.toFixed(1)}°
            </span>
          </div>

          <div className="relative flex h-56 w-56 items-center justify-center rounded-full border-2 border-slate-800 bg-slate-950/60">
            <span className="absolute top-2 text-[11px] font-semibold text-slate-400">N</span>
            <span className="absolute bottom-2 text-[11px] font-semibold text-slate-400">S</span>
            <span className="absolute left-3 text-[11px] font-semibold text-slate-400">W</span>
            <span className="absolute right-3 text-[11px] font-semibold text-slate-400">E</span>

            {/* Target tolerance wedge (±15°) */}
            <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full">
              <g transform={`rotate(${alignment.desiredAzimuthDeg}, 100, 100)`}>
                <path
                  d="M100,100 L76,13 A90,90 0 0,1 124,13 Z"
                  fill="rgba(56, 189, 248, 0.14)"
                />
                <line
                  x1="100"
                  y1="100"
                  x2="100"
                  y2="14"
                  stroke="rgba(16, 185, 129, 0.55)"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
              </g>
            </svg>

            {/* Actual boresight needle */}
            <div
              className="absolute h-22 w-1 origin-bottom rounded-full bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.7)] transition-transform duration-700 ease-out"
              style={{
                bottom: '50%',
                transform: `rotate(${alignment.boresightAzimuthDeg}deg)`,
              }}
            />

            <div className="z-10 flex h-9 w-9 items-center justify-center rounded-full border border-slate-700 bg-slate-900">
              <Compass className="h-4 w-4 text-sky-400" />
            </div>
          </div>

          <div className="mt-4 flex items-center gap-5 text-xs text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-400" /> Actual ({alignment.boresightAzimuthDeg.toFixed(1)}°)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/60" /> Target ({alignment.desiredAzimuthDeg.toFixed(1)}° ±15°)
            </span>
          </div>
        </div>

        {/* Tilt Dial */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800/80 bg-[#0b1120] p-6">
          <div className="mb-3 flex w-full items-center justify-between text-xs">
            <span className="font-semibold tracking-wider text-slate-400">TILT</span>
            <span className={`font-mono font-semibold ${Math.abs(elDiff) < 8 ? 'text-emerald-400' : 'text-amber-400'}`}>
              {alignment.tiltAngleDeg.toFixed(1)}°
            </span>
          </div>

          <svg viewBox="0 0 220 200" className="h-56 w-60">
            {/* Quarter arc */}
            <path
              d="M 35 170 A 140 140 0 0 1 175 30"
              fill="none"
              stroke="rgba(148,163,184,0.2)"
              strokeWidth="2"
              strokeDasharray="3 5"
            />
            {/* Target wedge */}
            <g transform={`translate(35, 170)`}>
              <g transform={`rotate(${targetTiltFromZenith - 90})`}>
                <path d="M0,0 L132,-18 A134,134 0 0,1 132,18 Z" fill="rgba(56, 189, 248, 0.14)" />
                <line x1="0" y1="0" x2="138" y2="0" stroke="rgba(16, 185, 129, 0.55)" strokeWidth="1.5" strokeDasharray="4 3" />
              </g>
              {/* Actual tilt needle */}
              <g transform={`rotate(${actualTiltFromZenith - 90})`}>
                <line x1="0" y1="0" x2="136" y2="0" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
              </g>
              {/* Dish plate icon */}
              <g transform={`rotate(${alignment.tiltAngleDeg})`}>
                <rect x="-20" y="-3" width="40" height="6" rx="3" fill="#e2e8f0" />
              </g>
            </g>
          </svg>

          <div className="mt-4 flex items-center gap-5 text-xs text-slate-300">
            <span>Boresight Elev: <strong className="font-mono text-white">{alignment.boresightElevationDeg.toFixed(1)}°</strong></span>
            <span>Target Elev: <strong className="font-mono text-emerald-300">{alignment.desiredElevationDeg.toFixed(1)}°</strong></span>
          </div>
        </div>
      </div>

      {/* Detailed Alignment Metrics Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-2.5 text-sm">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wider text-slate-400">ROTATION & AZIMUTH</span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                aligned ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              {aligned ? 'Aligned' : 'Adjustment Recommended'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Current Rotation</span>
            <span className="font-mono text-slate-200">{alignment.boresightAzimuthDeg.toFixed(1)}°</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Rotate Recommendation</span>
            <span className={`font-mono ${Math.abs(azDiff) < 5 ? 'text-emerald-300' : 'text-amber-300'}`}>
              {Math.abs(azDiff).toFixed(2)}° {azDiff >= 0 ? '↻' : '↺'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Target Azimuth</span>
            <span className="font-mono text-slate-200">{alignment.desiredAzimuthDeg.toFixed(1)}° ±15°</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Boresight Error</span>
            <span className={`font-mono ${boresightError < 5 ? 'text-emerald-300' : 'text-amber-300'}`}>
              {boresightError.toFixed(2)}° · ideal &lt;5°
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Attitude Uncertainty</span>
            <span className="font-mono text-slate-200">±{alignment.attitudeUncertaintyDeg.toFixed(2)}°</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Attitude Estimation State</span>
            <span className="font-medium text-slate-200">{formatFilterState(alignment.attitudeEstimationState)}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-2.5 text-sm">
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-400">
            <Satellite className="h-3.5 w-3.5 text-sky-400" />
            <span>TILT, ACTUATORS & GPS</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Current Tilt</span>
            <span className="font-mono text-slate-200">{alignment.tiltAngleDeg.toFixed(1)}°</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Tilt Recommendation</span>
            <span className={`font-mono ${Math.abs(elDiff) < 5 ? 'text-emerald-300' : 'text-amber-300'}`}>
              {Math.abs(elDiff).toFixed(2)}° {elDiff >= 0 ? '↑' : '↓'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Acceptable Elevation Range</span>
            <span className="font-mono text-slate-200">{acceptableRange}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Has Actuators</span>
            <span className="font-mono text-slate-200">{alignment.hasActuators ? 'Yes (Motorized)' : 'No (Fixed)'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Actuation State</span>
            <span className="font-mono text-slate-200">{actuatorLabel}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">GPS Lock / Satellites</span>
            <span className={`font-mono ${gps.valid ? 'text-emerald-300' : 'text-amber-300'}`}>
              {gps.valid ? 'Valid' : 'Acquiring'} · {gps.sats} satellites
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#EAF0FA]">Dish Alignment &amp; GPS</h1>
          <p className="text-xs text-[#9AA8C0]">
            {aligned
              ? 'Starlink is aligned — pointed in the correct direction.'
              : 'Adjustment recommended — rotate or tilt dish toward the target wedge.'}
          </p>
        </div>
        {onOpenSkyView && (
          <button
            onClick={onOpenSkyView}
            className="flex items-center gap-1.5 rounded-lg border border-white/[0.06] bg-[#0F1623] px-3.5 py-2 font-mono text-xs font-medium text-[#8ED5FF] transition hover:border-white/[0.14] hover:bg-[#162033]"
          >
            Live 3D Sky View
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Dual Dials: Rotation & Tilt */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {/* Rotation Dial */}
        <div className="orbital-card flex flex-col items-center justify-center p-5">
          <div className="mb-3 flex w-full items-center justify-between font-mono text-xs">
            <span className="font-medium tracking-wider text-[#62718C]">ROTATION</span>
            <span className={`font-semibold ${Math.abs(azDiff) < 15 ? 'text-[#4EE6AA]' : 'text-[#FBBF24]'}`}>
              {alignment.boresightAzimuthDeg.toFixed(1)}°
            </span>
          </div>

          <div className="relative flex h-56 w-56 items-center justify-center rounded-full border border-white/[0.08] bg-[#0A0F18]">
            <span className="absolute top-2 font-mono text-[11px] font-semibold text-[#8ED5FF]">N</span>
            <span className="absolute bottom-2 font-mono text-[11px] font-semibold text-[#62718C]">S</span>
            <span className="absolute left-3 font-mono text-[11px] font-semibold text-[#62718C]">W</span>
            <span className="absolute right-3 font-mono text-[11px] font-semibold text-[#62718C]">E</span>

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
                  stroke="rgba(78, 230, 170, 0.6)"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
              </g>
            </svg>

            <div
              className="absolute h-22 w-1 origin-bottom rounded-full bg-[#38BDF8] shadow-[0_0_12px_rgba(56,189,248,0.7)] transition-transform duration-700 ease-out"
              style={{
                bottom: '50%',
                transform: `rotate(${alignment.boresightAzimuthDeg}deg)`,
              }}
            />

            <div className="z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/[0.1] bg-[#0F1623]">
              <Compass className="h-4 w-4 text-[#8ED5FF]" />
            </div>
          </div>

          <div className="mt-4 flex items-center gap-5 font-mono text-[11px] text-[#9AA8C0]">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#38BDF8]" /> Actual ({alignment.boresightAzimuthDeg.toFixed(1)}°)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#4EE6AA]/60" /> Target ({alignment.desiredAzimuthDeg.toFixed(1)}° ±15°)
            </span>
          </div>
        </div>

        {/* Tilt Dial */}
        <div className="orbital-card flex flex-col items-center justify-center p-5">
          <div className="mb-3 flex w-full items-center justify-between font-mono text-xs">
            <span className="font-medium tracking-wider text-[#62718C]">TILT</span>
            <span className={`font-semibold ${Math.abs(elDiff) < 8 ? 'text-[#4EE6AA]' : 'text-[#FBBF24]'}`}>
              {alignment.tiltAngleDeg.toFixed(1)}°
            </span>
          </div>

          <svg viewBox="0 0 220 200" className="h-56 w-60">
            <path
              d="M 35 170 A 140 140 0 0 1 175 30"
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="2"
              strokeDasharray="3 5"
            />
            <g transform="translate(35, 170)">
              <g transform={`rotate(${targetTiltFromZenith - 90})`}>
                <path d="M0,0 L132,-18 A134,134 0 0,1 132,18 Z" fill="rgba(56, 189, 248, 0.14)" />
                <line x1="0" y1="0" x2="138" y2="0" stroke="rgba(78, 230, 170, 0.6)" strokeWidth="1.5" strokeDasharray="4 3" />
              </g>
              <g transform={`rotate(${actualTiltFromZenith - 90})`}>
                <line x1="0" y1="0" x2="136" y2="0" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" />
              </g>
              <g transform={`rotate(${alignment.tiltAngleDeg})`}>
                <rect x="-20" y="-3" width="40" height="6" rx="3" fill="#EAF0FA" />
              </g>
            </g>
          </svg>

          <div className="mt-4 flex items-center gap-5 font-mono text-[11px] text-[#9AA8C0]">
            <span>Boresight Elev: <strong className="text-[#EAF0FA]">{alignment.boresightElevationDeg.toFixed(1)}°</strong></span>
            <span>Target Elev: <strong className="text-[#4EE6AA]">{alignment.desiredElevationDeg.toFixed(1)}°</strong></span>
          </div>
        </div>
      </div>

      {/* Detailed Alignment Metrics Grid */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="orbital-card space-y-2 p-4 text-xs">
          <div className="mb-1 flex items-center justify-between">
            <span className="font-mono text-[11px] font-medium tracking-wider text-[#62718C]">ROTATION &amp; AZIMUTH</span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                aligned ? 'bg-[#22C990]/20 text-[#4EE6AA]' : 'bg-[#FBBF24]/15 text-[#FBBF24]'
              }`}
            >
              {aligned ? 'Aligned' : 'Adjustment Recommended'}
            </span>
          </div>
          {[
            ['Current Rotation', `${alignment.boresightAzimuthDeg.toFixed(1)}°`, 'text-[#EAF0FA]'],
            ['Rotate Recommendation', `${Math.abs(azDiff).toFixed(2)}° ${azDiff >= 0 ? '↻' : '↺'}`, Math.abs(azDiff) < 5 ? 'text-[#4EE6AA]' : 'text-[#FBBF24]'],
            ['Target Azimuth', `${alignment.desiredAzimuthDeg.toFixed(1)}° ±15°`, 'text-[#EAF0FA]'],
            ['Boresight Error', `${boresightError.toFixed(2)}° · ideal <5°`, boresightError < 5 ? 'text-[#4EE6AA]' : 'text-[#FBBF24]'],
            ['Attitude Uncertainty', `±${alignment.attitudeUncertaintyDeg.toFixed(2)}°`, 'text-[#EAF0FA]'],
            ['Attitude Estimation State', formatFilterState(alignment.attitudeEstimationState), 'text-[#8ED5FF]'],
          ].map(([k, v, cls]) => (
            <div key={k} className="flex justify-between rounded-lg bg-[#162033]/60 px-2.5 py-1.5">
              <span className="text-[#9AA8C0]">{k}</span>
              <span className={`font-mono ${cls}`}>{v}</span>
            </div>
          ))}
        </div>

        <div className="orbital-card space-y-2 p-4 text-xs">
          <div className="mb-1 flex items-center gap-2 font-mono text-[11px] font-medium tracking-wider text-[#62718C]">
            <Satellite className="h-3.5 w-3.5 text-[#8ED5FF]" />
            <span>TILT, ACTUATORS &amp; GPS</span>
          </div>
          {[
            ['Current Tilt', `${alignment.tiltAngleDeg.toFixed(1)}°`, 'text-[#EAF0FA]'],
            ['Tilt Recommendation', `${Math.abs(elDiff).toFixed(2)}° ${elDiff >= 0 ? '↑' : '↓'}`, Math.abs(elDiff) < 5 ? 'text-[#4EE6AA]' : 'text-[#FBBF24]'],
            ['Acceptable Elevation Range', acceptableRange, 'text-[#EAF0FA]'],
            ['Has Actuators', alignment.hasActuators ? 'Yes (Motorized)' : 'No (Fixed)', 'text-[#EAF0FA]'],
            ['Actuation State', actuatorLabel, 'text-[#8ED5FF]'],
            ['GPS Lock / Satellites', `${gps.valid ? 'Valid' : 'Acquiring'} · ${gps.sats} satellites`, gps.valid ? 'text-[#4EE6AA]' : 'text-[#FBBF24]'],
          ].map(([k, v, cls]) => (
            <div key={k} className="flex justify-between rounded-lg bg-[#162033]/60 px-2.5 py-1.5">
              <span className="text-[#9AA8C0]">{k}</span>
              <span className={`font-mono ${cls}`}>{v}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

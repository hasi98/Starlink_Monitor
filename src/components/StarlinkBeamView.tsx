import React, { useEffect, useRef } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';

interface StarlinkBeamViewProps {
  mbps: number;
  mode: 'download' | 'upload' | 'latency' | 'idle' | 'complete';
  active: boolean;
  caption: string;
}

const DISH_ORIGIN: [number, number] = [130, 162];
const DISH_GROUND: [number, number] = [130, 174];
const RING_RADII = [26, 50, 76, 104, 134];

const ARC_P0: [number, number] = [-6, 42];
const ARC_P1: [number, number] = [130, -16];
const ARC_P2: [number, number] = [266, 42];
const ARC_PATH = `M${ARC_P0[0]},${ARC_P0[1]} Q${ARC_P1[0]},${ARC_P1[1]} ${ARC_P2[0]},${ARC_P2[1]}`;

function arcPoint(t: number): [number, number] {
  const u = 1 - t;
  return [
    u * u * ARC_P0[0] + 2 * u * t * ARC_P1[0] + t * t * ARC_P2[0],
    u * u * ARC_P0[1] + 2 * u * t * ARC_P1[1] + t * t * ARC_P2[1],
  ];
}

function servability(t: number): number {
  return t >= 0 && t <= 1 ? 0.5 - Math.abs(t - 0.5) : -1;
}

const TRAVEL_MIN = -0.35;
const TRAVEL_MAX = 1.35;
const TRAVEL_SPAN = TRAVEL_MAX - TRAVEL_MIN;
const ORBIT_PERIOD_MS = 13_000;
const PACKET_PERIOD_MS = 2_400;
const PACKET_TRAIL = 0.18;

export const StarlinkBeamView: React.FC<StarlinkBeamViewProps> = ({
  mbps,
  mode,
  active,
  caption,
}) => {
  const haloRefs = useRef<Array<SVGGElement | null>>([null, null]);
  const beamRef = useRef<SVGGElement | null>(null);
  const beamLineRefs = useRef<Array<SVGLineElement | null>>([null, null]);
  const packetRef = useRef<SVGLineElement | null>(null);

  const stateRef = useRef({ active, mode });
  useEffect(() => {
    stateRef.current = { active, mode };
  }, [active, mode]);

  useEffect(() => {
    let raf = 0;
    const start = performance.now();

    const loop = (now: number) => {
      const elapsed = now - start;
      const phase = (elapsed / ORBIT_PERIOD_MS) % 1;
      const { active: isRunning, mode: curMode } = stateRef.current;
      const linked = isRunning || curMode === 'complete';

      const ts: [number, number] = [
        TRAVEL_MIN + ((phase * TRAVEL_SPAN) % TRAVEL_SPAN),
        TRAVEL_MIN + ((phase * TRAVEL_SPAN + TRAVEL_SPAN / 2) % TRAVEL_SPAN),
      ];
      const pts = ts.map(arcPoint) as [[number, number], [number, number]];
      for (let i = 0; i < 2; i++) {
        haloRefs.current[i]?.setAttribute('transform', `translate(${pts[i][0]} ${pts[i][1]})`);
      }

      const served = servability(ts[0]) >= servability(ts[1]) ? 0 : 1;
      for (let i = 0; i < 2; i++) {
        const lit = linked && i === served;
        haloRefs.current[i]?.style.setProperty('opacity', lit ? '1' : '0.35');
      }

      const target = pts[served];
      for (const line of beamLineRefs.current) {
        line?.setAttribute('x2', String(target[0]));
        line?.setAttribute('y2', String(target[1]));
      }

      const swell = isRunning ? 0.8 + 0.2 * Math.sin(elapsed / 500) : 1;
      beamRef.current?.style.setProperty('opacity', linked ? String(swell) : '0');

      const packet = packetRef.current;
      if (packet && linked && isRunning) {
        const p = (elapsed % PACKET_PERIOD_MS) / PACKET_PERIOD_MS;
        const tail = Math.max(0, p - PACKET_TRAIL);
        const down = curMode !== 'upload';
        const from = down ? target : DISH_ORIGIN;
        const to = down ? DISH_ORIGIN : target;
        packet.setAttribute('x1', String(from[0] + (to[0] - from[0]) * tail));
        packet.setAttribute('y1', String(from[1] + (to[1] - from[1]) * tail));
        packet.setAttribute('x2', String(from[0] + (to[0] - from[0]) * p));
        packet.setAttribute('y2', String(from[1] + (to[1] - from[1]) * p));
        packet.style.setProperty('opacity', String(Math.sin(p * Math.PI)));
      } else {
        packet?.style.setProperty('opacity', '0');
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="flex w-full flex-col items-center">
      <svg viewBox="0 0 260 205" className="h-auto w-full max-w-[330px]">
        <defs>
          <radialGradient id="sl-halo-glow">
            <stop offset="0%" stopColor="#e2e8f0" stopOpacity="0.4" />
            <stop offset="40%" stopColor="#38bdf8" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Ground concentric perspective ellipses */}
        {RING_RADII.map((r) => (
          <ellipse
            key={r}
            cx={DISH_GROUND[0]}
            cy={DISH_GROUND[1]}
            rx={r}
            ry={r * 0.22}
            fill="none"
            stroke="rgba(148, 163, 184, 0.14)"
            strokeWidth="1"
          />
        ))}

        {/* Orbit arc */}
        <path
          d={ARC_PATH}
          fill="none"
          stroke="rgba(148, 163, 184, 0.28)"
          strokeWidth="1.2"
          strokeDasharray="3 4"
        />

        {/* Beam + flowing data packet */}
        <g ref={beamRef} style={{ opacity: 0 }}>
          <line
            x1={DISH_ORIGIN[0]}
            y1={DISH_ORIGIN[1]}
            x2={DISH_ORIGIN[0]}
            y2={DISH_ORIGIN[1]}
            ref={(el) => {
              beamLineRefs.current[0] = el;
            }}
            stroke="#f8fafc"
            strokeOpacity={0.22}
            strokeWidth={4}
            strokeLinecap="round"
          />
          <line
            x1={DISH_ORIGIN[0]}
            y1={DISH_ORIGIN[1]}
            x2={DISH_ORIGIN[0]}
            y2={DISH_ORIGIN[1]}
            ref={(el) => {
              beamLineRefs.current[1] = el;
            }}
            stroke="#f8fafc"
            strokeOpacity={0.92}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
          <line
            ref={packetRef}
            x1={DISH_ORIGIN[0]}
            y1={DISH_ORIGIN[1]}
            x2={DISH_ORIGIN[0]}
            y2={DISH_ORIGIN[1]}
            stroke="#38bdf8"
            strokeWidth={3}
            strokeLinecap="round"
            style={{ opacity: 0 }}
          />
        </g>

        {/* Two orbiting satellites */}
        {[0, 1].map((i) => (
          <g
            key={i}
            ref={(el) => {
              haloRefs.current[i] = el;
            }}
            style={{ opacity: 0.35 }}
          >
            <circle r={14} fill="url(#sl-halo-glow)" />
            <circle r={5} fill="#f8fafc" />
          </g>
        ))}

        {/* Stylized Starlink Dish at bottom */}
        <g transform={`translate(${DISH_GROUND[0]}, ${DISH_GROUND[1] - 4})`}>
          <line x1="-8" y1="6" x2="8" y2="6" stroke="#94a3b8" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="#cbd5e1" strokeWidth="2.2" strokeLinecap="round" />
          <g transform="rotate(16)">
            <rect x="-15" y="-5" width="30" height="4.5" rx="2" fill="#f8fafc" />
          </g>
        </g>

        {/* STARLINK wordmark */}
        <text
          x="64"
          y="108"
          fontSize="9"
          fontWeight="700"
          letterSpacing="2.5"
          fill="rgba(226, 232, 240, 0.85)"
        >
          STARLINK
        </text>
      </svg>

      <div className="mt-0.5 flex items-baseline gap-1.5">
        <span className="font-mono text-4xl font-bold tracking-tight text-white">
          {mbps.toFixed(1)}
        </span>
        <span className="text-xs font-medium text-slate-400">Mbps</span>
      </div>
      <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
        {mode === 'download' && <ArrowDown className="h-3.5 w-3.5 text-sky-400" />}
        {mode === 'upload' && <ArrowUp className="h-3.5 w-3.5 text-violet-400" />}
        <span>{caption}</span>
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';

interface LiveChartProps {
  data: number[];
  secondaryData?: number[];
  color?: string;
  secondaryColor?: string;
  height?: number;
  unit?: string;
  label?: string;
  secondaryLabel?: string;
  maxOverride?: number;
  showGrid?: boolean;
  secondaryDashed?: boolean;
}

export const LiveChart: React.FC<LiveChartProps> = ({
  data,
  secondaryData,
  color = '#38BDF8',
  secondaryColor = '#CEBDFF',
  height = 175,
  unit = '',
  label = 'Primary',
  secondaryLabel = 'Secondary',
  maxOverride,
  showGrid = true,
  secondaryDashed = false,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgWrapRef = useRef<HTMLDivElement>(null);
  const [svgWidth, setSvgWidth] = useState(560);

  useEffect(() => {
    const el = svgWrapRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.round(el.clientWidth);
      if (w > 20) setSvgWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const width = svgWidth;
  const padLeft = 4;
  const padRight = 8;
  const padTop = 10;
  const padBottom = 10;
  const plotW = Math.max(40, width - padLeft - padRight);
  const plotH = Math.max(20, height - padTop - padBottom);

  const { primaryPath, primaryArea, secondaryPath, secondaryArea, lastPt, lastSecPt, maxVal } =
    useMemo(() => {
      const combined = secondaryData ? [...data, ...secondaryData] : data;
      const rawMax = maxOverride ?? Math.max(...combined, 1);
      const maxV = rawMax <= 0 ? 1 : rawMax * 1.12;

      const buildPath = (arr: number[]) => {
        if (arr.length === 0) return { line: '', area: '', last: null as [number, number] | null };
        if (arr.length === 1) {
          const y = padTop + plotH - (Math.max(0, arr[0]) / maxV) * plotH;
          return {
            line: `M ${padLeft} ${y} L ${padLeft + plotW} ${y}`,
            area: `M ${padLeft} ${padTop + plotH} L ${padLeft} ${y} L ${padLeft + plotW} ${y} L ${padLeft + plotW} ${padTop + plotH} Z`,
            last: [padLeft + plotW, y] as [number, number],
          };
        }
        const step = plotW / (arr.length - 1);
        const pts = arr.map((v, i) => {
          const x = padLeft + i * step;
          const clamped = Math.max(0, v);
          const y = padTop + plotH - (clamped / maxV) * plotH;
          return [x, y] as [number, number];
        });

        // Smooth quadratic midpoint spline for waveform aesthetic
        let line = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
        for (let i = 1; i < pts.length - 1; i++) {
          const xc = (pts[i][0] + pts[i + 1][0]) / 2;
          const yc = (pts[i][1] + pts[i + 1][1]) / 2;
          line += ` Q ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${xc.toFixed(1)} ${yc.toFixed(1)}`;
        }
        const last = pts[pts.length - 1];
        line += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
        const area = `${line} L ${last[0].toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${pts[0][0].toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;
        return { line, area, last };
      };

      const p = buildPath(data);
      const s = secondaryData
        ? buildPath(secondaryData)
        : { line: '', area: '', last: null as [number, number] | null };
      return {
        primaryPath: p.line,
        primaryArea: p.area,
        secondaryPath: s.line,
        secondaryArea: s.area,
        lastPt: p.last,
        lastSecPt: s.last,
        maxVal: maxV,
      };
    }, [data, secondaryData, height, maxOverride, padLeft, plotW, plotH]);

  const gradId = useMemo(() => `grad-${Math.random().toString(36).slice(2, 9)}`, []);
  const secGradId = useMemo(() => `sgrad-${Math.random().toString(36).slice(2, 9)}`, []);

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (data.length < 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, ((e.clientX - rect.left) / rect.width * width - padLeft) / plotW));
    const idx = Math.round(relX * (data.length - 1));
    setHoverIdx(idx);
  };

  const displayIdx = hoverIdx !== null ? hoverIdx : data.length - 1;
  const activeVal = data[displayIdx];
  const activeSecVal = secondaryData?.[displayIdx];
  const cleanMax = maxVal / 1.12;

  return (
    <div className="relative w-full">
      <div className="flex items-stretch" style={{ height }}>
        {showGrid && (
          <div
            className="flex w-8 shrink-0 flex-col justify-between pr-2 text-right font-mono text-[10px] leading-none text-[#62718C] select-none"
            style={{ paddingTop: padTop - 4, paddingBottom: padBottom - 4 }}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const yLabelVal = cleanMax * (1 - frac);
              return <span key={frac}>{yLabelVal >= 100 ? Math.round(yLabelVal) : yLabelVal.toFixed(0)}</span>;
            })}
          </div>
        )}

        <div ref={svgWrapRef} className="relative min-w-0 flex-1">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-full w-full overflow-visible"
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoverIdx(null)}
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity="0.30" />
                <stop offset="100%" stopColor={color} stopOpacity="0.0" />
              </linearGradient>
              <linearGradient id={secGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={secondaryColor} stopOpacity="0.22" />
                <stop offset="100%" stopColor={secondaryColor} stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {showGrid &&
              [0, 0.25, 0.5, 0.75, 1].map((frac) => {
                const y = padTop + frac * plotH;
                return (
                  <line
                    key={frac}
                    x1={padLeft}
                    y1={y}
                    x2={padLeft + plotW}
                    y2={y}
                    stroke={frac === 1 ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.05)'}
                    strokeDasharray={frac === 1 ? undefined : '3 3'}
                  />
                );
              })}

            {primaryArea && <path d={primaryArea} fill={`url(#${gradId})`} />}
            {secondaryArea && <path d={secondaryArea} fill={`url(#${secGradId})`} />}

            {secondaryPath && (
              <path
                d={secondaryPath}
                fill="none"
                stroke={secondaryColor}
                strokeWidth="1.8"
                strokeDasharray={secondaryDashed ? '4 2' : undefined}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {primaryPath && (
              <path
                d={primaryPath}
                fill="none"
                stroke={color}
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Active/Now Crosshair */}
            {data.length > 1 && (
              <line
                x1={padLeft + (displayIdx / (data.length - 1)) * plotW}
                y1={padTop}
                x2={padLeft + (displayIdx / (data.length - 1)) * plotW}
                y2={padTop + plotH}
                stroke={color}
                strokeOpacity="0.28"
                strokeDasharray="2 2"
              />
            )}

            {/* Pulsing Live Tip */}
            {hoverIdx === null && lastPt && (
              <g>
                <circle
                  cx={lastPt[0]}
                  cy={lastPt[1]}
                  r="6"
                  fill={color}
                  fillOpacity="0.22"
                  className="animate-ping"
                  style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                />
                <circle cx={lastPt[0]} cy={lastPt[1]} r="3.5" fill={color} />
              </g>
            )}
            {hoverIdx === null && lastSecPt && (
              <circle cx={lastSecPt[0]} cy={lastSecPt[1]} r="3" fill={secondaryColor} />
            )}
          </svg>
        </div>
      </div>

      {showGrid && activeVal !== undefined && (
        <div className="pointer-events-none absolute top-1 right-2 flex flex-col gap-0.5 rounded-lg border border-white/[0.08] bg-[#162033]/95 px-2.5 py-1.5 font-mono text-[11px] text-[#EAF0FA] shadow-xl backdrop-blur-md">
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
            <span>
              {hoverIdx !== null ? '' : 'Now: '}
              {label} {activeVal.toFixed(1)} {unit}
            </span>
          </div>
          {activeSecVal !== undefined && (
            <div className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: secondaryColor }} />
              <span>
                {hoverIdx !== null ? '' : 'Now: '}
                {secondaryLabel} {activeSecVal.toFixed(1)} {unit}
              </span>
            </div>
          )}
        </div>
      )}

      <div className={`mt-1 flex justify-between ${showGrid ? 'pl-8' : 'pl-1'} pr-1 font-mono text-[10px] text-[#62718C]`}>
        <span>-{Math.max(1, Math.round(data.length / 60))}m</span>
        <span>Max {cleanMax.toFixed(1)} {unit}</span>
        <span style={{ color }}>Now</span>
      </div>
    </div>
  );
};

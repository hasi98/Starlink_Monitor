import React, { useMemo, useState } from 'react';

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
}

export const LiveChart: React.FC<LiveChartProps> = ({
  data,
  secondaryData,
  color = '#38bdf8',
  secondaryColor = '#a855f7',
  height = 140,
  unit = '',
  label = 'Primary',
  secondaryLabel = 'Secondary',
  maxOverride,
  showGrid = true,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 600;
  const padTop = 10;
  const padBottom = 8;

  const { primaryPath, primaryArea, secondaryPath, maxVal } = useMemo(() => {
    const combined = secondaryData ? [...data, ...secondaryData] : data;
    const rawMax = maxOverride ?? Math.max(...combined, 1);
    const maxV = rawMax <= 0 ? 1 : rawMax * 1.12;

    const buildPath = (arr: number[]) => {
      if (arr.length === 0) return { line: '', area: '' };
      if (arr.length === 1) {
        const y = height - padBottom - (arr[0] / maxV) * (height - padTop - padBottom);
        return {
          line: `M 0 ${y} L ${width} ${y}`,
          area: `M 0 ${height - padBottom} L 0 ${y} L ${width} ${y} L ${width} ${height - padBottom} Z`,
        };
      }
      const step = width / (arr.length - 1);
      const pts = arr.map((v, i) => {
        const x = i * step;
        const clamped = Math.max(0, v);
        const y = height - padBottom - (clamped / maxV) * (height - padTop - padBottom);
        return [x, y] as const;
      });
      const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
      const area = `${line} L ${width} ${height - padBottom} L 0 ${height - padBottom} Z`;
      return { line, area };
    };

    const p = buildPath(data);
    const s = secondaryData ? buildPath(secondaryData) : { line: '', area: '' };
    return { primaryPath: p.line, primaryArea: p.area, secondaryPath: s.line, maxVal: maxV };
  }, [data, secondaryData, height, maxOverride]);

  const gradId = useMemo(() => `grad-${Math.random().toString(36).slice(2, 9)}`, []);

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (data.length < 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.round(relX * (data.length - 1));
    setHoverIdx(idx);
  };

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="w-full overflow-visible"
        style={{ height }}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.32" />
            <stop offset="100%" stopColor={color} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {showGrid &&
          [0.25, 0.5, 0.75].map((frac) => {
            const y = padTop + frac * (height - padTop - padBottom);
            return (
              <line
                key={frac}
                x1={0}
                y1={y}
                x2={width}
                y2={y}
                stroke="rgba(148, 163, 184, 0.1)"
                strokeDasharray="3 3"
              />
            );
          })}

        {primaryArea && <path d={primaryArea} fill={`url(#${gradId})`} />}
        {secondaryPath && (
          <path d={secondaryPath} fill="none" stroke={secondaryColor} strokeWidth="2" strokeLinejoin="round" />
        )}
        {primaryPath && (
          <path d={primaryPath} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" />
        )}

        {hoverIdx !== null && data.length > 1 && (
          <line
            x1={(hoverIdx / (data.length - 1)) * width}
            y1={padTop}
            x2={(hoverIdx / (data.length - 1)) * width}
            y2={height - padBottom}
            stroke="rgba(226, 232, 240, 0.35)"
            strokeWidth="1"
          />
        )}
      </svg>

      {hoverIdx !== null && data[hoverIdx] !== undefined && (
        <div className="pointer-events-none absolute top-1 right-2 rounded-md border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 text-[11px] text-slate-200 shadow-lg backdrop-blur">
          <span className="font-medium" style={{ color }}>
            {label}: {data[hoverIdx].toFixed(1)} {unit}
          </span>
          {secondaryData && secondaryData[hoverIdx] !== undefined && (
            <span className="ml-2.5 font-medium" style={{ color: secondaryColor }}>
              {secondaryLabel}: {secondaryData[hoverIdx].toFixed(1)} {unit}
            </span>
          )}
        </div>
      )}

      <div className="mt-1 flex justify-between text-[10px] text-slate-500">
        <span>-{Math.max(1, Math.round(data.length / 60))}m</span>
        <span>Max {(maxVal / 1.12).toFixed(1)} {unit}</span>
        <span>Now</span>
      </div>
    </div>
  );
};

import React from 'react';
import { AppSettings, StarlinkSnapshot, TaskbarMetricId } from '../types/starlink';
import { formatSpeed, formatUptime } from '../utils/format';

interface TaskbarViewProps {
  snapshot: StarlinkSnapshot;
  settings: AppSettings;
}

function formatLine(id: TaskbarMetricId, snapshot: StarlinkSnapshot): { prefix: string; value: string } {
  switch (id) {
    case 'downlink': {
      const s = formatSpeed(snapshot.downlinkBps);
      return { prefix: 'D:', value: `${s.value} ${s.unit}` };
    }
    case 'uplink': {
      const s = formatSpeed(snapshot.uplinkBps);
      return { prefix: 'U:', value: `${s.value} ${s.unit}` };
    }
    case 'ping':
      return {
        prefix: 'L:',
        value: snapshot.popPingLatencyMs > 0 ? `${Math.round(snapshot.popPingLatencyMs)} ms` : '-- ms',
      };
    case 'power':
      return {
        prefix: 'P:',
        value: snapshot.powerWatts > 0 ? `${snapshot.powerWatts.toFixed(1)} W` : '-- W',
      };
    case 'uptime':
      return {
        prefix: 'T:',
        value: formatUptime(snapshot.uptimeSeconds).split(' ').slice(0, 2).join(' '),
      };
    case 'obstruction':
      return {
        prefix: 'O:',
        value: `${(snapshot.obstruction.fractionObstructed * 100).toFixed(2)}%`,
      };
  }
}

export const TaskbarView: React.FC<TaskbarViewProps> = ({ snapshot, settings }) => {
  const metrics = (
    settings.taskbarMetrics.length > 0 ? settings.taskbarMetrics : ['downlink', 'power']
  ).slice(0, 2) as TaskbarMetricId[];

  const tooltip = `Starlink (${snapshot.state}) — Drag to position on taskbar`;

  return (
    <div
      className="app-drag flex h-full w-full flex-col justify-center bg-transparent px-1.5 text-[11px] leading-[15px] text-white"
      style={{ textShadow: '0 1px 2px rgba(0,0,0,0.95), 0 0 4px rgba(0,0,0,0.75)' }}
      title={tooltip}
    >
      {metrics.map((m) => {
        const { prefix, value } = formatLine(m, snapshot);
        return (
          <div key={m} className="flex items-center justify-between gap-2 font-mono">
            <span className="font-semibold text-slate-300">{prefix}</span>
            <span className="font-semibold text-white tabular-nums">{value}</span>
          </div>
        );
      })}
    </div>
  );
};

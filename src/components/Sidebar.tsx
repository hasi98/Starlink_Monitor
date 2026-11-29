import React from 'react';
import {
  Activity,
  Compass,
  Eye,
  Gamepad2,
  Gauge,
  LayoutDashboard,
  Router,
  Settings,
  Zap,
} from 'lucide-react';
import { StarlinkSnapshot } from '../types/starlink';
import { formatHardwareName, formatUptime } from '../utils/format';

export type NavTab =
  | 'overview'
  | 'speedtest'
  | 'gaming'
  | 'usage'
  | 'statistics'
  | 'obstructions'
  | 'alignment'
  | 'dish'
  | 'settings';

interface SidebarProps {
  active: NavTab;
  onSelect: (tab: NavTab) => void;
  snapshot: StarlinkSnapshot;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'speedtest', label: 'Speed Test', icon: Gauge },
  { id: 'gaming', label: 'Gaming', icon: Gamepad2 },
  { id: 'usage', label: 'Data & Energy', icon: Zap },
  { id: 'statistics', label: 'Statistics', icon: Activity },
  { id: 'obstructions', label: 'Obstructions', icon: Eye },
  { id: 'alignment', label: 'Alignment', icon: Compass },
  { id: 'dish', label: 'Network & Dish', icon: Router },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({ active, onSelect, snapshot }) => {
  return (
    <aside className="flex w-56 shrink-0 flex-col justify-between border-r border-slate-800/80 bg-[#070b14]/80 p-3">
      <nav className="space-y-1">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = active === id;
          return (
            <button
              key={id}
              onClick={() => onSelect(id)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${
                isActive
                  ? 'bg-slate-800/90 text-white shadow-sm ring-1 ring-slate-700/70'
                  : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-200'
              }`}
            >
              <Icon className={`h-4 w-4 ${isActive ? 'text-sky-400' : 'text-slate-500'}`} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3 text-xs">
        <div className="flex items-center justify-between text-slate-400">
          <span>Dish Uptime</span>
          <span className="font-mono text-slate-200">{formatUptime(snapshot.uptimeSeconds)}</span>
        </div>
        <div className="mt-1.5 flex items-center justify-between text-slate-400">
          <span>Model</span>
          <span className="truncate max-w-[125px] text-slate-200" title={formatHardwareName(snapshot.deviceInfo.hardwareVersion)}>
            {formatHardwareName(snapshot.deviceInfo.hardwareVersion)}
          </span>
        </div>
        <div className="mt-1.5 flex items-center justify-between text-slate-400">
          <span>Country</span>
          <span className="font-mono text-slate-200">{snapshot.deviceInfo.countryCode}</span>
        </div>
      </div>
    </aside>
  );
};

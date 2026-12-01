import React from 'react';
import {
  Activity,
  Compass,
  Eye,
  Gamepad2,
  Gauge,
  LayoutDashboard,
  Radar,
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
  version?: string;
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

export const Sidebar: React.FC<SidebarProps> = ({ active, onSelect, snapshot, version }) => {
  return (
    <aside className="flex h-full w-56 shrink-0 flex-col justify-between overflow-y-auto border-r border-white/[0.06] bg-[#0A0F18] p-2.5">
      <div className="space-y-2.5">
        {/* Unit Badge */}
        <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#0F1623] px-2.5 py-2">
          <div className="flex items-center gap-2">
            <Radar className="h-4 w-4 text-[#8ED5FF]" />
            <div className="flex flex-col leading-tight">
              <span className="font-mono text-[11px] font-semibold tracking-wider text-[#EAF0FA]">
                STARLINK
              </span>
              <span className="font-mono text-[9px] tracking-wider text-[#62718C]">
                TELEMETRY UNIT
              </span>
            </div>
          </div>
          <span className="rounded bg-[#162033] px-1.5 py-0.5 font-mono text-[10px] text-[#8ED5FF]">
            v{version || '1.2.0'}
          </span>
        </div>

        {/* Navigation Links */}
        <nav className="space-y-0.5">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive = active === id;
            return (
              <button
                key={id}
                onClick={() => onSelect(id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[12.5px] transition ${
                  isActive
                    ? 'border-l-2 border-[#8ED5FF] bg-[#162033] font-semibold text-[#8ED5FF]'
                    : 'border-l-2 border-transparent text-[#9AA8C0] hover:bg-[#0F1623] hover:text-[#EAF0FA]'
                }`}
              >
                <Icon className={`h-4 w-4 ${isActive ? 'text-[#8ED5FF]' : 'text-[#62718C]'}`} />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Telemetry Unit Card */}
      <div className="mt-3 shrink-0 rounded-lg border border-white/[0.06] bg-[#0F1623] p-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#62718C]">
            Dish Uptime
          </span>
          <span className="font-mono text-[11px] font-semibold text-[#8ED5FF]">
            {formatUptime(snapshot.uptimeSeconds)}
          </span>
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[#9AA8C0]">
          <span
            className="max-w-[132px] truncate text-[11.5px]"
            title={formatHardwareName(snapshot.deviceInfo.hardwareVersion)}
          >
            {formatHardwareName(snapshot.deviceInfo.hardwareVersion).replace('Starlink ', '')}
          </span>
          <span className="flex items-center gap-1.5 font-mono text-[11px] text-[#EAF0FA]">
            <span>{snapshot.deviceInfo.countryCode || '--'}</span>
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                snapshot.reachable ? 'bg-[#34D399]' : 'bg-[#FB7185]'
              }`}
            />
          </span>
        </div>
      </div>
    </aside>
  );
};

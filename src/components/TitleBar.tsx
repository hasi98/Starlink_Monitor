import React from 'react';
import { Minus, Square, X, PictureInPicture2, Satellite } from 'lucide-react';
import { AppSettings, StarlinkSnapshot } from '../types/starlink';
import { getStateTheme } from '../utils/format';

interface TitleBarProps {
  snapshot: StarlinkSnapshot;
  settings: AppSettings;
  onToggleWidget: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  snapshot,
  settings,
  onToggleWidget,
}) => {
  const theme = getStateTheme(snapshot.state);
  const ping = snapshot.popPingLatencyMs > 0 ? `${Math.round(snapshot.popPingLatencyMs)}ms` : null;

  return (
    <header className="app-drag flex h-9 shrink-0 select-none items-center justify-between border-b border-white/[0.06] bg-[#0A0F18] px-3">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5">
          <Satellite className="h-4 w-4 text-[#8ED5FF]" />
          <span className="font-mono text-[11px] font-semibold tracking-wider text-[#EAF0FA] uppercase">
            Starlink Monitor
          </span>
        </div>

        <div className="h-3 w-px bg-white/[0.1]" />

        <div
          className={`inline-flex h-5 items-center gap-1.5 rounded-full border px-2 font-mono text-[11px] font-medium ${theme.badge}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${theme.dot} animate-pulse`} />
          <span>
            {theme.label}
            {ping ? ` · ${ping}` : ''}
          </span>
        </div>
      </div>

      <div className="app-no-drag flex items-center gap-2">
        <button
          onClick={onToggleWidget}
          title={settings.widgetVisible ? 'Hide Desktop Widget' : 'Show Desktop Widget'}
          className={`flex h-6 items-center gap-1.5 rounded-md border px-2 font-mono text-[11px] transition ${
            settings.widgetVisible
              ? 'border-[#38BDF8]/40 bg-[#38BDF8]/15 text-[#8ED5FF]'
              : 'border-white/[0.06] bg-[#0F1623] text-[#9AA8C0] hover:bg-[#162033] hover:text-[#EAF0FA]'
          }`}
        >
          <PictureInPicture2 className="h-3 w-3" />
          <span>Widget</span>
        </button>

        <div className="ml-1 flex items-center gap-0.5 border-l border-white/[0.08] pl-2">
          <button
            onClick={() => window.starlinkAPI.minimizeWindow()}
            className="flex h-6 w-7 items-center justify-center rounded text-[#9AA8C0] transition hover:bg-[#162033] hover:text-[#EAF0FA]"
            title="Minimize"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => window.starlinkAPI.maximizeWindow()}
            className="flex h-6 w-7 items-center justify-center rounded text-[#9AA8C0] transition hover:bg-[#162033] hover:text-[#EAF0FA]"
            title="Maximize"
          >
            <Square className="h-3 w-3" />
          </button>
          <button
            onClick={() => window.starlinkAPI.closeWindow()}
            className="flex h-6 w-7 items-center justify-center rounded text-[#9AA8C0] transition hover:bg-[#FB7185]/20 hover:text-[#FB7185]"
            title={settings.minimizeToTray ? 'Minimize to Tray' : 'Close'}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};

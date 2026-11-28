import React from 'react';
import { Minus, Square, X, PictureInPicture2, Satellite } from 'lucide-react';
import { AppSettings, DataSourceMode, StarlinkSnapshot } from '../types/starlink';
import { getStateTheme } from '../utils/format';

interface TitleBarProps {
  snapshot: StarlinkSnapshot;
  settings: AppSettings;
  onChangeMode: (mode: DataSourceMode) => void;
  onToggleWidget: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  snapshot,
  settings,
  onChangeMode,
  onToggleWidget,
}) => {
  const theme = getStateTheme(snapshot.state);

  return (
    <header className="app-drag flex h-11 shrink-0 items-center justify-between border-b border-slate-800/80 bg-[#070b14]/95 px-4 backdrop-blur">
      <div className="flex items-center gap-3">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800/90 ring-1 ring-slate-700/70">
          <Satellite className="h-4 w-4 text-sky-400" />
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-sm font-semibold tracking-wide text-slate-100">STARLINK MONITOR</span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wider ${theme.badge}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${theme.dot} animate-pulse`} />
            {theme.label}
          </span>
        </div>
      </div>

      <div className="app-no-drag flex items-center gap-2">
        <div className="flex items-center rounded-lg border border-slate-800 bg-slate-900/80 p-0.5 text-[11px]">
          {(['auto', 'live', 'demo'] as DataSourceMode[]).map((m) => (
            <button
              key={m}
              onClick={() => onChangeMode(m)}
              className={`rounded-md px-2.5 py-1 font-medium capitalize transition ${
                settings.dataSource === m
                  ? 'bg-slate-700/80 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <button
          onClick={onToggleWidget}
          title={settings.widgetVisible ? 'Hide Desktop Widget' : 'Show Desktop Widget'}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
            settings.widgetVisible
              ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
              : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-200'
          }`}
        >
          <PictureInPicture2 className="h-3.5 w-3.5" />
          <span>Widget</span>
        </button>

        <div className="ml-2 flex items-center gap-0.5 border-l border-slate-800 pl-2">
          <button
            onClick={() => window.starlinkAPI.minimizeWindow()}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            title="Minimize"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => window.starlinkAPI.maximizeWindow()}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            title="Maximize"
          >
            <Square className="h-3 w-3" />
          </button>
          <button
            onClick={() => window.starlinkAPI.closeWindow()}
            className="rounded-md p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
            title={settings.minimizeToTray ? 'Minimize to Tray' : 'Close'}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};

import React, { useEffect, useState } from 'react';
import { AppSettings, DishAction, StarlinkSnapshot } from './types/starlink';
import { TitleBar } from './components/TitleBar';
import { NavTab, Sidebar } from './components/Sidebar';
import { OverviewPage } from './components/OverviewPage';
import { SpeedTestPage } from './components/SpeedTestPage';
import { GamingPage } from './components/GamingPage';
import { DataEnergyPage } from './components/DataEnergyPage';
import { StatisticsPage } from './components/StatisticsPage';
import { ObstructionsPage } from './components/ObstructionsPage';
import { AlignmentPage } from './components/AlignmentPage';
import { NetworkDishPage } from './components/NetworkDishPage';
import { SettingsPage } from './components/SettingsPage';
import { WidgetView } from './components/WidgetView';
import { PopoverView } from './components/PopoverView';

export const App: React.FC = () => {
  const isWidget = window.location.hash === '#widget';
  const isPopover = window.location.hash === '#popover';
  const [snapshot, setSnapshot] = useState<StarlinkSnapshot | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');

  useEffect(() => {
    void window.starlinkAPI.getSnapshot().then(setSnapshot);
    void window.starlinkAPI.getSettings().then(setSettings);
    const unsubTelemetry = window.starlinkAPI.onTelemetry((next) => {
      setSnapshot(next);
    });
    const unsubSettings = window.starlinkAPI.onSettingsUpdate((next) => {
      setSettings(next);
    });
    return () => {
      unsubTelemetry();
      unsubSettings();
    };
  }, []);

  if (!snapshot || !settings) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#050811] text-sm text-slate-400">
        Connecting to Starlink telemetry...
      </div>
    );
  }

  if (isPopover) {
    return <PopoverView snapshot={snapshot} />;
  }

  if (isWidget) {
    return <WidgetView snapshot={snapshot} initialCompact={settings.widgetCompact} />;
  }

  const handleUpdateSettings = async (partial: Partial<AppSettings>) => {
    const next = await window.starlinkAPI.updateSettings(partial);
    setSettings(next);
  };

  const handleToggleWidget = async () => {
    const visible = await window.starlinkAPI.toggleWidget();
    setSettings((prev) => (prev ? { ...prev, widgetVisible: visible } : prev));
  };

  const handleDishAction = (action: DishAction) => {
    return window.starlinkAPI.sendDishAction(action);
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#050811] text-slate-100">
      <TitleBar
        snapshot={snapshot}
        settings={settings}
        onToggleWidget={() => void handleToggleWidget()}
      />

      <div className="flex min-h-0 flex-1">
        <Sidebar active={activeTab} onSelect={setActiveTab} snapshot={snapshot} />

        <main key={activeTab} className="animate-page-in flex-1 overflow-y-auto p-6">
          {activeTab === 'overview' && (
            <OverviewPage snapshot={snapshot} onNavigate={(tab) => setActiveTab(tab)} />
          )}
          {activeTab === 'speedtest' && <SpeedTestPage />}
          {activeTab === 'gaming' && (
            <GamingPage snapshot={snapshot} settings={settings} onUpdateSettings={handleUpdateSettings} />
          )}
          {activeTab === 'usage' && (
            <DataEnergyPage snapshot={snapshot} settings={settings} onUpdateSettings={handleUpdateSettings} />
          )}
          {activeTab === 'statistics' && <StatisticsPage snapshot={snapshot} />}
          {activeTab === 'obstructions' && (
            <ObstructionsPage snapshot={snapshot} onAction={(a) => void handleDishAction(a)} />
          )}
          {activeTab === 'alignment' && (
            <AlignmentPage snapshot={snapshot} onOpenSkyView={() => setActiveTab('obstructions')} />
          )}
          {activeTab === 'dish' && (
            <NetworkDishPage snapshot={snapshot} onAction={handleDishAction} />
          )}
          {activeTab === 'settings' && (
            <SettingsPage
              settings={settings}
              snapshot={snapshot}
              onUpdate={handleUpdateSettings}
              onAction={handleDishAction}
            />
          )}
        </main>
      </div>
    </div>
  );
};

export default App;

import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Gauge, Globe, Laptop, Play, Router, Square } from 'lucide-react';
import { SpeedTestProgress, SpeedTestResult, SpeedTestTarget } from '../types/starlink';

const HISTORY_KEY = 'starlink_speedtest_history_v1';

const PROVIDERS: { id: SpeedTestTarget; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'cloudflare', label: 'Cloudflare', icon: Laptop },
  { id: 'mlab', label: 'M-Lab (Google)', icon: Globe },
  { id: 'fast', label: 'Fast.com (Netflix)', icon: Globe },
  { id: 'router', label: 'Starlink Router', icon: Router },
];

function providerLabel(id: SpeedTestTarget | string): string {
  switch (id) {
    case 'cloudflare':
    case 'device':
      return 'Cloudflare';
    case 'mlab':
      return 'M-Lab (Google)';
    case 'fast':
      return 'Fast.com (Netflix)';
    case 'router':
      return 'Starlink Router';
    default:
      return String(id);
  }
}

function loadHistory(): SpeedTestResult[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? (JSON.parse(raw) as SpeedTestResult[]) : [];
  } catch {
    return [];
  }
}

export const SpeedTestPage: React.FC = () => {
  const [target, setTarget] = useState<SpeedTestTarget>('cloudflare');
  const [progress, setProgress] = useState<SpeedTestProgress>({
    running: false,
    target: 'cloudflare',
    phase: 'idle',
    progressPct: 0,
    currentMbps: 0,
    latencyMs: null,
    downloadMbps: null,
    uploadMbps: null,
  });
  const [history, setHistory] = useState<SpeedTestResult[]>(loadHistory);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);

  useEffect(() => {
    const unsub = window.starlinkAPI.onSpeedTestProgress((p) => {
      setProgress(p);
      if (p.error) setErrorMsg(p.error);
    });
    return unsub;
  }, []);

  const handleStart = async () => {
    setErrorMsg(null);
    setProgress({
      running: true,
      target,
      phase: 'latency',
      progressPct: 3,
      currentMbps: 0,
      latencyMs: null,
      downloadMbps: null,
      uploadMbps: null,
    });

    try {
      const res = await window.starlinkAPI.runSpeedTest(target);
      const nextHistory = [res, ...history].slice(0, 12);
      setHistory(nextHistory);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(nextHistory));
      } catch {
        // ignore storage errors
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCancel = () => {
    void window.starlinkAPI.cancelSpeedTest();
    setProgress((prev) => ({ ...prev, running: false, phase: 'idle', progressPct: 0 }));
  };

  const phaseLabel =
    progress.phase === 'latency'
      ? 'Measuring Latency...'
      : progress.phase === 'download'
        ? target === 'router'
          ? 'Running Router Speed Test...'
          : 'Testing Download Speed...'
        : progress.phase === 'upload'
          ? 'Testing Upload Speed...'
          : progress.phase === 'complete'
            ? 'Speed Test Complete'
            : 'Ready to Test';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Internet Speed Test</h1>
          <p className="text-sm text-slate-400">
            Test real-world throughput from your PC or directly from the Starlink router
          </p>
        </div>

        <div className="flex flex-wrap items-center rounded-xl border border-slate-800 bg-slate-900/80 p-1 text-xs">
          {PROVIDERS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              disabled={progress.running}
              onClick={() => setTarget(id)}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition ${
                target === id
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Main Speed Test Card */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div
              className={`text-xs font-semibold tracking-wider uppercase ${
                progress.phase === 'upload'
                  ? 'text-violet-400'
                  : progress.phase === 'latency'
                    ? 'text-emerald-400'
                    : 'text-sky-400'
              }`}
            >
              {phaseLabel}
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span
                className={`text-4xl font-bold tracking-tight ${
                  progress.phase === 'upload'
                    ? 'text-violet-300'
                    : progress.phase === 'latency'
                      ? 'text-emerald-300'
                      : progress.phase === 'download' || progress.downloadMbps !== null
                        ? 'text-sky-300'
                        : 'text-white'
                }`}
              >
                {progress.running && progress.currentMbps > 0
                  ? progress.currentMbps.toFixed(1)
                  : progress.downloadMbps !== null
                    ? progress.downloadMbps.toFixed(1)
                    : '--'}
              </span>
              <span className="text-sm text-slate-400">Mbps</span>
            </div>
          </div>

          {!progress.running ? (
            <button
              onClick={() => void handleStart()}
              className="flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-sky-500/20 transition hover:bg-sky-400"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Start Speed Test</span>
            </button>
          ) : (
            <button
              onClick={handleCancel}
              className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-5 py-3 text-sm font-semibold text-rose-300 transition hover:bg-rose-500/25"
            >
              <Square className="h-4 w-4 fill-current" />
              <span>Stop</span>
            </button>
          )}
        </div>

        {/* Progress bar */}
        <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-200 ${
              progress.phase === 'upload'
                ? 'bg-gradient-to-r from-violet-500 to-fuchsia-400'
                : 'bg-gradient-to-r from-sky-400 to-emerald-400'
            }`}
            style={{ width: `${Math.min(100, Math.max(0, progress.progressPct))}%` }}
          />
        </div>

        {/* 4 Result Metrics */}
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-xl bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>DOWNLOAD</span>
              <ArrowDown className="h-4 w-4 text-sky-400" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-sky-300">
              {progress.downloadMbps !== null ? `${progress.downloadMbps.toFixed(1)}` : '--'}{' '}
              <span className="text-xs font-normal text-slate-400">Mbps</span>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>UPLOAD</span>
              <ArrowUp className="h-4 w-4 text-violet-400" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-violet-300">
              {progress.uploadMbps !== null ? `${progress.uploadMbps.toFixed(1)}` : '--'}{' '}
              <span className="text-xs font-normal text-slate-400">Mbps</span>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>IDLE / LOADED PING</span>
              <Gauge className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-emerald-300">
              {progress.latencyMs !== null ? `${Math.round(progress.latencyMs)}` : '--'}
              {progress.loadedLatencyMs ? (
                <span className="text-sm font-normal text-amber-300">
                  {' '}/ {Math.round(progress.loadedLatencyMs)}
                </span>
              ) : null}{' '}
              <span className="text-xs font-normal text-slate-400">ms</span>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>BUFFERBLOAT</span>
              <Gauge className="h-4 w-4 text-amber-400" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-amber-300">
              {progress.bufferbloatGrade ?? '--'}
            </div>
          </div>
        </div>
      </div>

      {/* History */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Recent Speed Tests</h2>
          <div className="flex items-center gap-2">
            {exportNote && <span className="text-xs text-emerald-300">{exportNote}</span>}
            {history.length > 0 && window.starlinkAPI.exportCsv && (
              <button
                onClick={async () => {
                  const rows = [
                    'Timestamp,Provider,Download_Mbps,Upload_Mbps,Latency_ms',
                    ...history.map(
                      (h) =>
                        `${new Date(h.timestamp).toISOString()},${providerLabel(h.target)},${h.downloadMbps.toFixed(2)},${h.uploadMbps.toFixed(2)},${Math.round(h.latencyMs)}`
                    ),
                  ].join('\n');
                  const res = await window.starlinkAPI.exportCsv!(`starlink-speedtests-${Date.now()}.csv`, rows);
                  if (res.ok) setExportNote('Saved to Downloads');
                }}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
            )}
          </div>
        </div>
        {history.length === 0 ? (
          <p className="text-sm text-slate-400">No speed tests recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2 font-medium">Time</th>
                  <th className="pb-2 font-medium">Source</th>
                  <th className="pb-2 font-medium">Download</th>
                  <th className="pb-2 font-medium">Upload</th>
                  <th className="pb-2 font-medium">Latency</th>
                  <th className="pb-2 font-medium">Bufferbloat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {history.map((h) => (
                  <tr key={h.id} className="text-slate-300">
                    <td className="py-2.5">{new Date(h.timestamp).toLocaleTimeString()}</td>
                    <td className="py-2.5">{providerLabel(h.target)}</td>
                    <td className="py-2.5 font-mono text-sky-300">{h.downloadMbps.toFixed(1)} Mbps</td>
                    <td className="py-2.5 font-mono text-violet-300">{h.uploadMbps.toFixed(1)} Mbps</td>
                    <td className="py-2.5 font-mono text-emerald-300">{Math.round(h.latencyMs)} ms</td>
                    <td className="py-2.5 font-mono text-amber-300">{h.bufferbloatGrade ?? '--'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

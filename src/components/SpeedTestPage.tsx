import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Gauge, Laptop, Play, Router, Square } from 'lucide-react';
import { SpeedTestProgress, SpeedTestResult, SpeedTestTarget } from '../types/starlink';

const HISTORY_KEY = 'starlink_speedtest_history_v1';

function loadHistory(): SpeedTestResult[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? (JSON.parse(raw) as SpeedTestResult[]) : [];
  } catch {
    return [];
  }
}

export const SpeedTestPage: React.FC = () => {
  const [target, setTarget] = useState<SpeedTestTarget>('device');
  const [progress, setProgress] = useState<SpeedTestProgress>({
    running: false,
    target: 'device',
    phase: 'idle',
    progressPct: 0,
    currentMbps: 0,
    latencyMs: null,
    downloadMbps: null,
    uploadMbps: null,
  });
  const [history, setHistory] = useState<SpeedTestResult[]>(loadHistory);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

        <div className="flex items-center rounded-xl border border-slate-800 bg-slate-900/80 p-1 text-xs">
          <button
            disabled={progress.running}
            onClick={() => setTarget('device')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
              target === 'device'
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Laptop className="h-3.5 w-3.5" />
            <span>Device (This PC)</span>
          </button>
          <button
            disabled={progress.running}
            onClick={() => setTarget('router')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
              target === 'router'
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Router className="h-3.5 w-3.5" />
            <span>Starlink Router</span>
          </button>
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
            <div className="text-xs font-semibold tracking-wider text-sky-400 uppercase">
              {phaseLabel}
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-4xl font-bold tracking-tight text-white">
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
            className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-200"
            style={{ width: `${Math.min(100, Math.max(0, progress.progressPct))}%` }}
          />
        </div>

        {/* 3 Result Metrics */}
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>DOWNLOAD</span>
              <ArrowDown className="h-4 w-4 text-sky-400" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-white">
              {progress.downloadMbps !== null ? `${progress.downloadMbps.toFixed(1)}` : '--'}{' '}
              <span className="text-xs font-normal text-slate-400">Mbps</span>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>UPLOAD</span>
              <ArrowUp className="h-4 w-4 text-violet-400" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-white">
              {progress.uploadMbps !== null ? `${progress.uploadMbps.toFixed(1)}` : '--'}{' '}
              <span className="text-xs font-normal text-slate-400">Mbps</span>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>LATENCY</span>
              <Gauge className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-white">
              {progress.latencyMs !== null ? `${Math.round(progress.latencyMs)}` : '--'}{' '}
              <span className="text-xs font-normal text-slate-400">ms</span>
            </div>
          </div>
        </div>
      </div>

      {/* History */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5">
        <h2 className="mb-3 text-sm font-semibold text-white">Recent Speed Tests</h2>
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
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {history.map((h) => (
                  <tr key={h.id} className="text-slate-300">
                    <td className="py-2.5">{new Date(h.timestamp).toLocaleTimeString()}</td>
                    <td className="py-2.5 capitalize">{h.target}</td>
                    <td className="py-2.5 font-mono text-sky-300">{h.downloadMbps.toFixed(1)} Mbps</td>
                    <td className="py-2.5 font-mono text-violet-300">{h.uploadMbps.toFixed(1)} Mbps</td>
                    <td className="py-2.5 font-mono text-emerald-300">{Math.round(h.latencyMs)} ms</td>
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

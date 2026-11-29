import React, { useMemo, useRef, useState } from 'react';
import { Activity, Gamepad2, Loader2, Play, Plus, ShieldCheck, Square, Wifi } from 'lucide-react';
import { AppSettings, StarlinkSnapshot } from '../types/starlink';
import { LiveChart } from './LiveChart';

interface GamingPageProps {
  snapshot: StarlinkSnapshot;
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
}

interface ServerNode {
  id: string;
  region: string;
  host: string;
  port: number;
}

interface GamePreset {
  id: string;
  name: string;
  servers: ServerNode[];
}

const REGION_ENDPOINTS = {
  sg: { region: 'Singapore', host: 'dynamodb.ap-southeast-1.amazonaws.com', port: 443 },
  bom: { region: 'Mumbai (India)', host: 'dynamodb.ap-south-1.amazonaws.com', port: 443 },
  bah: { region: 'Bahrain / Middle East', host: 'dynamodb.me-south-1.amazonaws.com', port: 443 },
  dxb: { region: 'Dubai (UAE)', host: 'dynamodb.me-central-1.amazonaws.com', port: 443 },
  tyo: { region: 'Tokyo (Japan)', host: 'dynamodb.ap-northeast-1.amazonaws.com', port: 443 },
  icn: { region: 'Seoul (Korea)', host: 'dynamodb.ap-northeast-2.amazonaws.com', port: 443 },
  hkg: { region: 'Hong Kong', host: 'dynamodb.ap-east-1.amazonaws.com', port: 443 },
  syd: { region: 'Sydney (Oceania)', host: 'dynamodb.ap-southeast-2.amazonaws.com', port: 443 },
  fra: { region: 'Frankfurt (EU Central)', host: 'dynamodb.eu-central-1.amazonaws.com', port: 443 },
  lhr: { region: 'London (EU West)', host: 'dynamodb.eu-west-2.amazonaws.com', port: 443 },
  par: { region: 'Paris (EU)', host: 'dynamodb.eu-west-3.amazonaws.com', port: 443 },
  arn: { region: 'Stockholm (EU North)', host: 'dynamodb.eu-north-1.amazonaws.com', port: 443 },
  iad: { region: 'US-East (Virginia)', host: 'dynamodb.us-east-1.amazonaws.com', port: 443 },
  ord: { region: 'US-Central (Ohio)', host: 'dynamodb.us-east-2.amazonaws.com', port: 443 },
  pdx: { region: 'US-West (Oregon)', host: 'dynamodb.us-west-2.amazonaws.com', port: 443 },
  gru: { region: 'São Paulo (SA)', host: 'dynamodb.sa-east-1.amazonaws.com', port: 443 },
};

function makeServers(gameId: string, keys: (keyof typeof REGION_ENDPOINTS)[]): ServerNode[] {
  return keys.map((k) => ({
    id: `${gameId}-${k}`,
    ...REGION_ENDPOINTS[k],
  }));
}

const GAMES: GamePreset[] = [
  {
    id: 'valorant',
    name: 'Valorant',
    servers: makeServers('val', ['sg', 'bom', 'tyo', 'hkg', 'syd', 'bah', 'fra', 'lhr', 'par', 'arn', 'iad', 'pdx', 'gru']),
  },
  {
    id: 'lol',
    name: 'League of Legends',
    servers: makeServers('lol', ['sg', 'tyo', 'syd', 'fra', 'lhr', 'ord', 'iad', 'gru']),
  },
  {
    id: 'cs2',
    name: 'CS2',
    servers: makeServers('cs2', ['sg', 'bom', 'dxb', 'tyo', 'hkg', 'syd', 'fra', 'lhr', 'arn', 'iad', 'pdx', 'gru']),
  },
  {
    id: 'dota2',
    name: 'Dota 2',
    servers: makeServers('dota2', ['sg', 'bom', 'dxb', 'tyo', 'syd', 'fra', 'arn', 'iad', 'pdx', 'gru']),
  },
  {
    id: 'fortnite',
    name: 'Fortnite',
    servers: makeServers('fn', ['bah', 'sg', 'tyo', 'syd', 'fra', 'lhr', 'iad', 'pdx', 'gru']),
  },
  {
    id: 'apex',
    name: 'Apex Legends',
    servers: makeServers('apex', ['sg', 'tyo', 'hkg', 'syd', 'bah', 'fra', 'lhr', 'iad', 'pdx', 'gru']),
  },
  {
    id: 'cod',
    name: 'Call of Duty',
    servers: makeServers('cod', ['sg', 'bom', 'dxb', 'tyo', 'syd', 'fra', 'lhr', 'iad', 'pdx', 'gru']),
  },
  {
    id: 'pubg',
    name: 'PUBG',
    servers: makeServers('pubg', ['sg', 'bom', 'tyo', 'icn', 'fra', 'iad', 'pdx', 'gru']),
  },
  {
    id: 'roblox',
    name: 'Roblox',
    servers: [
      { id: 'rblx-global', region: 'Roblox Global Edge', host: 'api.roblox.com', port: 443 },
      ...makeServers('rblx', ['sg', 'tyo', 'fra', 'iad', 'pdx']),
    ],
  },
  {
    id: 'minecraft',
    name: 'Minecraft',
    servers: [
      { id: 'mc-auth', region: 'Mojang Auth', host: 'sessionserver.mojang.com', port: 443 },
      { id: 'mc-hypixel', region: 'Hypixel (NA)', host: 'mc.hypixel.net', port: 25565 },
      ...makeServers('mc', ['sg', 'fra', 'iad', 'pdx']),
    ],
  },
  {
    id: 'dns',
    name: 'DNS Baseline',
    servers: [
      { id: 'dns-cf', region: 'Cloudflare (1.1.1.1)', host: '1.1.1.1', port: 443 },
      { id: 'dns-ggl', region: 'Google (8.8.8.8)', host: '8.8.8.8', port: 443 },
      { id: 'dns-q9', region: 'Quad9 (9.9.9.9)', host: '9.9.9.9', port: 443 },
    ],
  },
];

export const GamingPage: React.FC<GamingPageProps> = ({
  snapshot,
  settings,
  onUpdateSettings,
}) => {
  const [selectedGameId, setSelectedGameId] = useState<string>('valorant');
  const [pingMap, setPingMap] = useState<
    Record<string, { latencyMs: number | null; ok: boolean; minMs?: number; maxMs?: number; jitterMs?: number; lossPct?: number }>
  >({});
  const [testing, setTesting] = useState(false);
  const [activeServerId, setActiveServerId] = useState<string | null>(null);
  const [activeProgress, setActiveProgress] = useState<string | null>(null);
  const [deepResult, setDeepResult] = useState<{
    region: string;
    avgMs: number;
    minMs: number;
    maxMs: number;
    jitterMs: number;
    lossPct: number;
  } | null>(null);
  const [queuedIds, setQueuedIds] = useState<string[]>([]);
  const cancelRef = useRef(false);
  const [customHost, setCustomHost] = useState('');
  const [customPort, setCustomPort] = useState('443');
  const [customResults, setCustomResults] = useState<
    { label: string; latencyMs: number | null; ok: boolean }[]
  >([]);

  const pingStats = useMemo(() => {
    const arr = snapshot.history.pingLatencyMs.filter((v) => v > 0);
    if (arr.length === 0) {
      return { min: 0, avg: 0, max: 0, p99: 0, jitter: 0, spikes: 0 };
    }
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let spikes = 0;
    let diffSum = 0;
    for (let i = 0; i < arr.length; i++) {
      const v = arr[i];
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
      if (v > 100) spikes++;
      if (i > 0) diffSum += Math.abs(v - arr[i - 1]);
    }
    const sorted = [...arr].sort((a, b) => a - b);
    const p99 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))];
    return {
      min,
      avg: sum / arr.length,
      max,
      p99,
      jitter: arr.length > 1 ? diffSum / (arr.length - 1) : 0,
      spikes,
    };
  }, [snapshot.history.pingLatencyMs]);

  const obsPct = snapshot.obstruction.fractionObstructed * 100;
  const dropPct = snapshot.popPingDropRate * 100;

  let grade = 'Excellent';
  let gradeColor = 'text-emerald-300 border-emerald-500/40 bg-emerald-500/15';
  if (!snapshot.reachable || snapshot.state === 'DISCONNECTED' || snapshot.state === 'STOWED') {
    grade = 'Offline';
    gradeColor = 'text-rose-300 border-rose-500/40 bg-rose-500/15';
  } else if (dropPct > 2 || pingStats.jitter > 25 || obsPct > 5 || pingStats.avg > 110) {
    grade = 'Unstable';
    gradeColor = 'text-rose-300 border-rose-500/40 bg-rose-500/15';
  } else if (dropPct > 0.3 || pingStats.jitter > 12 || obsPct > 1.5 || pingStats.avg > 75) {
    grade = 'Fair';
    gradeColor = 'text-amber-300 border-amber-500/40 bg-amber-500/15';
  } else if (pingStats.avg > 55 || pingStats.jitter > 7) {
    grade = 'Good';
    gradeColor = 'text-sky-300 border-sky-500/40 bg-sky-500/15';
  }

  const activeGame = GAMES.find((g) => g.id === selectedGameId) ?? GAMES[0];

  const runGamePing = async () => {
    if (!window.starlinkAPI.pingTargets || testing) return;
    cancelRef.current = false;
    setTesting(true);
    const list = activeGame.servers;
    setQueuedIds(list.map((s) => s.id));

    try {
      for (const srv of list) {
        if (cancelRef.current) break;
        setActiveServerId(srv.id);
        setQueuedIds((prev) => prev.filter((id) => id !== srv.id));
        const samples: number[] = [];
        for (let i = 0; i < 3; i++) {
          if (cancelRef.current) break;
          setActiveProgress(`${i + 1}/3`);
          const res = await window.starlinkAPI.pingTargets!([{ id: srv.id, host: srv.host, port: srv.port }]);
          if (res[0]?.ok && res[0].latencyMs !== null) {
            samples.push(res[0].latencyMs);
          }
          if (i < 2) await new Promise((r) => setTimeout(r, 150));
        }
        const ok = samples.length > 0;
        const avg = ok ? samples.reduce((a, b) => a + b, 0) / samples.length : null;
        setPingMap((prev) => ({
          ...prev,
          [srv.id]: {
            latencyMs: avg,
            ok,
            minMs: ok ? Math.min(...samples) : undefined,
            maxMs: ok ? Math.max(...samples) : undefined,
          },
        }));
      }
    } finally {
      setActiveServerId(null);
      setActiveProgress(null);
      setQueuedIds([]);
      setTesting(false);
    }
  };

  const pingSingleServer10s = async (srv: ServerNode) => {
    if (!window.starlinkAPI.pingTargets || testing) return;
    cancelRef.current = false;
    setTesting(true);
    setActiveServerId(srv.id);
    setDeepResult(null);

    const samples: number[] = [];
    let totalProbes = 0;
    const totalSeconds = 10;

    try {
      for (let sec = 1; sec <= totalSeconds; sec++) {
        if (cancelRef.current) break;
        setActiveProgress(`${sec}/${totalSeconds}s`);
        totalProbes++;
        const t0 = performance.now();
        const res = await window.starlinkAPI.pingTargets([{ id: srv.id, host: srv.host, port: srv.port }]);
        if (res[0]?.ok && res[0].latencyMs !== null) {
          samples.push(res[0].latencyMs);
          const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
          setPingMap((prev) => ({
            ...prev,
            [srv.id]: { latencyMs: avg, ok: true },
          }));
        }
        const spent = performance.now() - t0;
        if (sec < totalSeconds && spent < 1000 && !cancelRef.current) {
          await new Promise((r) => setTimeout(r, 1000 - spent));
        }
      }

      if (samples.length > 0) {
        const avgMs = samples.reduce((a, b) => a + b, 0) / samples.length;
        const minMs = Math.min(...samples);
        const maxMs = Math.max(...samples);
        let diffSum = 0;
        for (let i = 1; i < samples.length; i++) {
          diffSum += Math.abs(samples[i] - samples[i - 1]);
        }
        const jitterMs = samples.length > 1 ? diffSum / (samples.length - 1) : 0;
        const lossPct = ((totalProbes - samples.length) / totalProbes) * 100;
        setDeepResult({ region: srv.region, avgMs, minMs, maxMs, jitterMs, lossPct });
        setPingMap((prev) => ({
          ...prev,
          [srv.id]: { latencyMs: avgMs, ok: true, minMs, maxMs, jitterMs, lossPct },
        }));
      } else {
        setPingMap((prev) => ({
          ...prev,
          [srv.id]: { latencyMs: null, ok: false, lossPct: 100 },
        }));
      }
    } finally {
      setActiveServerId(null);
      setActiveProgress(null);
      setTesting(false);
    }
  };

  const stopGamePing = () => {
    cancelRef.current = true;
  };

  const runCustomPing = async () => {
    const host = customHost.trim();
    const port = Math.max(1, Math.min(65535, Number(customPort) || 443));
    if (!host || !window.starlinkAPI.pingTargets) return;
    const res = await window.starlinkAPI.pingTargets([{ id: 'custom', host, port }]);
    if (res[0]) {
      setCustomResults((prev) => [
        { label: `${host}:${port}`, latencyMs: res[0].latencyMs, ok: res[0].ok },
        ...prev.slice(0, 5),
      ]);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Gaming & Latency Monitor</h1>
          <p className="text-sm text-slate-400">
            Jitter, spike tracking, satellite handoff stability, and live game server ping
          </p>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-800 bg-[#0b1120] px-3.5 py-2 text-xs">
          <Gamepad2 className="h-4 w-4 text-sky-400" />
          <span className="font-medium text-slate-200">Match Mode (Low Background Poll)</span>
          <input
            type="checkbox"
            checked={settings.gamingMode}
            onChange={(e) => void onUpdateSettings({ gamingMode: e.target.checked })}
            className="h-4 w-4 accent-sky-500"
          />
        </label>
      </div>

      {/* Gaming Grade + Jitter + Spike Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-4">
          <div className="text-[11px] font-medium text-slate-400">GAMING GRADE</div>
          <div className="mt-2">
            <span className={`inline-block rounded-lg border px-2.5 py-1 text-sm font-bold ${gradeColor}`}>
              {grade}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-4">
          <div className="text-[11px] font-medium text-slate-400">LIVE JITTER</div>
          <div className="mt-2 text-2xl font-bold text-sky-300">
            {pingStats.jitter.toFixed(1)} <span className="text-xs font-normal text-slate-400">ms</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-4">
          <div className="text-[11px] font-medium text-slate-400">P99 / MAX PING</div>
          <div className="mt-2 text-2xl font-bold text-emerald-300">
            {Math.round(pingStats.p99)} <span className="text-xs font-normal text-slate-400">/ {Math.round(pingStats.max)} ms</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-4">
          <div className="text-[11px] font-medium text-slate-400">SPIKES (&gt;100ms)</div>
          <div className="mt-2 text-2xl font-bold text-amber-300">{pingStats.spikes}</div>
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-4">
          <div className="text-[11px] font-medium text-slate-400">PACKET LOSS</div>
          <div className="mt-2 text-2xl font-bold text-rose-300">
            {dropPct.toFixed(1)} <span className="text-xs font-normal text-slate-400">%</span>
          </div>
        </div>
      </div>

      {/* Live Ping Chart + Stability Info */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 lg:col-span-8">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Activity className="h-4 w-4 text-emerald-400" />
              <span>Real-Time Ping Stability (ms)</span>
            </div>
            <span className="text-xs text-slate-400">
              Min {Math.round(pingStats.min)} • Avg {Math.round(pingStats.avg)} • Max {Math.round(pingStats.max)} ms
            </span>
          </div>
          <LiveChart data={snapshot.history.pingLatencyMs} color="#34d399" unit="ms" label="Ping" height={130} />
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-3 text-xs lg:col-span-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-sky-400" />
            <span>Handoff & Drop Risk</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Sky Obstruction</span>
            <span className="font-mono text-slate-200">{obsPct.toFixed(2)}%</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Recent Outages (15m)</span>
            <span className="font-mono text-slate-200">{snapshot.history.outages.length}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Satellite Switches</span>
            <span className="font-mono text-slate-200">
              {snapshot.history.outages.filter((o) => o.didSwitch).length}
            </span>
          </div>
          <p className="pt-1 text-[11px] text-slate-400 leading-relaxed">
            {obsPct < 0.5
              ? 'Clear sky view—minimal satellite handoff lag expected.'
              : 'Minor obstructions may cause brief rubber-banding during satellite handoffs.'}
          </p>
        </div>
      </div>

      {/* Game Server Regional Ping Tester */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Game Server Ping Tester</h2>
            <p className="text-xs text-slate-400">
              Scan all regions (3-probe avg) or click any region card for a 10-second stability test
            </p>
          </div>
          {!testing ? (
            <button
              onClick={() => void runGamePing()}
              className="flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Ping {activeGame.name} Regions</span>
            </button>
          ) : (
            <button
              onClick={stopGamePing}
              className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/25"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>Stop</span>
            </button>
          )}
        </div>

        {/* Game Selector Pills */}
        <div className="flex flex-wrap gap-1.5">
          {GAMES.map((g) => (
            <button
              key={g.id}
              disabled={testing}
              onClick={() => setSelectedGameId(g.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                selectedGameId === g.id
                  ? 'border-sky-500/50 bg-sky-500/20 text-sky-300'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              {g.name}
            </button>
          ))}
        </div>

        {/* Regional Server Results Grid */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {activeGame.servers.map((srv) => {
            const res = pingMap[srv.id];
            const isPinging = activeServerId === srv.id;
            const isQueued = queuedIds.includes(srv.id);
            const ms = res?.latencyMs;
            const color =
              ms === undefined || ms === null
                ? 'text-slate-400'
                : ms < 65
                  ? 'text-emerald-300'
                  : ms < 120
                    ? 'text-amber-300'
                    : 'text-rose-300';
            return (
              <button
                key={srv.id}
                disabled={testing}
                onClick={() => void pingSingleServer10s(srv)}
                title="Click for 10-second average & jitter test"
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                  isPinging
                    ? 'border-sky-500/60 bg-sky-500/10'
                    : 'border-slate-800/70 bg-slate-900/60 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2">
                  {isPinging ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                  ) : (
                    <Wifi className="h-3.5 w-3.5 text-slate-500" />
                  )}
                  <span className="font-medium text-slate-200">{srv.region}</span>
                </div>
                {isPinging ? (
                  <span className="font-mono text-sky-300">{activeProgress ?? 'Pinging...'}</span>
                ) : isQueued ? (
                  <span className="font-mono text-slate-500">Queued</span>
                ) : (
                  <span className={`font-mono font-semibold ${color}`}>
                    {res ? (res.ok && ms !== null ? `${Math.round(ms)} ms` : 'Timeout') : '-- ms'}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {deepResult && (
          <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-sky-300">
                10s Stability Test — {deepResult.region}
              </span>
              <div className="flex flex-wrap gap-4 font-mono text-slate-200">
                <span>Avg: <strong className="text-emerald-300">{deepResult.avgMs.toFixed(1)} ms</strong></span>
                <span>Min: {deepResult.minMs.toFixed(1)} ms</span>
                <span>Max: {deepResult.maxMs.toFixed(1)} ms</span>
                <span>Jitter: <strong className="text-sky-300">{deepResult.jitterMs.toFixed(1)} ms</strong></span>
                <span>Loss: <strong className={deepResult.lossPct > 0 ? 'text-rose-300' : 'text-emerald-300'}>{deepResult.lossPct.toFixed(0)}%</strong></span>
              </div>
            </div>
          </div>
        )}

        {/* Custom Server Ping */}
        <div className="border-t border-slate-800/80 pt-4">
          <div className="mb-2 text-xs font-medium text-slate-300">Custom Game Server / IP</div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={customHost}
              onChange={(e) => setCustomHost(e.target.value)}
              placeholder="Host or IP (e.g. play.example.com)"
              className="flex-1 min-w-[200px] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
            />
            <input
              type="number"
              value={customPort}
              onChange={(e) => setCustomPort(e.target.value)}
              placeholder="Port"
              className="w-24 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
            />
            <button
              onClick={() => void runCustomPing()}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <Plus className="h-3.5 w-3.5" /> Ping Server
            </button>
          </div>
          {customResults.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {customResults.map((c, i) => (
                <span
                  key={i}
                  className="rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1 font-mono text-xs text-slate-200"
                >
                  {c.label}:{' '}
                  <span className={c.ok ? 'text-emerald-300' : 'text-rose-300'}>
                    {c.ok && c.latencyMs !== null ? `${Math.round(c.latencyMs)} ms` : 'Timeout'}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

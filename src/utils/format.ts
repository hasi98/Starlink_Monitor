import { ConnectionState } from '../types/starlink';

export function formatSpeed(bps: number): { value: string; unit: string } {
  const mbps = bps / 1_000_000;
  if (mbps >= 100) return { value: mbps.toFixed(0), unit: 'Mbps' };
  if (mbps >= 10) return { value: mbps.toFixed(1), unit: 'Mbps' };
  if (mbps >= 1) return { value: mbps.toFixed(2), unit: 'Mbps' };
  const kbps = bps / 1000;
  return { value: kbps.toFixed(0), unit: 'Kbps' };
}

export function formatUptime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  return `${m}m ${sec}s`;
}

export function formatDurationNs(ns: number): string {
  const ms = ns / 1_000_000;
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const min = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return `${min}m ${rem}s`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  if (gb < 1024) return `${gb.toFixed(2)} GB`;
  return `${(gb / 1024).toFixed(2)} TB`;
}

export function formatHardwareName(raw: string): string {
  const s = raw.toLowerCase();
  if (!raw || raw === 'Unknown') return 'Starlink Dish';
  if (s.includes('mini')) return 'Starlink Mini';
  if (s.includes('hp') || s.includes('high_performance')) return 'Starlink High Performance';
  if (s.includes('rev4') || s.includes('catapult')) return 'Starlink Standard (Gen 3)';
  if (s.includes('rev3') || s.includes('rev2')) return 'Starlink Standard (Gen 2)';
  if (s.includes('rev1')) return 'Starlink Standard (Gen 1)';
  return raw;
}

export function formatOutageCause(cause: string): string {
  switch (cause) {
    case 'NO_SATS':
      return 'No Satellites';
    case 'NO_PINGS':
      return 'Signal Drop';
    case 'NO_DOWNLINK':
      return 'No Downlink';
    case 'OBSTRUCTED':
      return 'Obstructed';
    case 'THERMAL_SHUTDOWN':
      return 'Overheating';
    case 'BOOTING':
      return 'Rebooting';
    case 'STOWED':
      return 'Stowed';
    case 'UNKNOWN':
      return 'Brief Drop';
    default:
      return cause.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

export function formatFilterState(state: string): string {
  if (state === 'FILTER_CONVERGED') return 'Locked & Ready';
  if (state === 'FILTER_INITIALIZING' || state === 'FILTER_CONVERGING') return 'Calibrating';
  return state.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export function getStateTheme(state: ConnectionState): {
  label: string;
  dot: string;
  badge: string;
  glow: string;
  hex: string;
} {
  switch (state) {
    case 'ONLINE':
      return {
        label: 'ONLINE',
        dot: 'bg-emerald-400',
        badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        glow: 'from-emerald-500/20 via-emerald-500/5 to-transparent',
        hex: '#34d399',
      };
    case 'DEMO':
      return {
        label: 'DEMO MODE',
        dot: 'bg-sky-400',
        badge: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
        glow: 'from-sky-500/20 via-sky-500/5 to-transparent',
        hex: '#38bdf8',
      };
    case 'SEARCHING':
    case 'BOOTING':
      return {
        label: state,
        dot: 'bg-amber-400',
        badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        glow: 'from-amber-500/20 via-amber-500/5 to-transparent',
        hex: '#fbbf24',
      };
    case 'OBSTRUCTED':
      return {
        label: 'OBSTRUCTED',
        dot: 'bg-orange-400',
        badge: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
        glow: 'from-orange-500/20 via-orange-500/5 to-transparent',
        hex: '#fb923c',
      };
    case 'STOWED':
      return {
        label: 'STOWED',
        dot: 'bg-slate-400',
        badge: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
        glow: 'from-slate-500/15 via-slate-500/5 to-transparent',
        hex: '#94a3b8',
      };
    case 'DISCONNECTED':
      return {
        label: 'DISCONNECTED',
        dot: 'bg-rose-500',
        badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        glow: 'from-rose-500/20 via-rose-500/5 to-transparent',
        hex: '#f43f5e',
      };
  }
}

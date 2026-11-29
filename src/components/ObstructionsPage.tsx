import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, MapPin, RefreshCw, RotateCcw, Satellite } from 'lucide-react';
import { DishAction, SatelliteOrbitItem, StarlinkSnapshot } from '../types/starlink';
import { formatUptime } from '../utils/format';
import { dishModelFor } from './sky/dishMesh';
import { resolveObstructionFrame } from './sky/obstructionFrame';
import { buildSatellite } from './sky/satelliteGeometry';
import { type SatelliteSky } from './sky/satellitesHelper';
import { type SkySurvey } from './sky/skyGeometry';
import { createSkyScene, type SkyScene } from './sky/skyScene';

interface ObstructionsPageProps {
  snapshot: StarlinkSnapshot;
  onAction: (action: DishAction) => void;
}

const DEG2RAD = Math.PI / 180;
const EARTH_RADIUS_KM = 6371.0;
const MU_EARTH = 398600.4418;

function propagateEnu(
  sat: SatelliteOrbitItem,
  obsLatDeg: number,
  obsLonDeg: number,
  atMs: number
): { east: number; north: number; up: number; aKm: number } | null {
  const epochMs = Date.parse(sat.epoch.endsWith('Z') ? sat.epoch : `${sat.epoch}Z`);
  if (Number.isNaN(epochMs) || sat.meanMotion <= 0) return null;

  const dtSec = (atMs - epochMs) / 1000;
  const nRadPerSec = (sat.meanMotion * 2 * Math.PI) / 86400;
  const aKm = Math.cbrt(MU_EARTH / (nRadPerSec * nRadPerSec));

  const M = sat.meanAnomalyDeg * DEG2RAD + nRadPerSec * dtSec;
  const u = M + sat.argPerigeeDeg * DEG2RAD;
  const inc = sat.inclinationDeg * DEG2RAD;
  const raan = sat.raanDeg * DEG2RAD;

  const cosO = Math.cos(raan);
  const sinO = Math.sin(raan);
  const cosU = Math.cos(u);
  const sinU = Math.sin(u);
  const cosI = Math.cos(inc);
  const sinI = Math.sin(inc);

  const xEci = aKm * (cosO * cosU - sinO * sinU * cosI);
  const yEci = aKm * (sinO * cosU + cosO * sinU * cosI);
  const zEci = aKm * (sinU * sinI);

  const jd = atMs / 86400000 + 2440587.5;
  const gmst = ((280.46061837 + 360.98564736629 * (jd - 2451545.0)) % 360) * DEG2RAD;
  const cosG = Math.cos(gmst);
  const sinG = Math.sin(gmst);

  const xEcef = cosG * xEci + sinG * yEci;
  const yEcef = -sinG * xEci + cosG * yEci;
  const zEcef = zEci;

  const lat = obsLatDeg * DEG2RAD;
  const lon = obsLonDeg * DEG2RAD;
  const cosLat = Math.cos(lat);
  const sinLat = Math.sin(lat);
  const cosLon = Math.cos(lon);
  const sinLon = Math.sin(lon);

  const ox = EARTH_RADIUS_KM * cosLat * cosLon;
  const oy = EARTH_RADIUS_KM * cosLat * sinLon;
  const oz = EARTH_RADIUS_KM * sinLat;

  const dx = xEcef - ox;
  const dy = yEcef - oy;
  const dz = zEcef - oz;

  const east = -sinLon * dx + cosLon * dy;
  const north = -sinLat * cosLon * dx - sinLat * sinLon * dy + cosLat * dz;
  const up = cosLat * cosLon * dx + cosLat * sinLon * dy + sinLat * dz;
  return { east, north, up, aKm };
}

function propagateSatToSky(
  sat: SatelliteOrbitItem,
  obsLatDeg: number,
  obsLonDeg: number,
  nowMs: number
): SatelliteSky | null {
  const p0 = propagateEnu(sat, obsLatDeg, obsLonDeg, nowMs);
  if (!p0) return null;

  const rangeKm = Math.hypot(p0.east, p0.north, p0.up) || 1;
  const elevationDeg = Math.asin(p0.up / rangeKm) / DEG2RAD;
  if (elevationDeg < 5) return null;
  let azimuthDeg = Math.atan2(p0.east, p0.north) / DEG2RAD;
  if (azimuthDeg < 0) azimuthDeg += 360;

  const p1 = propagateEnu(sat, obsLatDeg, obsLonDeg, nowMs + 1000) ?? p0;
  return {
    name: sat.name,
    azimuthDeg,
    elevationDeg,
    rangeKm,
    altitudeKm: p0.aKm - EARTH_RADIUS_KM,
    sampledAtMs: nowMs,
    topocentric: {
      position: [p0.east, p0.north, p0.up],
      velocity: [p1.east - p0.east, p1.north - p0.north, p1.up - p0.up],
    },
  };
}

function buildSkySurvey(snapshot: StarlinkSnapshot): SkySurvey | null {
  const map = snapshot.obstructionMap;
  const gridSize = map?.numRows ?? 0;
  if (!map || !map.snr.length || !gridSize || map.numCols !== gridSize) return null;

  const kinds = new Uint8Array(gridSize * gridSize);
  for (let i = 0; i < map.snr.length; i++) {
    const usable = map.snr[i];
    if (usable < 0) {
      kinds[i] = 0; // unmapped
    } else {
      const obs = 1 - usable;
      if (obs <= 0.15) kinds[i] = 1; // clear
      else if (obs <= 0.65) kinds[i] = 2; // partial
      else kinds[i] = 3; // obstructed
    }
  }

  const dishModel = dishModelFor({
    deviceInfo: { hardwareVersion: snapshot.deviceInfo.hardwareVersion },
    alignmentStats: {
      hasActuators: snapshot.alignment.hasActuators ? 'HAS_ACTUATORS_YES' : 'HAS_ACTUATORS_NO',
    },
  });

  return {
    gridSize,
    maxThetaDeg: 80,
    kinds,
    boresightAzimuthDeg: snapshot.alignment.boresightAzimuthDeg,
    boresightElevationDeg: snapshot.alignment.boresightElevationDeg,
    dishModel,
    mapReferenceFrame: resolveObstructionFrame(
      map.mapReferenceFrame === 2 ? 'FRAME_UT' : 'FRAME_EARTH',
      dishModel
    ),
  };
}

export const ObstructionsPage: React.FC<ObstructionsPageProps> = ({ snapshot, onAction }) => {
  const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [scene, setScene] = useState<SkyScene | null>(null);

  const [satellites, setSatellites] = useState<SatelliteOrbitItem[]>([]);
  const [satError, setSatError] = useState<string | null>(null);
  const [locInput, setLocInput] = useState('6.9271, 79.8612');
  const [observer, setObserver] = useState<{ lat: number; lon: number; label: string }>({
    lat: 6.9271,
    lon: 79.8612,
    label: 'Default',
  });
  const [domeVisible, setDomeVisible] = useState(true);
  const [showSats, setShowSats] = useState(true);
  const [trimUnmapped, setTrimUnmapped] = useState(true);

  const map = snapshot.obstructionMap;
  const survey = useMemo(() => buildSkySurvey(snapshot), [snapshot]);
  const surveyRef = useRef(survey);
  useEffect(() => {
    surveyRef.current = survey;
  }, [survey]);

  const satStateRef = useRef({ satellites, observer, showSats });
  useEffect(() => {
    satStateRef.current = { satellites, observer, showSats };
  }, [satellites, observer, showSats]);

  // Fetch ephemerides + approximate location on mount
  useEffect(() => {
    let cancelled = false;

    if (satellites.length === 0 && window.starlinkAPI?.getSatellites) {
      window.starlinkAPI
        .getSatellites()
        .then((s) => {
          if (!cancelled) {
            setSatellites(s);
            setSatError(null);
          }
        })
        .catch((e) => {
          if (!cancelled) setSatError(String(e?.message ?? e));
        });
    }

    if (observer.label === 'Default' && window.starlinkAPI?.getLocationApprox) {
      window.starlinkAPI
        .getLocationApprox()
        .then((loc) => {
          if (!cancelled && (Math.abs(loc.lat) > 0.001 || Math.abs(loc.lon) > 0.001)) {
            setObserver({
              lat: loc.lat,
              lon: loc.lon,
              label: loc.city ? `${loc.city}, ${loc.country ?? ''}` : loc.source,
            });
            setLocInput(`${loc.lat.toFixed(4)}, ${loc.lon.toFixed(4)}`);
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, []);

  // Create/destroy WebGL SkyScene
  const hasSurvey = survey !== null;
  useEffect(() => {
    const canvas = webglCanvasRef.current;
    const initial = surveyRef.current;
    if (!canvas || !initial) return;

    const built = createSkyScene(canvas, initial, {
      buildSatelliteMesh: () => buildSatellite('full'),
      stars: true,
      distance: 3.1,
      zoomable: true,
      dishScale: 1.35,
      trimUnmapped,
    });
    if (!built) return;

    built.setSampler(() => {
      const { satellites: sats, observer: obs, showSats: enabled } = satStateRef.current;
      if (!enabled || sats.length === 0) return [];
      const now = Date.now();
      const out: SatelliteSky[] = [];
      let best: SatelliteSky | null = null;
      for (const s of sats) {
        const sky = propagateSatToSky(s, obs.lat, obs.lon, now);
        if (!sky) continue;
        out.push(sky);
        if (!best || sky.elevationDeg > best.elevationDeg) best = sky;
      }
      built.setServing(best);
      return out;
    });

    setScene(built);
    return () => {
      built.dispose();
      setScene(null);
    };
  }, [hasSurvey]);

  useEffect(() => {
    if (scene && survey) scene.setSurvey(survey);
  }, [scene, survey]);

  useEffect(() => {
    if (scene) scene.setTrimUnmapped(trimUnmapped);
  }, [scene, trimUnmapped]);

  const applyManualLocation = () => {
    const parts = locInput.split(',').map((s) => parseFloat(s.trim()));
    if (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
      setObserver({ lat: parts[0], lon: parts[1], label: 'Manual' });
    }
  };

  const approxFromIp = async () => {
    if (!window.starlinkAPI?.getLocationApprox) return;
    try {
      const loc = await window.starlinkAPI.getLocationApprox();
      setObserver({
        lat: loc.lat,
        lon: loc.lon,
        label: loc.city ? `${loc.city}, ${loc.country ?? ''}` : loc.source,
      });
      setLocInput(`${loc.lat.toFixed(4)}, ${loc.lon.toFixed(4)}`);
    } catch {
      // ignore
    }
  };

  const obsPct = (snapshot.obstruction.fractionObstructed * 100).toFixed(2);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Sky Obstruction Map & Satellites</h1>
          <p className="text-sm text-slate-400">
            Live {map ? `${map.numRows}×${map.numCols}` : 'radial'} satellite visibility dome
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onAction({ type: 'clearObstructionMap' })}
            className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reset Map
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="relative h-[480px] overflow-hidden rounded-2xl border border-slate-800/80 bg-black lg:col-span-8">
            <canvas
              ref={webglCanvasRef}
              className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
            />
            <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-black/60 px-2.5 py-1 font-mono text-[11px] text-slate-300 backdrop-blur-sm">
              Drag to orbit • Scroll to zoom • {observer.label}
            </div>
            <div className="absolute top-3 right-3 flex items-center gap-1.5">
              <button
                onClick={() => {
                  if (scene) setDomeVisible(scene.toggleDome());
                }}
                title="Toggle Dome"
                className="flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 backdrop-blur-sm hover:bg-slate-800"
              >
                {domeVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                Dome
              </button>
              <button
                onClick={() => scene?.resetView()}
                title="Reset Camera"
                className="flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 backdrop-blur-sm hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-4">
            <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Satellite className="h-4 w-4 text-sky-400" />
                <span>Observer Location</span>
              </div>
              <p className="text-xs text-slate-400">
                Propagates live SpaceX Starlink satellites overhead ({observer.label}).
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={locInput}
                  onChange={(e) => setLocInput(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs text-white outline-none focus:border-sky-500"
                  placeholder="lat, lon"
                />
                <button
                  onClick={applyManualLocation}
                  className="rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                >
                  Save
                </button>
              </div>
              <button
                onClick={() => void approxFromIp()}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <MapPin className="h-3.5 w-3.5 text-sky-400" />
                Approximate from Dish / IP
              </button>
              {satError && <p className="text-[11px] text-rose-400">{satError}</p>}
            </div>

            <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-3 text-xs">
              <div className="font-semibold text-white">Scene Controls & Legend</div>
              <label className="flex cursor-pointer items-center justify-between text-slate-300">
                <span>Show Live Satellites</span>
                <input
                  type="checkbox"
                  checked={showSats}
                  onChange={(e) => setShowSats(e.target.checked)}
                  className="h-3.5 w-3.5 accent-sky-500"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-slate-300">
                <span>Trim Unmapped Base</span>
                <input
                  type="checkbox"
                  checked={trimUnmapped}
                  onChange={(e) => setTrimUnmapped(e.target.checked)}
                  className="h-3.5 w-3.5 accent-sky-500"
                />
              </label>
              <div className="border-t border-slate-800 pt-2.5 space-y-2">
                <div className="flex items-center gap-2 text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-full bg-white" /> Clear View
                </div>
                <div className="flex items-center gap-2 text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Obstructed
                </div>
                <div className="flex items-center gap-2 text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-500" /> Unmapped
                </div>
                <div className="flex items-center gap-2 text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-full bg-sky-400" /> Serving Satellite &amp; Beam
                </div>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Fraction Obstructed</span>
                <span className="font-mono text-base font-bold text-white">{obsPct}%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Observation Window</span>
                <span className="font-mono text-slate-200">{formatUptime(snapshot.obstruction.validSeconds)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Valid Sky Patches</span>
                <span className="font-mono text-slate-200">{snapshot.obstruction.patchesValid.toLocaleString()}</span>
              </div>
            </div>
          </div>
        </div>
    </div>
  );
};

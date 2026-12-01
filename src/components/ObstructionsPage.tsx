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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#EAF0FA]">
            Sky Obstruction Map &amp; Satellites
          </h1>
          <p className="text-xs text-[#9AA8C0]">
            Live {map ? `${map.numRows}×${map.numCols}` : 'radial'} WebGL satellite visibility dome
          </p>
        </div>
        <button
          onClick={() => onAction({ type: 'clearObstructionMap' })}
          className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-[#0F1623] px-3.5 py-2 font-mono text-xs text-[#EAF0FA] transition hover:border-white/[0.14] hover:bg-[#162033]"
        >
          <RefreshCw className="h-3.5 w-3.5 text-[#8ED5FF]" />
          Reset Map
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="relative h-[500px] overflow-hidden rounded-[14px] border border-white/[0.06] bg-black lg:col-span-8">
          <canvas
            ref={webglCanvasRef}
            className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
          />
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-white/[0.06] bg-[#0A0F18]/80 px-2.5 py-1 font-mono text-[11px] text-[#9AA8C0] backdrop-blur-md">
            Drag to orbit · Scroll to zoom · {observer.label}
          </div>
          <div className="absolute top-3 right-3 flex items-center gap-1.5">
            <button
              onClick={() => {
                if (scene) setDomeVisible(scene.toggleDome());
              }}
              title="Toggle Dome"
              className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0F1623]/85 px-2.5 py-1.5 font-mono text-[11px] font-medium text-[#EAF0FA] backdrop-blur-md hover:bg-[#162033]"
            >
              {domeVisible ? <Eye className="h-3.5 w-3.5 text-[#8ED5FF]" /> : <EyeOff className="h-3.5 w-3.5 text-[#62718C]" />}
              Dome
            </button>
            <button
              onClick={() => scene?.resetView()}
              title="Reset Camera"
              className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0F1623]/85 px-2.5 py-1.5 font-mono text-[11px] font-medium text-[#EAF0FA] backdrop-blur-md hover:bg-[#162033]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>

        <div className="space-y-3 lg:col-span-4">
          <div className="orbital-card space-y-3 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#EAF0FA]">
              <Satellite className="h-4 w-4 text-[#8ED5FF]" />
              <span>Observer Location</span>
            </div>
            <p className="text-xs text-[#9AA8C0]">
              Propagates live SpaceX Starlink satellites overhead ({observer.label}).
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={locInput}
                onChange={(e) => setLocInput(e.target.value)}
                className="orbital-input flex-1 px-3 py-1.5 text-xs"
                placeholder="lat, lon"
              />
              <button
                onClick={applyManualLocation}
                className="rounded-lg bg-[#8ED5FF] px-3 py-1.5 text-xs font-semibold text-[#00354A] transition hover:bg-[#C4E7FF]"
              >
                Save
              </button>
            </div>
            <button
              onClick={() => void approxFromIp()}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.06] bg-[#162033] px-3 py-2 font-mono text-xs text-[#EAF0FA] transition hover:border-white/[0.14]"
            >
              <MapPin className="h-3.5 w-3.5 text-[#8ED5FF]" />
              Approximate from Dish / IP
            </button>
            {satError && <p className="font-mono text-[11px] text-[#FB7185]">{satError}</p>}
          </div>

          <div className="orbital-card space-y-2.5 p-4 text-xs">
            <div className="font-semibold text-[#EAF0FA]">Scene Controls &amp; Legend</div>
            <label className="flex cursor-pointer items-center justify-between text-[#9AA8C0]">
              <span>Show Live Satellites</span>
              <input
                type="checkbox"
                checked={showSats}
                onChange={(e) => setShowSats(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#38BDF8]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between text-[#9AA8C0]">
              <span>Trim Unmapped Base</span>
              <input
                type="checkbox"
                checked={trimUnmapped}
                onChange={(e) => setTrimUnmapped(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#38BDF8]"
              />
            </label>
            <div className="space-y-2 border-t border-white/[0.06] pt-2.5 font-mono text-[11px]">
              <div className="flex items-center gap-2 text-[#9AA8C0]">
                <span className="h-2.5 w-2.5 rounded-full bg-white" /> Clear View
              </div>
              <div className="flex items-center gap-2 text-[#9AA8C0]">
                <span className="h-2.5 w-2.5 rounded-full bg-[#FB7185]" /> Obstructed
              </div>
              <div className="flex items-center gap-2 text-[#9AA8C0]">
                <span className="h-2.5 w-2.5 rounded-full bg-[#62718C]" /> Unmapped
              </div>
              <div className="flex items-center gap-2 text-[#9AA8C0]">
                <span className="h-2.5 w-2.5 rounded-full bg-[#8ED5FF]" /> Serving Satellite &amp; Beam
              </div>
            </div>
          </div>

          <div className="orbital-card space-y-2 p-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#9AA8C0]">Fraction Obstructed</span>
              <span className="font-mono text-base font-semibold text-[#4EE6AA]">{obsPct}%</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#9AA8C0]">Observation Window</span>
              <span className="font-mono text-[#EAF0FA]">{formatUptime(snapshot.obstruction.validSeconds)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#9AA8C0]">Valid Sky Patches</span>
              <span className="font-mono text-[#EAF0FA]">{snapshot.obstruction.patchesValid.toLocaleString()}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

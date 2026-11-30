import type { Area } from '../geo/types';
import type { TangentProjection } from '../geo/project';
import type { Dock, Route } from './ferries';
import type { Vec2 } from './types';

export interface WaterLine {
  name: string;
  path: Vec2[];
  dockIds: number[];
}

export interface WaterbusNetwork {
  lines: WaterLine[];
  docks: Dock[];
  routes: Route[];
}

const LINE_NAMES = [
  'Linha das Pontes',
  'Linha do Capibaribe',
  'Linha do Beberibe',
  'Linha do Jordão',
  'Linha do Tejipió',
  'Linha dos Coqueiros',
];

const MAX_LINES = 5;
const MIN_LENGTH = 900;

/** Longest contiguous stretch of a polyline that stays inside a radius. */
function longestRunWithin(pts: Vec2[], centre: Vec2, radius: number): Vec2[] {
  let best: Vec2[] = [];
  let current: Vec2[] = [];
  for (const p of pts) {
    if (Math.hypot(p[0] - centre[0], p[1] - centre[1]) <= radius) {
      current.push(p);
    } else {
      if (current.length > best.length) best = current;
      current = [];
    }
  }
  if (current.length > best.length) best = current;
  return best;
}

function polylineLength(pts: Vec2[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return total;
}

function cumulative(pts: Vec2[]): number[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return cum;
}

function pointAt(pts: Vec2[], cum: number[], distance: number): Vec2 {
  const total = cum[cum.length - 1];
  const target = Math.min(Math.max(distance, 0), total);
  let i = 1;
  while (i < cum.length - 1 && cum[i] < target) i++;
  const seg = cum[i] - cum[i - 1] || 1;
  const t = (target - cum[i - 1]) / seg;
  return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
}

function slice(pts: Vec2[], cum: number[], from: number, to: number): Vec2[] {
  const out: Vec2[] = [pointAt(pts, cum, from)];
  for (let i = 0; i < pts.length; i++) {
    if (cum[i] > from && cum[i] < to) out.push(pts[i]);
  }
  out.push(pointAt(pts, cum, to));
  return out;
}

/**
 * Picks the longest river / canal centrelines and turns each into a fictional
 * waterbus line with piers along the water and curved legs that follow the channel.
 */
export function buildWaterbusNetwork(
  water: Area[],
  proj: TangentProjection,
  firstDockId = 0,
  centre: Vec2 = [0, 0],
  maxDistance = 6000,
): WaterbusNetwork {
  const candidates: { kind: string; pts: Vec2[]; length: number }[] = [];

  for (const area of water) {
    if (area.k !== 'river' && area.k !== 'canal') continue;
    if (area.g.length < 2) continue;
    const raw = area.g.map(([lon, lat]) => proj.toXZ(lon, lat));
    const pts = longestRunWithin(raw, centre, maxDistance + 2000);
    const length = polylineLength(pts);
    if (length < MIN_LENGTH) continue;
    candidates.push({ kind: area.k, pts, length });
  }

  candidates.sort((a, b) => b.length - a.length);

  const lines: WaterLine[] = [];
  const docks: Dock[] = [];
  const routes: Route[] = [];

  const accepted: Vec2[] = [];

  for (const candidate of candidates) {
    if (lines.length >= MAX_LINES) break;
    const cum0 = cumulative(candidate.pts);
    const mid = pointAt(candidate.pts, cum0, cum0[cum0.length - 1] / 2);
    if (Math.hypot(mid[0] - centre[0], mid[1] - centre[1]) > maxDistance) continue;
    if (accepted.some((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1]) < 400)) continue;
    accepted.push(mid);

    const cum = cumulative(candidate.pts);
    const total = cum[cum.length - 1];
    const fractions = total > 4500 ? [0.05, 0.5, 0.95] : [0.1, 0.9];
    const dockIds: number[] = [];

    for (const fraction of fractions) {
      const pos = pointAt(candidate.pts, cum, fraction * total);
      dockIds.push(firstDockId + docks.length);
      docks.push({ id: firstDockId + docks.length, pos, waiting: 0 });
    }

    const legs: Vec2[][] = [];
    for (let i = 1; i < fractions.length; i++) {
      legs.push(slice(candidate.pts, cum, fractions[i - 1] * total, fractions[i] * total));
    }

    const name = LINE_NAMES[lines.length % LINE_NAMES.length];
    lines.push({ name, path: candidate.pts, dockIds });
    routes.push({ docks: dockIds, legs });
  }

  return { lines, docks, routes };
}

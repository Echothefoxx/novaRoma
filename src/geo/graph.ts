import type { TangentProjection } from './project';
import type { RoadWay } from './types';
import type { Graph, Lane, Vec2 } from '../sim/types';

const DEFAULT_SPEED: Record<string, number> = {
  motorway: 27,
  trunk: 22,
  primary: 16,
  secondary: 13,
  tertiary: 12,
  unclassified: 10,
  residential: 8,
  living_street: 6,
  service: 5,
};

const keyOf = (p: Vec2): string => `${Math.round(p[0] * 2)}:${Math.round(p[1] * 2)}`;
const bearingOf = (a: Vec2, b: Vec2): number => Math.atan2(b[1] - a[1], b[0] - a[0]);

function bearingDelta(a: number, b: number): number {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

function measure(pts: Vec2[]): { cum: number[]; length: number } {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return { cum, length: cum[cum.length - 1] };
}

export function buildGraph(roads: RoadWay[], proj: TangentProjection): Graph {
  const ways = roads
    .map((w) => ({
      road: w.k,
      oneway: w.w === 1,
      limit: w.s && Number.isFinite(w.s) ? Math.min(w.s / 3.6, 33) : (DEFAULT_SPEED[w.k] ?? 6),
      pts: w.g.map(([lon, lat]) => proj.toXZ(lon, lat)),
    }))
    .filter((w) => w.pts.length >= 2);

  // how many ways touch each vertex position -> junction if more than one
  const uses = new Map<string, number>();
  for (const w of ways) {
    for (const p of w.pts) {
      const k = keyOf(p);
      uses.set(k, (uses.get(k) ?? 0) + 1);
    }
  }

  const lanes: Lane[] = [];
  const nodeIds = new Map<string, number>();
  const intersections: Graph['intersections'] = [];

  const node = (key: string, at: Vec2): number => {
    const known = nodeIds.get(key);
    if (known !== undefined) return known;
    const id = intersections.length;
    intersections.push({ id, pos: at, incoming: [], outgoing: [] });
    nodeIds.set(key, id);
    return id;
  };

  for (const way of ways) {
    const cuts: number[] = [0];
    for (let i = 1; i < way.pts.length - 1; i++) {
      if ((uses.get(keyOf(way.pts[i])) ?? 1) > 1) cuts.push(i);
    }
    cuts.push(way.pts.length - 1);

    for (let c = 1; c < cuts.length; c++) {
      const pts = way.pts.slice(cuts[c - 1], cuts[c] + 1);
      if (pts.length < 2) continue;
      const from = node(keyOf(pts[0]), pts[0]);
      const to = node(keyOf(pts[pts.length - 1]), pts[pts.length - 1]);

      const push = (line: Vec2[], startNode: number, endNode: number): void => {
        const { cum, length } = measure(line);
        if (length < 1) return;
        lanes.push({
          id: lanes.length,
          pts: line,
          cum,
          length,
          limit: way.limit,
          start: startNode,
          end: endNode,
          next: [],
          road: way.road,
        });
      };

      push(pts, from, to);
      if (!way.oneway) push([...pts].reverse(), to, from);
    }
  }

  for (const lane of lanes) {
    intersections[lane.end].incoming.push(lane.id);
    intersections[lane.start].outgoing.push(lane.id);
  }

  // successors: prefer the straightest continuation, allow a fork
  for (const lane of lanes) {
    const candidates = intersections[lane.end].outgoing.filter((id) => id !== lane.id);
    if (candidates.length === 0) continue;
    const tail = bearingOf(lane.pts[lane.pts.length - 2], lane.pts[lane.pts.length - 1]);
    lane.next = candidates
      .map((id) => ({ id, delta: bearingDelta(tail, bearingOf(lanes[id].pts[0], lanes[id].pts[1])) }))
      .filter((c) => c.delta < Math.PI / 2)
      .sort((a, b) => a.delta - b.delta)
      .slice(0, 2)
      .map((c) => c.id);
  }

  return { lanes, intersections };
}

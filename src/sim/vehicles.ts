import type { Graph, Lane, Vec2 } from './types';
import type { SignalSystem } from './signals';

export interface Vehicle {
  lane: number;
  s: number;
  v: number;
  alive: boolean;
}

const A_MAX = 1.6;
const B_COMFORT = 2.4;
const S0 = 2;
const T_HEADWAY = 1.2;
export const VEHICLE_LEN = 4.6;

export function sampleLane(lane: Lane, s: number, out: Vec2): Vec2 {
  const target = Math.min(Math.max(s, 0), lane.length);
  let i = 1;
  while (i < lane.cum.length - 1 && lane.cum[i] < target) i++;
  const seg = lane.cum[i] - lane.cum[i - 1] || 1;
  const t = (target - lane.cum[i - 1]) / seg;
  out[0] = lane.pts[i - 1][0] + (lane.pts[i][0] - lane.pts[i - 1][0]) * t;
  out[1] = lane.pts[i - 1][1] + (lane.pts[i][1] - lane.pts[i - 1][1]) * t;
  return out;
}

/** IDM car-following along lane arc length, signal stop line as stopped obstacle. */
export class Traffic {
  readonly pool: Vehicle[] = [];
  private readonly byLane = new Map<number, Vehicle[]>();
  private readonly centre: Vec2;
  /** Lanes used when spawning, kept so cars can be revived as demand rises. */
  private nearLanes: Lane[] = [];
  /** Cars spawned for the fleet; the hourly demand sets how much of it is on the road. */
  fleetSize = 0;

  constructor(
    readonly graph: Graph,
    private readonly signals: SignalSystem,
    capacity = 800,
    centre: Vec2 = [0, 0],
  ) {
    this.centre = centre;
    for (let i = 0; i < capacity; i++) this.pool.push({ lane: -1, s: 0, v: 0, alive: false });
  }

  /** Pick lanes near the city centre so traffic is visible, not spread across 20 km. */
  spawn(count: number, radius = 2200): void {
    const near = this.graph.lanes.filter((l) => {
      if (l.length < 25) return false;
      const m = l.pts[(l.pts.length / 2) | 0];
      return Math.hypot(m[0] - this.centre[0], m[1] - this.centre[1]) < radius;
    });
    if (near.length === 0) return;
    this.nearLanes = near;

    let placed = 0;
    for (const v of this.pool) {
      if (placed >= count) break;
      const lane = near[(Math.random() * near.length) | 0];
      v.lane = lane.id;
      v.s = Math.random() * lane.length * 0.8;
      v.v = lane.limit * (0.5 + Math.random() * 0.3);
      v.alive = true;
      placed++;
    }
    this.fleetSize = placed;
  }

  /** Put a share of the fleet on the road (0..1): low overnight, full at rush hour. */
  setDemand(share: number): void {
    this.setActiveCount(this.fleetSize * Math.max(0, Math.min(1, share)));
  }

  /** Revive or retire cars so the visible fleet matches a demand level. */
  private setActiveCount(count: number): void {
    const lanes = this.nearLanes.length > 0 ? this.nearLanes : this.graph.lanes;
    if (lanes.length === 0) return;
    const target = Math.max(0, Math.min(this.pool.length, Math.round(count)));
    let live = 0;
    for (const v of this.pool) {
      if (live >= target) {
        v.alive = false;
        continue;
      }
      if (!v.alive) {
        const lane = lanes[(Math.random() * lanes.length) | 0];
        v.lane = lane.id;
        v.s = Math.random() * lane.length * 0.8;
        v.v = lane.limit * 0.5;
        v.alive = true;
      }
      live++;
    }
  }

  get active(): number {
    let n = 0;
    for (const v of this.pool) if (v.alive) n++;
    return n;
  }

  step(dt: number): void {
    this.byLane.clear();
    for (const v of this.pool) {
      if (!v.alive) continue;
      const arr = this.byLane.get(v.lane);
      if (arr) arr.push(v);
      else this.byLane.set(v.lane, [v]);
    }
    for (const arr of this.byLane.values()) arr.sort((a, b) => a.s - b.s);

    for (const v of this.pool) {
      if (!v.alive) continue;
      const lane = this.graph.lanes[v.lane];
      if (!lane) {
        v.alive = false;
        continue;
      }
      const gap = this.gapAhead(v, lane);
      const free = Math.pow(v.v / lane.limit, 4);
      const interact = Math.pow((S0 + v.v * T_HEADWAY) / gap, 2);
      const accel = A_MAX * (1 - free - interact);
      v.v = Math.max(0, v.v + Math.max(accel, -B_COMFORT * 3.2) * dt);
      v.s += v.v * dt;

      if (v.s > lane.length) {
        const next = this.pickNext(lane, v.v);
        if (next === -1) {
          v.alive = false;
          continue;
        }
        v.s = Math.max(0, v.s - lane.length);
        v.lane = next;
      }
    }
  }

  private gapAhead(v: Vehicle, lane: Lane): number {
    let gap = Infinity;
    const here = this.byLane.get(lane.id) ?? [];
    for (let i = here.length - 1; i >= 0; i--) {
      if (here[i] !== v && here[i].s > v.s) {
        gap = here[i].s - v.s - VEHICLE_LEN;
        break;
      }
    }

    const toStop = lane.length - v.s;
    const lamp = this.signals.lampFor(lane.id);
    if (lamp !== 'green' && toStop < 140) {
      const stopGap = Math.max(toStop - 1, 0.2);
      // a yellow that is too close to brake for is cleared instead
      if (lamp === 'red' || stopGap > (v.v * v.v) / 8 + 2) gap = Math.min(gap, stopGap);
    }

    for (const id of lane.next) {
      const first = this.byLane.get(id)?.[0];
      if (first) gap = Math.min(gap, toStop + first.s - VEHICLE_LEN);
    }

    return Number.isFinite(gap) && gap > 0 ? gap : 400;
  }

  private pickNext(lane: Lane, speed: number): number {
    if (lane.next.length === 0) {
      // dead end: recycle onto a nearby lane instead of killing the fleet
      const alt = this.graph.lanes[(Math.random() * this.graph.lanes.length) | 0];
      return alt ? alt.id : -1;
    }
    const open = lane.next.filter((id) => this.signals.lampFor(id) !== 'red');
    const pool = open.length > 0 ? open : [];
    if (pool.length === 0) return speed > 1 ? lane.next[(Math.random() * lane.next.length) | 0] : -1;
    return pool[(Math.random() * pool.length) | 0];
  }
}

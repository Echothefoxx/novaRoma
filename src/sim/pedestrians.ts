import type { Vec2 } from './types';
import type { Graph } from './types';
import type { SignalSystem } from './signals';
import { sampleLane } from './vehicles';
import { insideDistrict } from '../geo/districts';

export type PedState = 'walk' | 'wait' | 'cross';

export interface Ped {
  lane: number;
  s: number;
  side: 1 | -1;
  state: PedState;
  t: number;
  speed: number;
  offset: number;
}

const SIDEWALK = 4.2;
const CROSS_TIME = 4;
/** Nobody stands at a curb longer than this, so walks never look frozen. */
const MAX_WAIT = 7;

/** Walkers follow lane offsets, request a crossing at signalised nodes, and only
 *  step off the curb in the controller's all-red ped window. */
export class Pedestrians {
  readonly pool: Ped[] = [];
  /** Walkers on the streets right now; the rest stay parked until demand rises. */
  active = 0;
  private readonly candidates: number[] = [];

  constructor(
    private readonly graph: Graph,
    private readonly signals: SignalSystem,
    count = 420,
    centre: Vec2 = [0, 0],
    radius = 2000,
  ) {
    for (const l of graph.lanes) {
      const m = l.pts[(l.pts.length / 2) | 0];
      if (l.length > 40 && Math.hypot(m[0] - centre[0], m[1] - centre[1]) < radius) {
        this.candidates.push(l.id);
      }
    }
    this.spawn(this.candidates, count);
    this.active = this.pool.length;
  }

  /** Show only the first `count` walkers, so foot traffic follows the hour. */
  private setActiveCount(count: number): void {
    this.active = Math.max(0, Math.min(this.pool.length, Math.round(count)));
  }

  /** Foot traffic as a share of the resident crowd, mirroring the car fleet demand. */
  setDemand(share: number): void {
    this.setActiveCount(this.pool.length * (0.2 + 0.8 * Math.max(0, Math.min(1, share))));
  }

  /** Extra walkers concentrated on a hotspot (the centro districts). */
  addWalkers(count: number, centre: Vec2, radius: number): void {
    const near = this.candidates.filter((id) => {
      const lane = this.graph.lanes[id];
      const m = lane.pts[(lane.pts.length / 2) | 0];
      return Math.hypot(m[0] - centre[0], m[1] - centre[1]) < radius;
    });
    this.spawn(near, count);
  }

  /** Dense crowd on the streets inside one district polygon. */
  addWalkersIn(rings: Vec2[][], count: number): number {
    const polygon = { name: '', rings };
    // not limited to `candidates`: the heat districts can sit outside the
    // spawn radius around the city centre, and they still need walkers
    const lanes: number[] = [];
    for (const lane of this.graph.lanes) {
      if (lane.length <= 40) continue;
      const m = lane.pts[(lane.pts.length / 2) | 0];
      if (insideDistrict(polygon, m[0], m[1])) lanes.push(lane.id);
    }
    this.spawn(lanes, count);
    return lanes.length;
  }

  private spawn(lanes: number[], count: number): void {
    if (lanes.length === 0) return;
    const start = this.pool.length;
    for (let i = 0; i < count; i++) {
      const laneId = lanes[(Math.random() * lanes.length) | 0];
      const lane = this.graph.lanes[laneId];
      this.pool.push({
        lane: laneId,
        s: Math.random() * lane.length * 0.9,
        side: Math.random() < 0.5 ? 1 : -1,
        state: 'walk',
        t: 0,
        speed: 1.6 + Math.random() * 1.0,
        offset: SIDEWALK + Math.random() * 2.4 - 1.2,
      });
    }
    // Only the first `active` entries walk (setDemand scales that prefix), so
    // mix newly spawned crowds into the front of the pool instead of leaving
    // them all at the end, where later districts would never be seen.
    for (let i = start; i < this.pool.length; i++) {
      const k = (Math.random() * (i + 1)) | 0;
      const tmp = this.pool[i];
      this.pool[i] = this.pool[k];
      this.pool[k] = tmp;
    }
  }

  step(dt: number): void {
    for (let i = 0; i < this.active; i++) {
      const p = this.pool[i];
      const lane = this.graph.lanes[p.lane];
      if (!lane) continue;

      if (p.state === 'walk') {
        p.s += p.speed * dt;
        if (p.s >= lane.length - 0.6) {
          p.s = lane.length - 0.6;
          if (this.signals.hasController(lane.id)) {
            p.state = 'wait';
            p.t = 0;
            this.signals.requestCrossing(lane.id);
          } else {
            this.transition(p, lane);
          }
        }
      } else if (p.state === 'wait') {
        p.t += dt;
        if (this.signals.isPedWalk(lane.id) || p.t > MAX_WAIT) {
          p.state = 'cross';
          p.t = 0;
        }
      } else {
        p.t += dt;
        if (p.t >= CROSS_TIME) {
          p.side = p.side === 1 ? -1 : 1;
          this.transition(p, lane);
        }
      }
    }
  }

  private transition(p: Ped, lane: { id: number; next: number[] }): void {
    const nextId = lane.next.length > 0 ? lane.next[(Math.random() * lane.next.length) | 0] : -1;
    if (nextId === -1) {
      const alt = this.candidates[(Math.random() * this.candidates.length) | 0] ?? lane.id;
      p.lane = alt;
      p.s = 0;
    } else {
      p.lane = nextId;
      p.s = 0;
    }
    p.state = 'walk';
    p.t = 0;
    p.offset = SIDEWALK + Math.random() * 2.4 - 1.2;
  }

  /** World position for the renderer: lane point offset sideways, mid-road while crossing. */
  position(p: Ped, out: Vec2): Vec2 {
    const lane = this.graph.lanes[p.lane];
    sampleLane(lane, p.s, out);
    const b = lane.pts[lane.pts.length - 1];
    const a = lane.pts[Math.max(0, lane.pts.length - 2)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / len;
    const nz = (b[0] - a[0]) / len;
    const offset =
      p.state === 'cross' ? p.offset * (1 - 2 * Math.min(1, p.t / CROSS_TIME)) * p.side : p.offset * p.side;
    out[0] += nx * offset;
    out[1] += nz * offset;
    return out;
  }

}

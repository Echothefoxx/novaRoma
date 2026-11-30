import { serviceFrequency } from './types';

export interface Dock {
  id: number;
  pos: [number, number];
  waiting: number;
}

export interface Ferry {
  id: number;
  route: number;
  at: number;
  to: number;
  dir: 1 | -1;
  t: number;
  state: 'docked' | 'crossing';
  dwell: number;
  onboard: number;
}

export interface Route {
  docks: number[];
  /** Optional curved leg polylines between consecutive docks (index i = dock i -> i+1). */
  legs?: [number, number][][];
}

interface Leg {
  pts: [number, number][];
  cum: number[];
  length: number;
}

const DWELL = 20;
const EARLY_DEPART = 8;
const MAX_ONBOARD = 60;
const BOARD_PER_STOP = 22;
const ALIGHT_PER_STOP = 18;

function buildLeg(pts: [number, number][]): Leg {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return { pts, cum, length: Math.max(cum[cum.length - 1], 1) };
}

function sampleLeg(leg: Leg, distance: number, out: [number, number]): [number, number] {
  const target = Math.min(Math.max(distance, 0), leg.length);
  let i = 1;
  while (i < leg.cum.length - 1 && leg.cum[i] < target) i++;
  const seg = leg.cum[i] - leg.cum[i - 1] || 1;
  const t = (target - leg.cum[i - 1]) / seg;
  out[0] = leg.pts[i - 1][0] + (leg.pts[i][0] - leg.pts[i - 1][0]) * t;
  out[1] = leg.pts[i - 1][1] + (leg.pts[i][1] - leg.pts[i - 1][1]) * t;
  return out;
}

export class FerryService {
  readonly ferries: Ferry[] = [];
  private readonly legs: Leg[][] = [];
  private readonly byId = new Map<number, Dock>();
  private readonly a: [number, number] = [0, 0];
  private readonly b: [number, number] = [0, 0];

  constructor(
    readonly docks: Dock[],
    readonly routes: Route[],
  ) {
    for (const d of docks) this.byId.set(d.id, d);

    for (let r = 0; r < routes.length; r++) {
      const route = routes[r];
      const legs: Leg[] = [];
      for (let i = 0; i < route.docks.length - 1; i++) {
        const custom = route.legs?.[i];
        const pts: [number, number][] =
          custom && custom.length >= 2
            ? custom
            : [this.dockAt(route.docks[i]).pos, this.dockAt(route.docks[i + 1]).pos];
        legs.push(buildLeg(pts));
      }
      this.legs.push(legs);
      this.ferries.push({
        id: this.ferries.length,
        route: r,
        at: 0,
        to: 0,
        dir: 1,
        t: 0,
        state: 'docked',
        dwell: 12,
        onboard: 0,
      });
    }
  }

  /** `service` scales the timetable: 0.4 overnight, 1.3 at the evening peak. */
  step(dt: number, service = 1): void {
    const frequency = serviceFrequency(service);
    // passengers keep arriving at every terminal, docked or not
    for (const d of this.docks) d.waiting += dt * 0.35 * frequency;

    for (const f of this.ferries) {
      const route = this.routes[f.route];
      if (f.state === 'docked') {
        const dock = this.dockAt(route.docks[f.at]);
        if (f.dwell > 0) {
          f.dwell -= dt * frequency;
          if (dock.waiting >= EARLY_DEPART) f.dwell = 0;
          else continue;
        }
        // passengers get off first, then the queue boards into the free space
        f.onboard = Math.max(0, f.onboard - ALIGHT_PER_STOP);
        const room = Math.max(0, MAX_ONBOARD - f.onboard);
        const board = Math.min(dock.waiting, BOARD_PER_STOP, room);
        dock.waiting -= board;
        f.onboard += board;

        const next = f.at + f.dir;
        if (next < 0 || next >= route.docks.length) {
          f.dir = f.dir === 1 ? -1 : 1;
          f.dwell = 8;
          continue;
        }
        f.to = next;
        f.state = 'crossing';
        f.t = 0;
        continue;
      }

      const leg = this.legs[f.route][Math.min(f.at, f.to)];
      const speed = (f.t < 0.06 || f.t > 0.94 ? 1.6 : 6) * (0.85 + 0.15 * frequency);
      f.t += (speed * dt) / Math.max(leg.length, 1);
      if (f.t >= 1) {
        f.at = f.to;
        f.state = 'docked';
        f.dwell = DWELL;
        f.t = 0;
      }
    }
  }

  /**
   * Scheduled wait between boats at a station for this service level, in seconds:
   * one boat per line runs a round trip, and mid-route stations see it twice a cycle.
   */
  headway(service = 1): number {
    const frequency = serviceFrequency(service);
    const cruise = 6 * (0.85 + 0.15 * frequency);
    let total = 0;
    let lines = 0;
    for (let r = 0; r < this.routes.length; r++) {
      const n = this.routes[r].docks.length;
      if (n < 2) continue;
      const oneWay = this.legs[r].reduce((sum, leg) => sum + (leg.length / cruise) * 1.2, 0);
      const cycle = 2 * oneWay + (DWELL / frequency) * n;
      total += (cycle * n) / (2 * (n - 1));
      lines++;
    }
    return lines > 0 ? total / lines : 0;
  }

  private dockAt(id: number): Dock {
    const dock = this.byId.get(id);
    if (dock) return dock;
    return this.docks[0];
  }

  private legFor(f: Ferry): Leg {
    return this.legs[f.route][Math.min(f.at, f.to)];
  }

  position(f: Ferry): [number, number] {
    if (f.at === f.to) return this.dockAt(this.routes[f.route].docks[f.at]).pos;
    const leg = this.legFor(f);
    const forward = f.to > f.at;
    const distance = (forward ? f.t : 1 - f.t) * leg.length;
    return sampleLeg(leg, distance, this.a);
  }

  heading(f: Ferry): number {
    if (f.at === f.to) return 0;
    const leg = this.legFor(f);
    const forward = f.to > f.at;
    const distance = (forward ? f.t : 1 - f.t) * leg.length;
    sampleLeg(leg, Math.min(distance + 3, leg.length), this.a);
    sampleLeg(leg, Math.max(distance - 3, 0), this.b);
    const dx = this.a[0] - this.b[0];
    const dz = this.a[1] - this.b[1];
    return Math.atan2(-(forward ? dz : -dz), forward ? dx : -dx);
  }
}

import type { Graph, Lane, Vec2 } from './types';

export type Lamp = 'green' | 'yellow' | 'red';

export interface Controller {
  id: number;
  pos: Vec2;
  groups: number[][];
  phase: number;
  t: number;
  green: number;
  /** green time after the foot-traffic adaptation for the current cycle */
  activeGreen: number;
  yellow: number;
  allRed: number;
  /** walkers waiting at this intersection, refreshed from the pedestrian sim */
  pedDemand: number;
  pedWaiting: boolean;
  pedWalk: boolean;
}

const GREEN_MIN = 9;
const GREEN_MAX = 26;
const YELLOW = 3;
const ALL_RED = 2;
const PED_CLEARANCE = 7;
/** At or above this many walkers the junction holds vehicles on red for the crowd. */
export const CROWDED = 9;
/** Below this foot count the corner is skipped and cars keep the green. */
const QUIET = 3;

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

function splitIntoPhases(lanes: Lane[], incoming: number[]): number[][] {
  const bearings = incoming.map((id) => {
    const l = lanes[id];
    return {
      id,
      b: Math.atan2(
        l.pts[l.pts.length - 1][1] - l.pts[l.pts.length - 2][1],
        l.pts[l.pts.length - 1][0] - l.pts[l.pts.length - 2][0],
      ),
    };
  });
  bearings.sort((a, b) => a.b - b.b);

  let split = 0;
  let widest = -1;
  for (let i = 0; i < bearings.length; i++) {
    const d =
      i === bearings.length - 1
        ? bearings[0].b + Math.PI * 2 - bearings[i].b
        : bearings[i + 1].b - bearings[i].b;
    if (d > widest) {
      widest = d;
      split = i + 1;
    }
  }

  const groups = [bearings.slice(0, split).map((e) => e.id), bearings.slice(split).map((e) => e.id)];
  return groups.filter((g) => g.length > 0);
}

/**
 * Single source of truth for the traffic / pedestrian sync: vehicles ask
 * `lampFor(lane)`, pedestrians ask `isPedWalk(lane)`. Pedestrians only get a
 * walk window during the all-red interval, so the two can never conflict.
 */
export class SignalSystem {
  readonly controllers: Controller[] = [];
  private readonly byLane = new Map<number, Controller>();

  constructor(graph: Graph) {
    for (const node of graph.intersections) {
      if (node.incoming.length < 2) continue;
      const groups = splitIntoPhases(graph.lanes, node.incoming);
      if (groups.length < 2) continue;
      const controller: Controller = {
        id: node.id,
        pos: node.pos,
        groups,
        phase: 0,
        t: 0,
        green: clamp(GREEN_MIN + node.incoming.length * 0.8, GREEN_MIN, GREEN_MAX),
        activeGreen: 0,
        yellow: YELLOW,
        allRed: ALL_RED,
        pedDemand: 0,
        pedWaiting: false,
        pedWalk: false,
      };
      controller.activeGreen = controller.green;
      // desynchronise intersections so the whole city does not flip at once
      controller.phase = Math.random() < 0.5 ? 0 : 1;
      controller.t = Math.random() * (controller.green - YELLOW);
      this.controllers.push(controller);
      for (const g of groups) for (const lane of g) this.byLane.set(lane, controller);
    }
  }

  /** Feed live foot-traffic counts so green splits follow pedestrians. */
  setPedDemand(counts: Map<number, number>): void {
    for (const c of this.controllers) {
      c.pedDemand = counts.get(c.id) ?? 0;
      const pedShare = Math.min(1, c.pedDemand / 8);
      // crowded corners starve vehicle green; quiet ones get a longer green
      c.activeGreen =
        c.pedDemand >= CROWDED ? Math.max(5, c.green * 0.3) : c.green * (1.35 - 0.65 * pedShare);
    }
  }

  controllerForLane(laneId: number): Controller | undefined {
    return this.byLane.get(laneId);
  }

  adaptiveCount(threshold = 6): number {
    let n = 0;
    for (const c of this.controllers) if (c.pedDemand >= threshold) n++;
    return n;
  }

  step(dt: number): void {
    for (const c of this.controllers) {
      c.t += dt;
      if (c.phase < c.groups.length) {
        if (c.t >= c.activeGreen) {
          c.phase += 1;
          c.t = 0;
        }
      } else if (c.phase === c.groups.length) {
        if (c.t >= c.yellow) {
          c.phase += 1;
          c.t = 0;
        }
      } else {
        // Heavy foot traffic keeps the vehicles on red through a long crossing
        // window; quiet corners fall back to a plain all-red and let cars go.
        const crowded = c.pedDemand >= CROWDED;
        const walkWanted = (c.pedWaiting || crowded) && c.pedDemand >= QUIET;
        const hold = walkWanted
          ? crowded
            ? clamp(PED_CLEARANCE + c.pedDemand * 1.4, 12, 30)
            : clamp(PED_CLEARANCE + c.pedDemand * 1.2, 5, 24)
          : c.allRed;
        if (c.t < hold) {
          c.pedWalk = walkWanted;
          continue;
        }
        c.phase = 0;
        c.t = 0;
        c.pedWaiting = false;
        c.pedWalk = false;
      }
    }
  }

  requestCrossing(laneId: number): void {
    const c = this.byLane.get(laneId);
    if (c) c.pedWaiting = true;
  }

  hasController(laneId: number): boolean {
    return this.byLane.has(laneId);
  }

  lampFor(laneId: number): Lamp {
    const c = this.byLane.get(laneId);
    if (!c) return 'green';
    if (c.phase >= c.groups.length) return 'red';
    if (!c.groups[c.phase].includes(laneId)) return 'red';
    return c.t > c.activeGreen - YELLOW ? 'yellow' : 'green';
  }

  isPedWalk(laneId: number): boolean {
    return this.byLane.get(laneId)?.pedWalk ?? false;
  }

  greenCount(): number {
    let n = 0;
    for (const c of this.controllers) {
      if (c.phase < c.groups.length && c.t <= Math.max(1, c.activeGreen - c.yellow)) n++;
    }
    return n;
  }
}

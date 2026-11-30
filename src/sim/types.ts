export type Vec2 = [number, number];

/** Clamp an hourly service level (0.4 overnight .. 1.3 at peak) to a safe multiplier. */
export function serviceFrequency(service: number): number {
  return Math.max(0.2, Math.min(2, service));
}

export interface Lane {
  id: number;
  pts: Vec2[];
  cum: number[];
  length: number;
  limit: number;
  start: number;
  end: number;
  next: number[];
  road: string;
}

export interface Intersection {
  id: number;
  pos: Vec2;
  incoming: number[];
  outgoing: number[];
}

export interface Graph {
  lanes: Lane[];
  intersections: Intersection[];
}

export type Vec2 = [number, number];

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

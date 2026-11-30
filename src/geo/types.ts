export type Ring = [number, number][];

export interface RoadWay {
  k: string;
  w?: number;
  s?: number;
  g: Ring;
}

export interface Area {
  k: string;
  g: Ring;
}

export interface Building {
  h: number;
  g: Ring;
}

export interface OsmCity {
  origin: [number, number];
  roads: RoadWay[];
  water: Area[];
  landuse: Area[];
  buildings: Building[];
  terminals: Ring;
}

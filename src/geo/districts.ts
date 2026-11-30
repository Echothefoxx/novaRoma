import type { Ring } from './types';

export interface District {
  name: string;
  rings: Ring[];
}

/** Rough centro polygons used only when public/osm/districts.json is absent. */
const FALLBACK: District[] = [
  {
    name: 'Santo Antônio',
    rings: [
      [
        [-34.882, -8.058],
        [-34.872, -8.058],
        [-34.872, -8.067],
        [-34.882, -8.067],
      ],
    ],
  },
  {
    name: 'Santo Amaro',
    rings: [
      [
        [-34.885, -8.045],
        [-34.874, -8.045],
        [-34.874, -8.056],
        [-34.885, -8.056],
      ],
    ],
  },
  {
    name: 'São José',
    rings: [
      [
        [-34.879, -8.066],
        [-34.867, -8.066],
        [-34.867, -8.08],
        [-34.879, -8.08],
      ],
    ],
  },
];

export async function loadDistricts(): Promise<District[]> {
  try {
    const res = await fetch('/osm/districts.json');
    if (res.ok) {
      const json = (await res.json()) as { districts?: District[] };
      if (json.districts && json.districts.length > 0) return json.districts;
    }
  } catch {
    /* fall through to the approximation */
  }
  return FALLBACK;
}

export function insideDistrict(district: District, x: number, z: number): boolean {
  for (const ring of district.rings) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i];
      const [xj, zj] = ring[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

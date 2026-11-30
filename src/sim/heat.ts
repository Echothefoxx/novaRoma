import type { Vec2 } from './types';
import type { District } from '../geo/districts';
import { insideDistrict } from '../geo/districts';
import type { TangentProjection } from '../geo/project';

export interface HeatCell {
  x: number;
  z: number;
  district: number;
  count: number;
}

export interface DistrictPoly {
  name: string;
  rings: Vec2[][];
}

const CELL = 30;

/** Counts pedestrians into a fixed grid masked by the three centro districts. */
export class FootHeat {
  readonly cellSize = CELL;
  readonly cells: HeatCell[] = [];
  readonly districts: DistrictPoly[] = [];
  readonly totals: number[] = [];
  peak = 0;
  peakDistrict = '';
  activePeople = 0;

  private readonly lookup = new Map<number, number>();

  constructor(districts: District[], proj: TangentProjection) {
    const key = (ix: number, iz: number): number => ix * 100000 + iz;

    for (const district of districts) {
      const index = this.districts.length;
      this.districts.push({
        name: district.name,
        rings: district.rings.map((ring) => ring.map(([lon, lat]) => proj.toXZ(lon, lat))),
      });
      this.totals.push(0);

      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const ring of district.rings) {
        for (const [lon, lat] of ring) {
          const [x, z] = proj.toXZ(lon, lat);
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minZ = Math.min(minZ, z);
          maxZ = Math.max(maxZ, z);
        }
      }

      const polygon = this.districts[index];
      for (let x = Math.floor(minX / CELL) * CELL; x <= maxX; x += CELL) {
        for (let z = Math.floor(minZ / CELL) * CELL; z <= maxZ; z += CELL) {
          if (!insideDistrict(polygon, x + CELL / 2, z + CELL / 2)) continue;
          const id = this.cells.length;
          this.cells.push({ x, z, district: index, count: 0 });
          this.lookup.set(key(Math.floor(x / CELL), Math.floor(z / CELL)), id);
        }
      }
    }
  }

  /** Rebuild counts from live pedestrian positions. */
  update(points: Vec2[]): void {
    for (const cell of this.cells) cell.count = 0;
    for (let i = 0; i < this.totals.length; i++) this.totals[i] = 0;

    let people = 0;
    for (const [x, z] of points) {
      const id = this.lookup.get(Math.floor(x / CELL) * 100000 + Math.floor(z / CELL));
      if (id === undefined) continue;
      const cell = this.cells[id];
      cell.count += 1;
      this.totals[cell.district] += 1;
      people++;
    }

    this.activePeople = people;
    let peak = 0;
    let peakDistrict = this.districts[0]?.name ?? '';
    for (let i = 0; i < this.totals.length; i++) {
      if (this.totals[i] > peak) {
        peak = this.totals[i];
        peakDistrict = this.districts[i].name;
      }
    }
    this.peak = peak;
    this.peakDistrict = peakDistrict;
  }

  districtName(i: number): string {
    return this.districts[i]?.name ?? '';
  }
}

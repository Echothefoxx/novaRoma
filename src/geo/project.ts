/** Tangent-plane projection: metres east / south of a fixed origin. */
export class TangentProjection {
  readonly lat0: number;
  readonly lon0: number;
  private readonly kx: number;
  private readonly kz: number;

  constructor(lat0: number, lon0: number) {
    this.lat0 = lat0;
    this.lon0 = lon0;
    this.kx = Math.cos((lat0 * Math.PI) / 180) * 111320;
    this.kz = 110574;
  }

  /** Returns [x, z] in metres; +z points south so the scene matches OSM's y-down maps. */
  toXZ(lon: number, lat: number): [number, number] {
    return [(lon - this.lon0) * this.kx, -(lat - this.lat0) * this.kz];
  }
}

import * as THREE from 'three';
import type { TangentProjection } from '../geo/project';
import type { Area, OsmCity, Ring } from '../geo/types';

export interface CityStats {
  roads: number;
  buildings: number;
  water: number;
  landuse: number;
  ms: number;
}

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CityBundle {
  group: THREE.Group;
  stats: CityStats;
  bounds: Bounds;
  /** 0..1 solar output — tints the rooftop PV panels. */
  setPv(factor: number): void;
}

const LANDUSE_COLOR: Record<string, number> = {
  residential: 0x39424c,
  commercial: 0x45484f,
  industrial: 0x4a4440,
  farmland: 0x3d4a37,
  park: 0x2f4a34,
  pitch: 0x33503a,
};

const ROAD_COLOR: Record<string, number> = {
  motorway: 0xd8c07a,
  trunk: 0xd8c07a,
  primary: 0xc9b269,
  secondary: 0xb5a05f,
  tertiary: 0x9c8c58,
  residential: 0x6f7378,
  unclassified: 0x6a6e73,
  service: 0x5b5f63,
  footway: 0x4c5054,
  path: 0x4c5054,
  pedestrian: 0x4c5054,
  cycleway: 0x4f5a52,
};

interface Bucket {
  pos: number[];
  idx: number[];
}

function bucketAdd(bucket: Bucket, ring: Ring, proj: TangentProjection, y: number): void {
  if (ring.length < 3) return;
  const contour = ring.map(([lon, lat]) => {
    const [x, z] = proj.toXZ(lon, lat);
    return new THREE.Vector2(x, z);
  });
  let tris: number[][];
  try {
    tris = THREE.ShapeUtils.triangulateShape(contour, []);
  } catch {
    return;
  }
  if (tris.length === 0) return;
  const base = bucket.pos.length / 3;
  for (const p of contour) bucket.pos.push(p.x, y, p.y);
  for (const t of tris) bucket.idx.push(base + t[0], base + t[1], base + t[2]);
}

function bucketsToGroup(buckets: Map<number, Bucket>, name: string): THREE.Group {
  const group = new THREE.Group();
  group.name = name;
  for (const [hex, bucket] of buckets) {
    if (bucket.idx.length === 0) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(bucket.pos, 3));
    geo.setIndex(bucket.idx);
    const normals = new Float32Array(bucket.pos.length);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    const material = new THREE.MeshLambertMaterial({ color: hex, side: THREE.DoubleSide });
    group.add(new THREE.Mesh(geo, material));
  }
  return group;
}

function addAreas(areas: Area[], proj: TangentProjection, y: number, colorOf: (k: string) => number): THREE.Group {
  const buckets = new Map<number, Bucket>();
  for (const area of areas) {
    if (area.g.length < 3) continue;
    const hex = colorOf(area.k);
    let bucket = buckets.get(hex);
    if (!bucket) {
      bucket = { pos: [], idx: [] };
      buckets.set(hex, bucket);
    }
    bucketAdd(bucket, area.g, proj, y);
  }
  return bucketsToGroup(buckets, `areas-${y}`);
}

function addRoads(data: OsmCity, proj: TangentProjection): THREE.Group {
  const positions: number[] = [];
  const colors: number[] = [];
  const color = new THREE.Color();

  for (const way of data.roads) {
    color.setHex(ROAD_COLOR[way.k] ?? 0x6f7378);
    const pts = way.g.map(([lon, lat]) => proj.toXZ(lon, lat));
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len > 400 || len < 0.2) continue; // drop OSM stitch artefacts
      positions.push(a[0], 0.4, a[1], b[0], 0.4, b[1]);
      colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const group = new THREE.Group();
  group.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true })));
  return group;
}

export function buildCity(data: OsmCity, proj: TangentProjection): CityBundle {
  const t0 = performance.now();
  const group = new THREE.Group();
  group.name = 'recife';

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(26000, 26000),
    new THREE.MeshLambertMaterial({ color: 0x2a3238 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.5;
  group.add(ground);

  group.add(addAreas(data.landuse, proj, 0.05, (k) => LANDUSE_COLOR[k] ?? 0x39424c));
  group.add(addAreas(data.water, proj, 0.2, () => 0x21465e));
  group.add(addRoads(data, proj));

  // ---- buildings: one instanced box each, true footprints deferred ----
  const boxes = data.buildings.filter((b) => b.g.length >= 3);
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const instanced = new THREE.InstancedMesh(geo, material, boxes.length);

  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const position = new THREE.Vector3();
  const pvIndices: number[] = [];
  const pvColor = new THREE.Color();
  const baseColor = new THREE.Color(0x9a9c9f);

  const bounds: Bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };

  boxes.forEach((building, i) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [lon, lat] of building.g) {
      const [x, z] = proj.toXZ(lon, lat);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    bounds.minX = Math.min(bounds.minX, minX);
    bounds.maxX = Math.max(bounds.maxX, maxX);
    bounds.minZ = Math.min(bounds.minZ, minZ);
    bounds.maxZ = Math.max(bounds.maxZ, maxZ);

    const w = Math.max(maxX - minX, 2);
    const d = Math.max(maxZ - minZ, 2);
    position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    scale.set(w, Math.max(building.h, 3), d);
    matrix.compose(position, rotation, scale);
    instanced.setMatrixAt(i, matrix);

    const isPv = i % 5 === 0 && building.h < 45 && w * d > 260;
    if (isPv) pvIndices.push(i);
    pvColor.copy(baseColor);
    if (isPv) pvColor.setHex(0x2f3229);
    instanced.setColorAt(i, pvColor);
  });

  instanced.instanceMatrix.needsUpdate = true;
  if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
  instanced.computeBoundingSphere();
  group.add(instanced);

  // PV rooftops carry the energy-grid colour
  const solarRoof = new THREE.Color(0xf5b942);
  const pvOff = new THREE.Color(0x2f3229);

  const setPv = (factor: number): void => {
    const f = Math.max(0, Math.min(1, factor));
    for (const i of pvIndices) {
      pvColor.copy(pvOff).lerp(solarRoof, f);
      instanced.setColorAt(i, pvColor);
    }
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
  };

  return {
    group,
    stats: {
      roads: data.roads.length,
      buildings: data.buildings.length,
      water: data.water.length,
      landuse: data.landuse.length,
      ms: performance.now() - t0,
    },
    bounds,
    setPv,
  };
}

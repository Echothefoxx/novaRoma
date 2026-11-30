import * as THREE from 'three';
import type { FootHeat } from '../sim/heat';

const LOW = new THREE.Color(0x22d3ee);
const MID = new THREE.Color(0xf5b942);
const HIGH = new THREE.Color(0xef4d5a);

/** One flat tile per heat cell, coloured by how many walkers are on it. */
export class HeatmapView {
  readonly group = new THREE.Group();
  readonly districtGroup = new THREE.Group();

  private readonly tiles: THREE.InstancedMesh;
  private readonly heat: FootHeat;
  private readonly scratch = new THREE.Color();
  private readonly max = 14;

  constructor(heat: FootHeat) {
    this.heat = heat;
    this.group.name = 'foot-heatmap';

    const geo = new THREE.PlaneGeometry(heat.cellSize * 0.92, heat.cellSize * 0.92);
    geo.rotateX(-Math.PI / 2);
    this.tiles = new THREE.InstancedMesh(
      geo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      Math.max(1, heat.cells.length),
    );
    this.tiles.frustumCulled = false;

    const dummy = new THREE.Object3D();
    heat.cells.forEach((cell, i) => {
      dummy.position.set(cell.x + heat.cellSize / 2, 0.9, cell.z + heat.cellSize / 2);
      dummy.updateMatrix();
      this.tiles.setMatrixAt(i, dummy.matrix);
      this.tiles.setColorAt(i, LOW);
    });
    this.tiles.instanceMatrix.needsUpdate = true;
    if (this.tiles.instanceColor) this.tiles.instanceColor.needsUpdate = true;
    this.tiles.count = heat.cells.length;
    this.group.add(this.tiles);

    // district outlines
    const lineMat = new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.8 });
    for (const district of heat.districts) {
      const points: THREE.Vector3[] = [];
      for (const ring of district.rings) {
        for (const [x, z] of ring) points.push(new THREE.Vector3(x, 1.6, z));
        points.push(new THREE.Vector3(ring[0][0], 1.6, ring[0][1]));
      }
      const geoLine = new THREE.BufferGeometry().setFromPoints(points);
      this.districtGroup.add(new THREE.LineSegments(geoLine, lineMat));
    }
    this.group.add(this.districtGroup);
  }

  refresh(): void {
    if (!this.group.visible) return;
    const { cells } = this.heat;
    for (let i = 0; i < cells.length; i++) {
      const count = cells[i].count;
      if (count === 0) {
        this.scratch.setHex(0x0e2a30);
      } else if (count <= 2) {
        this.scratch.copy(LOW);
      } else {
        const t = Math.min(1, (count - 2) / this.max);
        this.scratch.copy(MID).lerp(HIGH, t);
      }
      this.tiles.setColorAt(i, this.scratch);
    }
    if (this.tiles.instanceColor) this.tiles.instanceColor.needsUpdate = true;
  }
}

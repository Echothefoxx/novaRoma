import * as THREE from 'three';
import type { Dock, FerryService } from '../sim/ferries';
import type { WaterLine } from '../sim/waterbus';

const SKY = 0x38bdf8;

/** Sky-blue overlay: route lines, piers and the fictional boat hulls. */
export class WaterbusView {
  readonly group = new THREE.Group();
  private readonly boats: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();

  constructor(lines: WaterLine[], docks: Dock[]) {
    this.group.name = 'waterbus';

    // solid tubes instead of thin lines so the fictional routes read from city scale
    const lineMat = new THREE.MeshBasicMaterial({
      color: SKY,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    for (const line of lines) {
      const points = line.path.map(([x, z]) => new THREE.Vector3(x, 2.6, z));
      if (points.length < 2) continue;
      const curve = new THREE.CatmullRomCurve3(points);
      const geo = new THREE.TubeGeometry(curve, Math.max(24, points.length * 3), 7, 8, false);
      this.group.add(new THREE.Mesh(geo, lineMat));
    }

    const pierMat = new THREE.MeshBasicMaterial({ color: SKY });
    const ringGeo = new THREE.TorusGeometry(14, 1.3, 8, 24);
    ringGeo.rotateX(-Math.PI / 2);
    for (const dock of docks) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 2.2, 12), pierMat);
      base.position.set(dock.pos[0], 1.1, dock.pos[1]);
      const ring = new THREE.Mesh(ringGeo, pierMat);
      ring.position.set(dock.pos[0], 3, dock.pos[1]);
      this.group.add(base, ring);
    }

    const hull = new THREE.BoxGeometry(18, 2.5, 5.6);
    hull.translate(0, 1.25, 0);
    this.boats = new THREE.InstancedMesh(
      hull,
      new THREE.MeshLambertMaterial({ color: SKY, emissive: 0x0b3b52 }),
      Math.max(1, lines.length * 3),
    );
    this.boats.frustumCulled = false;
    this.group.add(this.boats);
  }

  update(service: FerryService): void {
    let i = 0;
    for (const ferry of service.ferries) {
      const pos = service.position(ferry);
      this.dummy.position.set(pos[0], 0.5, pos[1]);
      this.dummy.rotation.set(0, service.heading(ferry), 0);
      this.dummy.updateMatrix();
      this.boats.setMatrixAt(i++, this.dummy.matrix);
    }
    this.boats.count = i;
    this.boats.instanceMatrix.needsUpdate = true;
  }
}

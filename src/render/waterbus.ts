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

    const lineMat = new THREE.LineBasicMaterial({ color: SKY, transparent: true, opacity: 0.8 });
    for (const line of lines) {
      const points = line.path.map(([x, z]) => new THREE.Vector3(x, 1.5, z));
      const geo = new THREE.BufferGeometry().setFromPoints(points);
      this.group.add(new THREE.Line(geo, lineMat));
    }

    const pierMat = new THREE.MeshBasicMaterial({ color: SKY });
    const ringGeo = new THREE.TorusGeometry(10, 0.8, 8, 22);
    ringGeo.rotateX(-Math.PI / 2);
    for (const dock of docks) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 1.6, 12), pierMat);
      base.position.set(dock.pos[0], 0.8, dock.pos[1]);
      const ring = new THREE.Mesh(ringGeo, pierMat);
      ring.position.set(dock.pos[0], 2, dock.pos[1]);
      this.group.add(base, ring);
    }

    const hull = new THREE.BoxGeometry(15, 1.8, 4.6);
    hull.translate(0, 0.9, 0);
    this.boats = new THREE.InstancedMesh(
      hull,
      new THREE.MeshLambertMaterial({ color: SKY, emissive: 0x0b3b52 }),
      Math.max(1, lines.length),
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

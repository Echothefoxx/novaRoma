import * as THREE from 'three';
import type { Controller, SignalSystem } from '../sim/signals';
import type { Pad } from '../sim/drones';
import type { Dock } from '../sim/ferries';

const GREEN = new THREE.Color(0x2ee66b);
const YELLOW = new THREE.Color(0xf5b942);
const RED = new THREE.Color(0xef4d5a);
const PED = new THREE.Color(0x22d3ee);
const COLORS = [GREEN, YELLOW, RED, PED];

const SYS_TRAFFIC = 0x1f8ea0;
const SYS_DRONE = 0xa78bfa;
const SYS_FERRY = 0x34d399;

/** green | yellow | red | pedestrian walk window */
function lampCode(c: Controller): number {
  if (c.pedWalk) return 3;
  if (c.phase >= c.groups.length) return 2;
  return c.t > c.activeGreen - c.yellow ? 1 : 0;
}

/** Adds colour-coded markers for the three placeable smart systems. */
export class SystemMarkers {
  readonly group = new THREE.Group();
  readonly signalsGroup = new THREE.Group();
  readonly dronesGroup = new THREE.Group();
  readonly ferriesGroup = new THREE.Group();

  private readonly controllers: Controller[];
  private readonly heads: THREE.InstancedMesh;
  private readonly state: Int8Array;

  constructor(signals: SignalSystem, pads: Pad[], docks: Dock[]) {
    this.group.name = 'system-markers';
    this.controllers = signals.controllers;
    this.state = new Int8Array(this.controllers.length).fill(-1);

    const dummy = new THREE.Object3D();
    const n = Math.max(1, this.controllers.length);

    const poleGeo = new THREE.CylinderGeometry(0.9, 1.25, 9.4, 6);
    poleGeo.translate(0, 4.7, 0);
    const poles = new THREE.InstancedMesh(
      poleGeo,
      new THREE.MeshBasicMaterial({ color: SYS_TRAFFIC }),
      n,
    );
    poles.frustumCulled = false;

    const headGeo = new THREE.BoxGeometry(5.2, 5.2, 5.2);
    this.heads = new THREE.InstancedMesh(
      headGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      n,
    );
    this.heads.frustumCulled = false;

    const startColor = new THREE.Color(0xef4d5a);
    for (let i = 0; i < this.controllers.length; i++) {
      const [x, z] = this.controllers[i].pos;
      dummy.position.set(x, 0, z);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, 10.2, z);
      dummy.updateMatrix();
      this.heads.setMatrixAt(i, dummy.matrix);
      this.heads.setColorAt(i, startColor);
    }
    poles.instanceMatrix.needsUpdate = true;
    this.heads.instanceMatrix.needsUpdate = true;
    if (this.heads.instanceColor) this.heads.instanceColor.needsUpdate = true;

    this.signalsGroup.add(poles, this.heads);
    this.group.add(this.signalsGroup);

    // drone charging pads
    const ringGeo = new THREE.RingGeometry(9, 14, 22);
    ringGeo.rotateX(-Math.PI / 2);
    const rings = new THREE.InstancedMesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: SYS_DRONE,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      Math.max(1, pads.length),
    );
    rings.frustumCulled = false;
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      dummy.position.set(pad.pos[0], pad.y + 0.8, pad.pos[1]);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      rings.setMatrixAt(i, dummy.matrix);
    }
    rings.instanceMatrix.needsUpdate = true;
    rings.count = pads.length;
    this.dronesGroup.add(rings);
    this.group.add(this.dronesGroup);

    // ferry docks
    const dockMat = new THREE.MeshBasicMaterial({ color: SYS_FERRY });
    const dockRingGeo = new THREE.TorusGeometry(16, 1.6, 8, 28);
    dockRingGeo.rotateX(-Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: SYS_FERRY,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beamGeo = new THREE.CylinderGeometry(1.3, 1.3, 34, 10, 1, true);
    for (const dock of docks) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 2.4, 16), dockMat);
      base.position.set(dock.pos[0], 1.2, dock.pos[1]);
      const ring = new THREE.Mesh(dockRingGeo, dockMat);
      ring.position.set(dock.pos[0], 3, dock.pos[1]);
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(dock.pos[0], 17, dock.pos[1]);
      this.ferriesGroup.add(base, ring, beam);
    }
    this.group.add(this.ferriesGroup);
  }

  /** Recolour signal heads when their phase changes. */
  update(): void {
    let dirty = false;
    for (let i = 0; i < this.controllers.length; i++) {
      const code = lampCode(this.controllers[i]);
      if (this.state[i] === code) continue;
      this.state[i] = code;
      this.heads.setColorAt(i, COLORS[code]);
      dirty = true;
    }
    if (dirty && this.heads.instanceColor) this.heads.instanceColor.needsUpdate = true;
  }
}

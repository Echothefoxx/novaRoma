import * as THREE from 'three';
import type { Traffic } from '../sim/vehicles';
import { sampleLane } from '../sim/vehicles';
import type { DroneFleet } from '../sim/drones';
import type { Pedestrians } from '../sim/pedestrians';
import type { FerryService } from '../sim/ferries';
import type { Vec2 } from '../sim/types';

const CAR_COLORS = [0xe4e6e8, 0x9aa3ad, 0x4a5560, 0xc94f3d, 0x2f6fa8, 0xd8b23a, 0x2f8f5b, 0x1f2430];
const SYS_TRAFFIC = 0x22d3ee;
const SYS_DRONE = 0xa78bfa;
const SYS_FERRY = 0x34d399;

export class Agents {
  readonly group = new THREE.Group();
  readonly vehiclesGroup = new THREE.Group();
  readonly dronesGroup = new THREE.Group();
  readonly pedsGroup = new THREE.Group();
  readonly ferriesGroup = new THREE.Group();

  private readonly vehicles: THREE.InstancedMesh;
  private readonly drones: THREE.InstancedMesh;
  private readonly peds: THREE.InstancedMesh;
  private readonly ferries: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly a: Vec2 = [0, 0];
  private readonly b: Vec2 = [0, 0];

  constructor(vehicleCapacity: number, droneCount: number, pedCount: number, ferryCount: number) {
    this.group.name = 'agents';

    const carGeo = new THREE.BoxGeometry(4.6, 1.7, 1.9);
    carGeo.translate(0, 0.85, 0);
    this.vehicles = new THREE.InstancedMesh(
      carGeo,
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      Math.max(vehicleCapacity, 1),
    );
    const c = new THREE.Color();
    for (let i = 0; i < vehicleCapacity; i++) {
      c.setHex(CAR_COLORS[i % CAR_COLORS.length]);
      this.vehicles.setColorAt(i, c);
    }
    if (this.vehicles.instanceColor) this.vehicles.instanceColor.needsUpdate = true;
    this.vehicles.frustumCulled = false;
    this.vehiclesGroup.add(this.vehicles);

    const droneGeo = new THREE.BoxGeometry(2.8, 0.8, 2.8);
    this.drones = new THREE.InstancedMesh(
      droneGeo,
      new THREE.MeshLambertMaterial({ color: SYS_DRONE, emissive: 0x35245a }),
      Math.max(droneCount, 1),
    );
    this.drones.frustumCulled = false;
    this.dronesGroup.add(this.drones);

    const pedGeo = new THREE.BoxGeometry(0.85, 2, 0.85);
    pedGeo.translate(0, 0.875, 0);
    this.peds = new THREE.InstancedMesh(
      pedGeo,
      new THREE.MeshLambertMaterial({ color: SYS_TRAFFIC, emissive: 0x0a3a42 }),
      Math.max(pedCount, 1),
    );
    this.peds.frustumCulled = false;
    this.pedsGroup.add(this.peds);

    const hullGeo = new THREE.BoxGeometry(18, 2.2, 5.2);
    hullGeo.translate(0, 1.1, 0);
    this.ferries = new THREE.InstancedMesh(
      hullGeo,
      new THREE.MeshLambertMaterial({ color: SYS_FERRY, emissive: 0x0d3527 }),
      Math.max(ferryCount, 1),
    );
    this.ferries.frustumCulled = false;
    this.ferriesGroup.add(this.ferries);

    this.group.add(this.vehiclesGroup, this.dronesGroup, this.pedsGroup, this.ferriesGroup);
  }

  update(traffic: Traffic, drones: DroneFleet, peds: Pedestrians, ferries: FerryService): void {
    // vehicles
    let n = 0;
    for (const v of traffic.pool) {
      if (!v.alive) continue;
      const lane = traffic.graph.lanes[v.lane];
      if (!lane) continue;
      sampleLane(lane, v.s, this.a);
      sampleLane(lane, Math.min(v.s + 2, lane.length), this.b);
      const heading = Math.atan2(-(this.b[1] - this.a[1]), this.b[0] - this.a[0]);
      this.dummy.position.set(this.a[0], 0.2, this.a[1]);
      this.dummy.rotation.set(0, heading, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.vehicles.setMatrixAt(n++, this.dummy.matrix);
    }
    this.vehicles.count = n;
    this.vehicles.instanceMatrix.needsUpdate = true;

    // drones
    let d = 0;
    for (const drone of drones.drones) {
      this.dummy.position.set(drone.pos[0], drone.alt, drone.pos[1]);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.drones.setMatrixAt(d++, this.dummy.matrix);
    }
    this.drones.count = d;
    this.drones.instanceMatrix.needsUpdate = true;

    // pedestrians
    let p = 0;
    for (let i = 0; i < peds.active; i++) {
      const ped = peds.pool[i];
      peds.position(ped, this.a);
      this.dummy.position.set(this.a[0], 0.1, this.a[1]);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.peds.setMatrixAt(p++, this.dummy.matrix);
    }
    this.peds.count = p;
    this.peds.instanceMatrix.needsUpdate = true;

    // ferries
    let f = 0;
    for (const ferry of ferries.ferries) {
      const pos = ferries.position(ferry);
      this.dummy.position.set(pos[0], 0.6, pos[1]);
      this.dummy.rotation.set(0, ferries.heading(ferry), 0);
      this.dummy.updateMatrix();
      this.ferries.setMatrixAt(f++, this.dummy.matrix);
    }
    this.ferries.count = f;
    this.ferries.instanceMatrix.needsUpdate = true;
  }
}

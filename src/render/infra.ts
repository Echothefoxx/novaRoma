import * as THREE from 'three';

export interface InfraBundle {
  group: THREE.Group;
  /** 0..1 solar output — brightens the panel material. */
  setSolar(factor: number): void;
}

function band(color: number, opacity = 1): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity });
}

/** Nuclear plant: two hyperbolic-ish cooling towers + reactor block, with a plume. */
function buildNuclear(): THREE.Group {
  const plant = new THREE.Group();
  plant.name = 'nuclear';

  const shell = new THREE.MeshLambertMaterial({ color: 0xb9c1c6, flatShading: true });
  const towerGeo = new THREE.CylinderGeometry(26, 46, 78, 18, 1, true);
  for (const dx of [-70, 30]) {
    const tower = new THREE.Mesh(towerGeo, shell);
    tower.position.set(dx, 39, 0);
    plant.add(tower);
  }

  const block = new THREE.Mesh(
    new THREE.BoxGeometry(120, 26, 64),
    new THREE.MeshLambertMaterial({ color: 0x8f9aa2, flatShading: true }),
  );
  block.position.set(-10, 13, 90);
  plant.add(block);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(30, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0xd7dde0 }),
  );
  dome.position.set(-10, 26, 90);
  plant.add(dome);

  const plume = new THREE.Mesh(new THREE.ConeGeometry(40, 150, 14, 1, true), band(0xd8e6ee, 0.16));
  plume.position.set(-70, 155, 0);
  plume.rotation.x = Math.PI;
  plant.add(plume);

  const pad = new THREE.Mesh(new THREE.CircleGeometry(220, 24), band(0x2b3136));
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.1;
  plant.add(pad);

  // energy-grid colour beacons
  const beacon = new THREE.MeshBasicMaterial({ color: 0xf5b942 });
  for (const dx of [-70, 30]) {
    const light = new THREE.Mesh(new THREE.SphereGeometry(7, 10, 8), beacon);
    light.position.set(dx, 82, 0);
    plant.add(light);
  }

  return plant;
}

/** Ground-mount solar farm: rows of tilted panels inside a fenced parcel. */
function buildSolarFarm(): { group: THREE.Group; material: THREE.MeshLambertMaterial } {
  const farm = new THREE.Group();
  farm.name = 'solar-farm';

  const material = new THREE.MeshLambertMaterial({ color: 0x24455c });

  const cols = 26;
  const rows = 14;
  const panel = new THREE.BoxGeometry(30, 0.6, 10);
  const panels = new THREE.InstancedMesh(panel, material, cols * rows);
  const dummy = new THREE.Object3D();
  let i = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      dummy.position.set((c - cols / 2) * 40, 1.6, (r - rows / 2) * 24);
      dummy.rotation.set(-0.42, 0, 0);
      dummy.updateMatrix();
      panels.setMatrixAt(i++, dummy.matrix);
    }
  }
  panels.instanceMatrix.needsUpdate = true;
  farm.add(panels);

  const fence = new THREE.Mesh(
    new THREE.PlaneGeometry(cols * 42, rows * 26),
    band(0x2f3a30),
  );
  fence.rotation.x = -Math.PI / 2;
  fence.position.y = 0.08;
  farm.add(fence);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(12, 12, 8), band(0xf5b942));
  beacon.position.set(0, 22, 0);
  farm.add(beacon);

  return { group: farm, material };
}

export function buildInfrastructure(nuclearAt: [number, number], solarAt: [number, number]): InfraBundle {
  const group = new THREE.Group();
  group.name = 'infrastructure';

  const nuclear = buildNuclear();
  nuclear.position.set(nuclearAt[0], 0, nuclearAt[1]);
  group.add(nuclear);

  const solar = buildSolarFarm();
  solar.group.position.set(solarAt[0], 0, solarAt[1]);
  group.add(solar.group);

  const dark = new THREE.Color(0x24455c);
  const bright = new THREE.Color(0x5f9fc4);
  const scratch = new THREE.Color();

  return {
    group,
    setSolar(factor: number): void {
      const f = Math.max(0, Math.min(1, factor));
      scratch.copy(dark).lerp(bright, f);
      solar.material.color.copy(scratch);
    },
  };
}

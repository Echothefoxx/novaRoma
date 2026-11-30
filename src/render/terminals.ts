import * as THREE from 'three';
import type { Dock } from '../sim/ferries';
import type { IntegrationTerminal } from '../sim/terminals';

const ROSE = 0xfb7185;

/** Canopy + bus bays + ferry ramp drawn on top of each integration dock. */
export function buildTerminals(docks: Dock[], terminals: IntegrationTerminal[]): THREE.Group {
  const group = new THREE.Group();
  group.name = 'integration-terminals';

  const concrete = new THREE.MeshLambertMaterial({ color: 0x6d7479, flatShading: true });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x9aa3ab, flatShading: true });
  const accent = new THREE.MeshBasicMaterial({ color: ROSE });
  const busMat = new THREE.MeshLambertMaterial({ color: 0xdfe4e6, flatShading: true });

  for (const terminal of terminals) {
    const dock = docks[terminal.dock];
    if (!dock) continue;
    const [x, z] = dock.pos;
    const site = new THREE.Group();
    site.position.set(x, 0, z);

    const platform = new THREE.Mesh(new THREE.BoxGeometry(54, 1.2, 30), concrete);
    platform.position.y = 0.6;
    site.add(platform);

    // canopy over the interchange hall
    const roof = new THREE.Mesh(new THREE.BoxGeometry(48, 0.8, 24), roofMat);
    roof.position.set(0, 8.4, 0);
    site.add(roof);

    const fascia = new THREE.Mesh(new THREE.BoxGeometry(49, 1.1, 1.1), accent);
    fascia.position.set(0, 8.9, 12.2);
    site.add(fascia);

    for (const dx of [-22, 22]) {
      for (const dz of [-10, 10]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 8.4, 1.1), concrete);
        pillar.position.set(dx, 4.2, dz);
        site.add(pillar);
      }
    }

    // bus bays on the landward side
    const busGeo = new THREE.BoxGeometry(12, 3.2, 2.8);
    for (let i = 0; i < 3; i++) {
      const bus = new THREE.Mesh(busGeo, busMat);
      bus.position.set(-14 + i * 14, 2.8, -21);
      site.add(bus);
      const bay = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.12, 4.6), accent);
      bay.position.set(-14 + i * 14, 1.3, -21);
      site.add(bay);
    }

    // gangway down to the water
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(8, 0.4, 5), accent);
    ramp.position.set(0, 1.4, 17);
    ramp.rotation.x = -0.18;
    site.add(ramp);

    // quay ring so the interchange reads at city scale
    const ringGeo = new THREE.TorusGeometry(37, 1.9, 8, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, accent);
    ring.position.y = 2.2;
    site.add(ring);

    // beacon shaft + lamp make the interchange visible from across the city
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(2.4, 2.4, 46, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: ROSE,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    beacon.position.y = 23;
    site.add(beacon);

    const lamp = new THREE.Mesh(new THREE.SphereGeometry(4.4, 12, 8), accent);
    lamp.position.y = 46;
    site.add(lamp);

    group.add(site);
  }

  return group;
}

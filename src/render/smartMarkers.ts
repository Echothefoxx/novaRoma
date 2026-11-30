import * as THREE from 'three';

export type SmartKind = 'energy' | 'ferry' | 'terminal' | 'waterbus';

export interface SmartMarkerSpec {
  label: string;
  kind: SmartKind;
  x: number;
  z: number;
  /** height of the floating pin above ground, in metres */
  y?: number;
  color: number;
}

interface Pin {
  pin: THREE.Group;
  ring: THREE.Mesh;
  phase: number;
  baseY: number;
}

function headGeometry(kind: SmartKind): THREE.BufferGeometry {
  switch (kind) {
    case 'energy':
      return new THREE.OctahedronGeometry(10);
    case 'ferry':
      return new THREE.ConeGeometry(10, 18, 4);
    case 'terminal':
      return new THREE.TetrahedronGeometry(13);
    default:
      return new THREE.IcosahedronGeometry(9);
  }
}

/**
 * Hovering 3D markers, one per smart-city asset, colour-coded by system. Each
 * pin sits on a light shaft with a pulsing ground ring so the addition is
 * readable at city scale; the pins bob and spin so they stay obviously alive.
 */
export class SmartMarkers {
  readonly group = new THREE.Group();
  private readonly pins: Pin[] = [];

  constructor(specs: SmartMarkerSpec[]) {
    this.group.name = 'smart-markers';

    const tipGeo = new THREE.ConeGeometry(4.6, 12, 4);
    tipGeo.rotateX(Math.PI);

    for (const spec of specs) {
      const color = new THREE.Color(spec.color);
      const baseY = spec.y ?? 80;
      const site = new THREE.Group();
      site.position.set(spec.x, 0, spec.z);
      site.name = `smart-marker-${spec.kind}`;

      // ground halo
      const ringGeo = new THREE.TorusGeometry(17, 1.5, 8, 26);
      ringGeo.rotateX(-Math.PI / 2);
      const ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      ring.position.y = 2.4;
      site.add(ring);

      // light shaft from the ground up to the pin
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(1.7, 1.7, baseY, 8, 1, true),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      shaft.position.y = baseY / 2;
      site.add(shaft);

      // floating pin: head + downward tip
      const pin = new THREE.Group();
      const material = new THREE.MeshBasicMaterial({ color });
      pin.add(new THREE.Mesh(headGeometry(spec.kind), material));
      const tip = new THREE.Mesh(tipGeo, material);
      tip.position.y = -13;
      pin.add(tip);
      pin.position.y = baseY;
      site.add(pin);

      this.pins.push({ pin, ring, phase: Math.random() * Math.PI * 2, baseY });
      this.group.add(site);
    }
  }

  get count(): number {
    return this.pins.length;
  }

  update(time: number): void {
    for (const p of this.pins) {
      p.pin.position.y = p.baseY + Math.sin(time * 1.7 + p.phase) * 3.2;
      p.pin.rotation.y = time * 0.9 + p.phase;
      const pulse = 0.78 + 0.22 * Math.sin(time * 2.3 + p.phase);
      p.ring.scale.setScalar(pulse);
      const mat = p.ring.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.55 + 0.35 * pulse;
    }
  }
}

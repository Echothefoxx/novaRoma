import * as THREE from 'three';
import type { FootHeat } from '../sim/heat';

const LOW = [34, 211, 238];
const MID = [245, 185, 66];
const HIGH = [239, 77, 90];

const MAX_PX = 1024;

function mix(a: number[], b: number[], t: number): number[] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Radial colour ramp: cyan (sparse) -> amber -> red (crowded). */
function ramp(t: number): number[] {
  const k = Math.min(1, Math.max(0, t));
  return k < 0.5 ? mix(LOW, MID, k * 2) : mix(MID, HIGH, (k - 0.5) * 2);
}

/**
 * Soft foot-traffic overlay: one canvas texture painted with additive radial
 * gradients and mapped onto a ground plane covering the centro districts, so
 * crowding reads as a continuous heat field instead of a grid of tiles.
 */
export class HeatmapView {
  readonly group = new THREE.Group();
  readonly districtGroup = new THREE.Group();
  readonly overlay: THREE.Mesh;

  private readonly heat: FootHeat;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private readonly minX: number;
  private readonly minZ: number;
  private readonly pxPerM: number;

  constructor(heat: FootHeat) {
    this.heat = heat;
    this.group.name = 'foot-heatmap';

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const cell of heat.cells) {
      minX = Math.min(minX, cell.x);
      maxX = Math.max(maxX, cell.x + heat.cellSize);
      minZ = Math.min(minZ, cell.z);
      maxZ = Math.max(maxZ, cell.z + heat.cellSize);
    }
    const pad = heat.cellSize * 2;
    minX -= pad;
    minZ -= pad;
    maxX += pad;
    maxZ += pad;
    const width = Math.max(1, maxX - minX);
    const depth = Math.max(1, maxZ - minZ);
    this.minX = minX;
    this.minZ = minZ;
    this.pxPerM = MAX_PX / Math.max(width, depth);

    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.max(64, Math.round(width * this.pxPerM));
    this.canvas.height = Math.max(64, Math.round(depth * this.pxPerM));
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable for the foot heatmap');
    this.ctx = ctx;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;

    const geo = new THREE.PlaneGeometry(width, depth);
    geo.rotateX(-Math.PI / 2);
    this.overlay = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        map: this.texture,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
      }),
    );
    this.overlay.name = 'foot-heat-overlay';
    this.overlay.position.set(minX + width / 2, 1.4, minZ + depth / 2);
    this.overlay.renderOrder = 2;
    this.group.add(this.overlay);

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

    this.refresh();
  }

  refresh(): void {
    if (!this.group.visible) return;
    const { ctx, heat } = this;
    const w = this.canvas.width;
    const h = this.canvas.height;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';

    let peak = 1;
    for (const cell of heat.cells) if (cell.count > peak) peak = cell.count;
    // adaptive scale so the busiest block of the day saturates the ramp
    const norm = Math.max(5, peak * 0.72);

    const radius = heat.cellSize * this.pxPerM * 1.4;
    for (const cell of heat.cells) {
      if (cell.count === 0) continue;
      const cx = (cell.x + heat.cellSize / 2 - this.minX) * this.pxPerM;
      const cy = (cell.z + heat.cellSize / 2 - this.minZ) * this.pxPerM;
      const t = Math.min(1, cell.count / norm);
      const [r, g, b] = ramp(t);
      const rgb = `${r.toFixed(0)},${g.toFixed(0)},${b.toFixed(0)}`;
      const spread = radius * (1 + 0.85 * t);
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, spread);
      grad.addColorStop(0, `rgba(${rgb},${(0.18 + 0.62 * t).toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(${rgb},${(0.09 + 0.3 * t).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, spread, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'source-over';
    this.texture.needsUpdate = true;
  }
}

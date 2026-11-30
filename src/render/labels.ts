import * as THREE from 'three';

export interface LabelSpec {
  text: string;
  x: number;
  z: number;
  /** CSS colour used for both the text and its border. */
  color: string;
  /** Label height in world metres. */
  size?: number;
  y?: number;
}

const FONT_PX = 48;

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
  ctx.lineTo(x + w, y + h - r);
  ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  ctx.lineTo(x + r, y + h);
  ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  ctx.lineTo(x, y + r);
  ctx.arc(x + r, y + r, r, Math.PI, (Math.PI * 3) / 2);
  ctx.closePath();
}

/** Pill-shaped text drawn on a canvas, so labels stay crisp without a font asset. */
function labelTexture(text: string, color: string): { map: THREE.CanvasTexture; aspect: number } {
  const font = `600 ${FONT_PX}px ui-monospace, Menlo, Consolas, monospace`;
  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) throw new Error('2D canvas unavailable for map labels');
  probe.font = font;
  const pad = FONT_PX * 0.55;
  const w = Math.ceil(probe.measureText(text).width) + pad * 2;
  const h = Math.ceil(FONT_PX * 1.9);

  const canvas = document.createElement('canvas');
  canvas.width = w * 2;
  canvas.height = h * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable for map labels');
  ctx.scale(2, 2);
  ctx.font = font;

  roundRect(ctx, 3, 3, w - 6, h - 6, (h - 6) / 2);
  ctx.fillStyle = 'rgba(8, 15, 22, 0.84)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = color;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 1);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return { map, aspect: w / h };
}

/** Camera-facing text sprites pinned over the city, drawn above geometry so they stay legible. */
export class MapLabels {
  readonly group = new THREE.Group();

  constructor(specs: LabelSpec[]) {
    this.group.name = 'map-labels';
    for (const spec of specs) {
      const { map, aspect } = labelTexture(spec.text, spec.color);
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          fog: false,
        }),
      );
      const height = spec.size ?? 190;
      sprite.scale.set(height * aspect, height, 1);
      sprite.position.set(spec.x, spec.y ?? 70, spec.z);
      sprite.renderOrder = 30;
      this.group.add(sprite);
    }
  }
}

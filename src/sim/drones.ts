import type { Vec2 } from './types';
import type { Building } from '../geo/types';
import type { TangentProjection } from '../geo/project';

export type DroneState = 'idle' | 'pickup' | 'cruise' | 'return' | 'queued' | 'charging';

export interface Pad {
  id: number;
  pos: Vec2;
  y: number;
  slots: number;
  occupied: number;
}

export interface Drone {
  id: number;
  state: DroneState;
  pos: Vec2;
  alt: number;
  target: Vec2;
  pad: number;
  battery: number;
  timer: number;
}

const BATTERY_KWH = 1.6;
const CRUISE_KW = 1.1;
const HOVER_KW = 1.7;
const CHARGE_KW = 3.2;
const SPEED = 13;
export const CRUISE_ALT = 110;
const RESERVE = 0.2;

const dist = (a: Vec2, b: Vec2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Rooftop charging pads on large commercial footprints near the city centre. */
export function rooftopPads(
  buildings: Building[],
  proj: TangentProjection,
  centre: Vec2 = [0, 0],
  radius = 2500,
): Pad[] {
  const pads: Pad[] = [];
  buildings.forEach((b, i) => {
    if (i % 3 !== 0 || b.g.length < 5 || b.h < 10) return;
    let x = 0;
    let z = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [lon, lat] of b.g) {
      const p = proj.toXZ(lon, lat);
      x += p[0];
      z += p[1];
      minX = Math.min(minX, p[0]);
      maxX = Math.max(maxX, p[0]);
      minZ = Math.min(minZ, p[1]);
      maxZ = Math.max(maxZ, p[1]);
    }
    const area = (maxX - minX) * (maxZ - minZ);
    if (area < 220) return;
    const cx = x / b.g.length;
    const cz = z / b.g.length;
    if (Math.hypot(cx - centre[0], cz - centre[1]) > radius) return;
    pads.push({ id: pads.length, pos: [cx, cz], y: b.h + 1, slots: 4, occupied: 0 });
  });
  return pads;
}

export class DroneFleet {
  readonly drones: Drone[] = [];

  constructor(
    readonly pads: Pad[],
    count = 40,
    centre: Vec2 = [0, 0],
  ) {
    if (pads.length === 0) return;
    for (let i = 0; i < count; i++) {
      const pad = pads[i % pads.length];
      this.drones.push({
        id: i,
        state: 'idle',
        pos: [pad.pos[0], pad.pos[1]],
        alt: pad.y + 2,
        target: [pad.pos[0], pad.pos[1]],
        pad: pad.id,
        battery: 0.6 + Math.random() * 0.4,
        timer: Math.random() * 3,
      });
    }
    void centre;
  }

  get charging(): number {
    let n = 0;
    for (const d of this.drones) if (d.state === 'charging') n++;
    return n;
  }

  private stationFor(drone: Drone): number {
    let best = drone.pad;
    let bestScore = Infinity;
    for (const pad of this.pads) {
      const d = dist(drone.pos, pad.pos);
      const need = ((d / SPEED) * CRUISE_KW) / 3600 / BATTERY_KWH;
      if (drone.battery - need < RESERVE * 0.5) continue;
      const score = d + pad.occupied * 45;
      if (score < bestScore) {
        bestScore = score;
        best = pad.id;
      }
    }
    return best;
  }

  step(dt: number, throttle: number): void {
    for (const d of this.drones) {
      switch (d.state) {
        case 'idle': {
          d.timer -= dt;
          d.alt = Math.max(d.alt - 20 * dt, this.pads[d.pad].y + 2);
          if (d.timer > 0) break;
          if (d.battery < RESERVE) {
            d.pad = this.stationFor(d);
            d.target = [this.pads[d.pad].pos[0], this.pads[d.pad].pos[1]];
            d.state = 'return';
            break;
          }
          const drop = this.pads[(Math.random() * this.pads.length) | 0];
          d.target = [drop.pos[0], drop.pos[1]];
          d.timer = 5;
          d.state = 'pickup';
          break;
        }
        case 'pickup': {
          d.alt = Math.min(CRUISE_ALT, d.alt + 26 * dt);
          d.battery -= (HOVER_KW * dt) / 3600 / BATTERY_KWH;
          d.timer -= dt;
          if (d.timer <= 0) d.state = 'cruise';
          break;
        }
        case 'cruise':
        case 'return': {
          const dx = d.target[0] - d.pos[0];
          const dz = d.target[1] - d.pos[1];
          const d0 = Math.hypot(dx, dz);
          const move = SPEED * dt;
          if (d0 <= move) {
            d.pos = [d.target[0], d.target[1]];
            if (d.state === 'return') {
              d.state = 'queued';
            } else {
              d.pad = this.stationFor(d);
              d.target = [this.pads[d.pad].pos[0], this.pads[d.pad].pos[1]];
              d.state = 'return';
            }
          } else {
            d.pos = [d.pos[0] + (dx / d0) * move, d.pos[1] + (dz / d0) * move];
            d.alt = Math.min(CRUISE_ALT, d.alt + 18 * dt);
          }
          d.battery -= (CRUISE_KW * dt) / 3600 / BATTERY_KWH;
          break;
        }
        case 'queued': {
          const pad = this.pads[d.pad];
          if (pad.occupied < pad.slots) {
            pad.occupied += 1;
            d.state = 'charging';
          }
          break;
        }
        case 'charging': {
          const pad = this.pads[d.pad];
          d.alt = Math.max(pad.y + 2, d.alt - 34 * dt);
          d.pos = [pad.pos[0], pad.pos[1]];
          d.battery = Math.min(1, d.battery + (CHARGE_KW * throttle * dt) / 3600 / BATTERY_KWH);
          if (d.battery >= 0.999) {
            pad.occupied = Math.max(0, pad.occupied - 1);
            d.timer = 1 + Math.random() * 4;
            d.state = 'idle';
          }
          break;
        }
      }
      d.battery = Math.max(0, d.battery);
    }
  }
}

export type SystemId = 'traffic' | 'drones' | 'energy' | 'ferries' | 'terminals' | 'waterbus';

export interface SystemDef {
  id: SystemId;
  label: string;
  color: number;
  css: string;
}

/** One colour per smart-city feature, used by the 3D layer, the filters and the HUD. */
export const SYSTEMS: SystemDef[] = [
  { id: 'traffic', label: 'Semáforos', color: 0x22d3ee, css: '#22d3ee' },
  { id: 'drones', label: 'Rede de drones', color: 0xa78bfa, css: '#a78bfa' },
  { id: 'energy', label: 'Malha energética', color: 0xf5b942, css: '#f5b942' },
  { id: 'ferries', label: 'Balsas & Pontes autônomas', color: 0x34d399, css: '#34d399' },
  { id: 'terminals', label: 'Novos T.I.s', color: 0xfb7185, css: '#fb7185' },
  { id: 'waterbus', label: 'TVA (Transporte Veloz sobre Água)', color: 0x38bdf8, css: '#38bdf8' },
];

export const systemById = (id: SystemId): SystemDef => SYSTEMS.find((s) => s.id === id) as SystemDef;

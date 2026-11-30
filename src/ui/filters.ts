import { SYSTEMS } from './theme';

export type LayerId =
  | 'base'
  | 'vehicles'
  | 'traffic'
  | 'drones'
  | 'energy'
  | 'ferries'
  | 'terminals'
  | 'waterbus'
  | 'heat';
export type Layers = Record<LayerId, boolean>;

interface Row {
  id: LayerId;
  label: string;
  css: string;
}

const ROWS: Row[] = [
  { id: 'base', label: 'Mapa da Cidade', css: '#8fa6b8' },
  { id: 'vehicles', label: 'Carros', css: '#d9e8f2' },
  ...SYSTEMS.map((s) => ({ id: s.id as LayerId, label: s.label, css: s.css })),
  { id: 'heat', label: 'Mapa de Calor de Pedestres · centro', css: 'linear-gradient(90deg,#22d3ee,#f5b942,#ef4d5a)' },
];

export function mountFilters(host: HTMLElement, layers: Layers, onChange: () => void): void {
  host.innerHTML = [
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">',
    '<b style="color:#8ce9f7;letter-spacing:.05em">SMART CITY LAYERS</b>',
    '</div>',
    `<div class="chips">${ROWS.map(
      (row) =>
        `<label class="chip" style="color:${row.css}">` +
        `<input type="checkbox" data-layer="${row.id}" ${layers[row.id] ? 'checked' : ''}/>` +
        `<span class="dot" style="background:${row.css}"></span> ${row.label}</label>`,
    ).join('')}</div>`,
    '<div style="color:#8fa6b8;font-size:11px;margin:-2px 0 9px;line-height:1.6">' +
      'LEGENDA: \n Verde/amarelo/vermelho - Semáforo adaptativo \n Ciano = Pedestres \n brilho no chão - Heatmap \n ps: freebuff n é bom de descrições @~@ \n preguiça pra deixar comments q ngm vai ler, ent: Era pra eu ter chamado o proj. de cidade woke</div>',
    '<div style="display:flex;gap:6px">',
    '<button class="btn" data-mode="additions" style="flex:1">Só adições</button>',
    '<button class="btn" data-mode="all" style="flex:1">Tudo</button>',
    '</div>',
  ].join('');

  const boxes = Array.from(host.querySelectorAll<HTMLInputElement>('input[data-layer]'));

  host.addEventListener('change', (ev) => {
    const input = ev.target as HTMLInputElement;
    const id = input.dataset.layer as LayerId | undefined;
    if (!id) return;
    layers[id] = input.checked;
    onChange();
  });

  host.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-mode]');
    if (!btn) return;
    const additionsOnly = btn.dataset.mode === 'additions';
    for (const box of boxes) {
      const id = box.dataset.layer as LayerId;
      box.checked = additionsOnly ? id !== 'base' : true;
      layers[id] = box.checked;
    }
    onChange();
  });
}

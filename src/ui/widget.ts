export interface WidgetStats {
  clock: string;
  vehicles: number;
  drones: number;
  charging: number;
  passengers: number;
}

export interface WidgetDeps {
  /** Called when a ferry ticket is bought; adds the rider to the sim queue. */
  onBuyFerry(routeIndex: number): void;
  getStats(): WidgetStats;
  getTerminals(): { count: number; buses: number; riders: number };
  /** Next departure for each TVA line, in seconds (Infinity when suspended). */
  getTva(): { lines: { name: string; next: number }[] };
}

interface RouteDef {
  id: string;
  label: string;
  sub: string;
  price: number;
  ferryRoute: number | null;
  badge?: string;
}

interface Ticket {
  code: string;
  label: string;
  price: number;
  boughtAt: number;
  expiresAt: number;
}

const ROUTES: RouteDef[] = [
  {
    id: 'integ-recife',
    label: 'Integração · Recife Antigo',
    sub: 'Barca + ônibus urbano · terminal no cais',
    price: 6.9,
    ferryRoute: 0,
    badge: 'integração',
  },
  {
    id: 'integ-beberibe',
    label: 'Integração · Beberibe',
    sub: 'Barca + ônibus urbano · terminal no cais',
    price: 6.9,
    ferryRoute: 1,
    badge: 'integração',
  },
  { id: 'ferry-capibaribe', label: 'Barca · Capibaribe', sub: 'Recife Antigo ↔ Casa Forte', price: 4.5, ferryRoute: 0 },
  { id: 'ferry-beberibe', label: 'Barca · Beberibe', sub: 'Recife Antigo ↔ Beberibe', price: 4.5, ferryRoute: 1 },
  { id: 'bus-101', label: 'Ônibus 101', sub: 'Boa Viagem · integração', price: 5.2, ferryRoute: null },
  { id: 'bus-204', label: 'Ônibus 204', sub: 'Casa Forte · centro', price: 5.2, ferryRoute: null },
];

const VALID_MS = 2 * 60 * 60 * 1000;

const money = (v: number): string => `R$ ${v.toFixed(2).replace('.', ',')}`;

function departureText(seconds: number): string {
  if (!Number.isFinite(seconds)) return 'suspensa';
  if (seconds <= 30) return 'agora';
  return `em ${Math.ceil(seconds / 60)} min`;
}

function clockOf(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function qrCells(code: number): string {
  let seed = code;
  const cells: string[] = [];
  for (let i = 0; i < 25; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    cells.push(seed % 3 === 0 ? '<i class="on"></i>' : '<i></i>');
  }
  return `<span class="qr">${cells.join('')}</span>`;
}

export function mountWidget(host: HTMLElement, deps: WidgetDeps): { render(): void } {
  let balance = 50;
  let nextCode = 4821;
  let tab: 'buy' | 'tickets' = 'buy';
  let notice = '';
  let collapsed = true;

  const tickets: Ticket[] = [];

  const buy = (route: RouteDef): void => {
    if (balance < route.price) {
      notice = 'Saldo insuficiente — recarregue a carteira.';
      return;
    }
    balance -= route.price;
    const now = Date.now();
    tickets.unshift({
      code: `RC-${nextCode++}`,
      label: route.label,
      price: route.price,
      boughtAt: now,
      expiresAt: now + VALID_MS,
    });
    if (route.ferryRoute !== null) deps.onBuyFerry(route.ferryRoute);
    notice = `${route.label} emitida · embarque liberado no cais`;
  };

  const render = (): void => {
    const s = deps.getStats();
    host.classList.toggle('collapsed', collapsed);

    if (collapsed) {
      host.innerHTML =
        `<button class="handle" data-expand="1" title="Abrir o app da cidade">` +
        `<span><b>RECIFE SMART</b><span class="muted" style="margin-left:8px">${s.clock}</span></span>` +
        '<span class="muted" style="font-size:11px">abrir ▾</span></button>';
      return;
    }

    const terminals = deps.getTerminals();
    const now = Date.now();

    const tvaRows = deps
      .getTva()
      .lines.map(
        (line, i) =>
          `<div class="route" style="padding:5px 0"><div class="name" style="font-weight:500">${line.name}</div>` +
          `<span class="price" data-tva-next="${i}">${departureText(line.next)}</span></div>`,
      )
      .join('');

    const routeRows = ROUTES.map((r) => {
      return (
        `<div class="route"><div><div class="name">${r.label}</div>` +
        `<div class="sub">${r.sub}${
          r.badge ? ` · <span class="badge" style="background:rgba(251,113,133,.18);color:#fda4af">${r.badge}</span>` : ''
        }</div></div>` +
        `<div style="text-align:right"><div class="price">${money(r.price)}</div>` +
        `<button class="btn" data-buy="${r.id}" style="margin-top:4px">Comprar</button></div></div>`
      );
    }).join('');

    const ticketRows =
      tickets.length === 0
        ? '<div class="empty">Nenhum bilhete ainda.<br/>Compre na aba “Comprar”.</div>'
        : tickets
            .map((t) => {
              const expired = t.expiresAt < now;
              return (
                `<div class="ticket"><div>` +
                `<div class="name" style="font-weight:600;color:#e6f2fa">${t.label}</div>` +
                `<div class="sub">${t.code} · ${money(t.price)}</div>` +
                `<div class="sub">${
                  expired ? 'Expirado' : `Válido até ${clockOf(t.expiresAt)}`
                } · <span class="badge">${expired ? 'expirado' : 'válido'}</span></div>` +
                `</div>${qrCells(Number(t.code.slice(3)))}</div>`
              );
            })
            .join('');

    host.innerHTML = `<div class="screen">
      <div class="brand"><b>RECIFE SMART</b>
        <span style="display:flex;align-items:center;gap:8px">
          <span class="muted">${s.clock}</span>
          <button class="icon-btn" data-collapse="1" title="Minimizar">–</button>
        </span>
      </div>
      <div class="card">
        <div class="muted">Carteira de transporte</div>
        <div style="display:flex;justify-content:space-between;align-items:baseline">
          <span class="balance">${money(balance)}</span>
          <button class="btn" data-topup="1">+ R$ 20</button>
        </div>
      </div>
      <div class="card" style="padding:8px 10px">
        <div class="muted" style="font-size:11px">ao vivo na capital</div>
        <div>${s.vehicles} veículos · ${s.drones} drones (${s.charging} carregando)</div>
        <div>${s.passengers} passageiros nas barcas</div>
        <div>${terminals.count} terminais integrados · ${terminals.buses} ônibus (${terminals.riders} pax)</div>
      </div>
      <div class="card" style="padding:8px 10px">
        <div class="muted" style="font-size:11px">TVA · próximas partidas</div>
        ${tvaRows || '<div class="empty">Sem serviço agora.</div>'}
      </div>
      <div class="tabs">
        <button data-tab="buy" class="${tab === 'buy' ? 'on' : ''}">Comprar</button>
        <button data-tab="tickets" class="${tab === 'tickets' ? 'on' : ''}">Bilhetes (${tickets.length})</button>
      </div>
      ${tab === 'buy' ? routeRows : ticketRows}
      ${notice ? `<div class="muted" style="margin-top:10px;color:#8ce9f7">${notice}</div>` : ''}
    </div>`;
  };

  host.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement;
    if (target.closest('[data-expand]')) {
      collapsed = false;
      render();
      return;
    }
    if (target.closest('[data-collapse]')) {
      collapsed = true;
      render();
      return;
    }
    const tabBtn = target.closest<HTMLElement>('[data-tab]');
    if (tabBtn) {
      tab = tabBtn.dataset.tab === 'tickets' ? 'tickets' : 'buy';
      render();
      return;
    }
    if (target.closest('[data-topup]')) {
      balance += 20;
      notice = 'Carteira recarregada em R$ 20,00.';
      render();
      return;
    }
    const buyBtn = target.closest<HTMLElement>('[data-buy]');
    if (buyBtn) {
      const route = ROUTES.find((r) => r.id === buyBtn.dataset.buy);
      if (route) buy(route);
      render();
    }
  });

  /** Refresh only the TVA countdowns, so scrolling and taps are never interrupted. */
  const refreshSchedule = (): void => {
    if (collapsed) return;
    const lines = deps.getTva().lines;
    for (const node of host.querySelectorAll<HTMLElement>('[data-tva-next]')) {
      const line = lines[Number(node.dataset.tvaNext)];
      if (line) node.textContent = departureText(line.next);
    }
  };

  render();
  setInterval(refreshSchedule, 5000);

  return { render };
}

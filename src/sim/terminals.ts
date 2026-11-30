import type { Dock } from './ferries';
import type { Route } from './ferries';
import { serviceFrequency } from './types';

export interface IntegrationTerminal {
  id: number;
  name: string;
  dock: number;
  buses: number;
  riders: number;
  timer: number;
}

const NAMES = ['Terminal Recife Antigo', 'Terminal Beberibe', 'Terminal Capibaribe', 'Terminal Boa Vista'];

/** Canal-side integration terminals: buses feed passengers straight into a ferry dock queue. */
export class IntegrationTerminals {
  readonly terminals: IntegrationTerminal[] = [];

  constructor(
    private readonly docks: Dock[],
    routes: Route[],
  ) {
    const used = new Set<number>();
    for (const route of routes) {
      const dock = route.docks[0];
      if (used.has(dock)) continue;
      used.add(dock);
      this.terminals.push({
        id: this.terminals.length,
        name: NAMES[this.terminals.length % NAMES.length],
        dock,
        buses: 0,
        riders: 0,
        timer: 10 + Math.random() * 30,
      });
    }
  }

  /** `service` scales bus frequency: 0.4 overnight, 1.3 at the evening peak. */
  step(dt: number, service = 1): void {
    const frequency = serviceFrequency(service);
    for (const terminal of this.terminals) {
      terminal.timer -= dt * frequency;
      if (terminal.timer > 0) continue;
      terminal.timer = (35 + Math.random() * 35) / frequency;
      const load = 2 + Math.floor(Math.random() * 5);
      terminal.buses += 1;
      terminal.riders += load;
      const dock = this.docks[terminal.dock];
      if (dock) dock.waiting += load;
    }
  }

  /** Mean scheduled bus interval in seconds for this service level. */
  headwayFor(service = 1): number {
    const frequency = serviceFrequency(service);
    return 43.75 / frequency;
  }

  ridersPerMinute(): number {
    if (this.terminals.length === 0) return 0;
    const total = this.terminals.reduce((sum, t) => sum + t.riders, 0);
    const minutes = Math.max(1 / 60, 1);
    return total / minutes;
  }

  get busCount(): number {
    return this.terminals.reduce((sum, t) => sum + t.buses, 0);
  }
}

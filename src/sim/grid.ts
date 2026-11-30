export interface GridConfig {
  nuclearMW: number;
  solarFarmMW: number;
  solarRoofKW: number;
  batteryMWh: number;
}

export interface GridState {
  hour: number;
  demandMW: number;
  nuclearMW: number;
  solarMW: number;
  batteryMW: number;
  socMWh: number;
  shedMW: number;
}

/** Nuclear is load-following, solar follows the sun, the battery absorbs the rest. */
export class PowerGrid {
  private socMWh: number;
  private shed = 0;

  constructor(private readonly cfg: GridConfig) {
    this.socMWh = cfg.batteryMWh * 0.5;
  }

  irradiance(hour: number): number {
    if (hour <= 6 || hour >= 18) return 0;
    return Math.pow(Math.sin((Math.PI * (hour - 6)) / 12), 0.8);
  }

  private dailyCurve(hour: number): number {
    const morning = Math.exp(-Math.pow(hour - 8, 2) / 6);
    const evening = Math.exp(-Math.pow(hour - 19, 2) / 8);
    return Math.min(1, morning + evening);
  }

  step(dt: number, hour: number, extraLoadMW: number): GridState {
    const sun = this.irradiance(hour);
    const solarMW = this.cfg.solarFarmMW * sun + (this.cfg.solarRoofKW / 1000) * sun;
    const demandMW = 520 + 380 * this.dailyCurve(hour) + extraLoadMW;

    const nuclearMW = Math.min(this.cfg.nuclearMW, demandMW + 40 - solarMW);
    const balance = nuclearMW + solarMW - demandMW;

    let batteryMW = 0;
    if (balance < 0 && this.socMWh > 0) {
      batteryMW = Math.min(-balance, 150);
      this.socMWh = Math.max(0, this.socMWh - (batteryMW * dt) / 3600);
    } else if (balance > 0) {
      batteryMW = -Math.min(balance, 120);
      this.socMWh = Math.min(this.cfg.batteryMWh, this.socMWh + (-batteryMW * dt) / 3600);
    }

    const residual = balance + batteryMW;
    this.shed = residual < 0 ? -residual : 0;
    return {
      hour,
      demandMW,
      nuclearMW,
      solarMW,
      batteryMW,
      socMWh: this.socMWh,
      shedMW: this.shed,
    };
  }

  /** 0.3..1 multiplier for flexible loads while the grid is short. */
  throttle(): number {
    return this.shed <= 0 ? 1 : Math.max(0.3, 1 - this.shed / 200);
  }
}

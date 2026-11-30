import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildCity } from './render/city';
import { Agents } from './render/agents';
import { buildInfrastructure } from './render/infra';
import { SystemMarkers } from './render/systems';
import { HeatmapView } from './render/heatmap';
import { buildTerminals } from './render/terminals';
import { MapLabels, type LabelSpec } from './render/labels';
import { SmartMarkers, type SmartMarkerSpec } from './render/smartMarkers';
import { TangentProjection } from './geo/project';
import { loadDistricts } from './geo/districts';
import { buildGraph } from './geo/graph';
import { SignalSystem } from './sim/signals';
import { Traffic } from './sim/vehicles';
import { Pedestrians } from './sim/pedestrians';
import { DroneFleet, rooftopPads } from './sim/drones';
import { PowerGrid, type GridState } from './sim/grid';
import { FerryService, type Dock } from './sim/ferries';
import { FootHeat } from './sim/heat';
import { IntegrationTerminals } from './sim/terminals';
import { buildWaterbusNetwork } from './sim/waterbus';
import { WaterbusView } from './render/waterbus';
import { mountFilters, type Layers } from './ui/filters';
import { mountTimeSlider } from './ui/timeSlider';
import { mountWidget } from './ui/widget';
import type { OsmCity } from './geo/types';

function need(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`index.html is missing #${id}`);
  return el;
}

const app = need('app');
const hud = need('hud');
const gridPanel = need('grid');
const phone = need('phone');
const filterHost = need('filters');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a2430);
scene.fog = new THREE.Fog(0x1a2430, 3200, 11000);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 1, 30000);
camera.position.set(1600, 1300, 1900);

const controls = new OrbitControls(camera, renderer.domElement);
controls.maxPolarAngle = Math.PI * 0.49;
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.set(0, 0, 0);

const hemi = new THREE.HemisphereLight(0xbcd4ff, 0x2a2f36, 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe9c4, 1.9);
sun.position.set(-900, 1600, 700);
scene.add(sun);

/** Capibaribe dock positions (lon, lat) used when OSM has no ferry terminals. */
const FALLBACK_DOCKS: [number, number][] = [
  [-34.872, -8.062],
  [-34.879, -8.053],
  [-34.887, -8.045],
  [-34.896, -8.035],
];

function pickDocks(data: OsmCity, proj: TangentProjection): Dock[] {
  const candidates = data.terminals.length >= 2 ? data.terminals : FALLBACK_DOCKS;
  const docks: Dock[] = [];
  for (const [lon, lat] of candidates) {
    const pos = proj.toXZ(lon, lat);
    if (docks.some((d) => Math.hypot(d.pos[0] - pos[0], d.pos[1] - pos[1]) < 180)) continue;
    docks.push({ id: docks.length, pos, waiting: 0 });
    if (docks.length >= 4) break;
  }
  if (docks.length < 2) {
    FALLBACK_DOCKS.forEach(([lon, lat], i) => {
      docks.push({ id: i, pos: proj.toXZ(lon, lat), waiting: 0 });
    });
  }
  return docks;
}

function bar(label: string, value: string, fraction: number, color: string): string {
  const w = Math.max(0, Math.min(1, fraction)) * 100;
  return `<div class="row"><span class="lbl">${label}</span><span class="bar"><i style="width:${w.toFixed(
    1,
  )}%;background:${color}"></i></span><span class="val">${value}</span></div>`;
}

function clockString(hour: number): string {
  return `${String(Math.floor(hour)).padStart(2, '0')}:${String(
    Math.floor((hour % 1) * 60),
  ).padStart(2, '0')}`;
}

function headwayText(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  if (seconds < 90) return `${Math.round(seconds)} s`;
  return `${(seconds / 60).toFixed(1).replace('.', ',')} min`;
}

/** Daily demand curve: overnight lull, morning ramp, midday plateau, evening peak. */
function activityAt(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (h < 5) return 0.12;
  if (h < 7) return 0.12 + ((h - 5) / 2) * 0.45;
  if (h < 9) return 0.57 + ((h - 7) / 2) * 0.38;
  if (h < 12) return 0.95 - ((h - 9) / 3) * 0.2;
  if (h < 14) return 0.75 + ((h - 12) / 2) * 0.2;
  if (h < 17) return 0.95 - ((h - 14) / 3) * 0.15;
  if (h < 19) return 0.8 + ((h - 17) / 2) * 0.2;
  if (h < 22) return 1 - ((h - 19) / 3) * 0.55;
  return Math.max(0.12, 0.45 - ((h - 22) / 2) * 0.33);
}

async function load(): Promise<void> {
  hud.textContent = 'fetching OSM extract…';
  const res = await fetch('/osm/city.json');
  if (!res.ok) throw new Error(`osm/city.json -> ${res.status}. Run: npm run fetch`);
  const data = (await res.json()) as OsmCity;

  hud.textContent = 'building city…';
  const proj = new TangentProjection(data.origin[0], data.origin[1]);
  const city = buildCity(data, proj);
  scene.add(city.group);

  const b = city.bounds;
  const centre = new THREE.Vector2((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2);
  const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
  const focus: [number, number] = [
    Math.abs(centre.x) > 0 ? centre.x : 0,
    Math.abs(centre.y) > 0 ? centre.y : 0,
  ];

  const graph = buildGraph(data.roads, proj);
  const signals = new SignalSystem(graph);
  const traffic = new Traffic(graph, signals, 600, focus);
  traffic.spawn(600, span * 0.32);

  const pads = rooftopPads(data.buildings, proj, focus, span * 0.32);
  const drones = new DroneFleet(pads, 40, focus);
  const peds = new Pedestrians(graph, signals, 1400, focus, span * 0.3);

  const docks = pickDocks(data, proj);
  const routes: { docks: number[] }[] = [];
  const perRoute = Math.max(2, Math.ceil(docks.length / 2));
  for (let i = 0; i < docks.length; i += perRoute) {
    const ids = docks.slice(i, i + perRoute).map((d) => d.id);
    if (ids.length >= 2) routes.push({ docks: ids });
  }
  const ferries = new FerryService(docks, routes.length > 0 ? routes : [{ docks: docks.map((d) => d.id) }]);

  // ---- centro foot-traffic heatmap ----
  const districts = await loadDistricts();
  const heat = new FootHeat(districts, proj);
  const heatView = new HeatmapView(heat);
  scene.add(heatView.group);

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const district of heat.districts) {
    for (const ring of district.rings) {
      for (const [x, z] of ring) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, z);
        maxZ = Math.max(maxZ, z);
      }
    }
  }
  const centro: [number, number] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  const centroRadius = Math.max(60, Math.max(maxX - minX, maxZ - minZ) / 2);
  peds.addWalkers(900, centro, centroRadius * 1.4);
  // dense crowds on every street inside the three centro districts, so the
  // heat overlay always has foot traffic to show
  for (const district of heat.districts) peds.addWalkersIn(district.rings, 1500);

  const power = new PowerGrid({
    nuclearMW: 620,
    solarFarmMW: 180,
    solarRoofKW: 42000,
    batteryMWh: 200,
  });

  const nuclearAt: [number, number] = [b.maxX - 900, b.maxZ + 1500];
  const solarAt: [number, number] = [b.minX + 1100, centre.y];
  const infra = buildInfrastructure(nuclearAt, solarAt);
  scene.add(infra.group);

  const markers = new SystemMarkers(signals, pads, docks);
  scene.add(markers.group);

  const terminals = new IntegrationTerminals(docks, routes.length > 0 ? routes : [{ docks: [0, 1] }]);
  const terminalMeshes = buildTerminals(docks, terminals.terminals);
  scene.add(terminalMeshes);

  // fictional waterbus lines drawn along the real river/canal centrelines
  const waterbusNetwork = buildWaterbusNetwork(data.water, proj, 100, focus, 6000);
  const waterbusService = new FerryService(waterbusNetwork.docks, waterbusNetwork.routes);
  const waterbusView = new WaterbusView(waterbusNetwork.lines, waterbusNetwork.docks);
  scene.add(waterbusView.group);

  // ---- hovering 3D markers, one per smart-city asset (always rendered) ----
  const markerSpecs: SmartMarkerSpec[] = [
    { label: 'Usina nuclear · 620 MW', kind: 'energy', x: nuclearAt[0], z: nuclearAt[1], y: 205, color: 0xf5b942 },
    { label: 'Fazenda solar · 180 MW', kind: 'energy', x: solarAt[0], z: solarAt[1], y: 60, color: 0xf5b942 },
    ...docks.map((dock) => ({
      label: 'Cais das barcas',
      kind: 'ferry' as const,
      x: dock.pos[0],
      z: dock.pos[1],
      y: 85,
      color: 0x34d399,
    })),
    ...terminals.terminals.map((terminal) => ({
      label: terminal.name,
      kind: 'terminal' as const,
      x: docks[terminal.dock].pos[0],
      z: docks[terminal.dock].pos[1],
      y: 72,
      color: 0xfb7185,
    })),
    ...waterbusNetwork.docks
      .filter((pier) => !docks.some((d) => Math.hypot(d.pos[0] - pier.pos[0], d.pos[1] - pier.pos[1]) < 60))
      .map((pier) => ({
        label: 'Estação TVA',
        kind: 'waterbus' as const,
        x: pier.pos[0],
        z: pier.pos[1],
        y: 48,
        color: 0x38bdf8,
      })),
  ];
  const smartMarkers = new SmartMarkers(markerSpecs);
  scene.add(smartMarkers.group);

  // ---- map labels: district names plus the highlighted smart assets ----
  const districtLabels: LabelSpec[] = heat.districts.map((district) => {
    let sx = 0;
    let sz = 0;
    let n = 0;
    for (const ring of district.rings) {
      for (const [x, z] of ring) {
        sx += x;
        sz += z;
        n += 1;
      }
    }
    return {
      text: district.name,
      x: n > 0 ? sx / n : centro[0],
      z: n > 0 ? sz / n : centro[1],
      color: '#ffd166',
      size: 210,
    };
  });

  // a spread-out subset of rooftop pads so the charging network is named without clutter
  const namedPads: typeof pads = [];
  for (const pad of pads) {
    if (namedPads.length >= 8) break;
    if (namedPads.every((p) => Math.hypot(p.pos[0] - pad.pos[0], p.pos[1] - pad.pos[1]) > 520)) {
      namedPads.push(pad);
    }
  }

  const labels = new MapLabels([
    ...districtLabels,
    { text: 'Usina nuclear · 620 MW', x: nuclearAt[0], z: nuclearAt[1], color: '#f5b942', size: 240 },
    { text: 'Fazenda solar · 180 MW', x: solarAt[0], z: solarAt[1], color: '#f5b942', size: 220 },
    { text: 'Cais das barcas', x: docks[0].pos[0], z: docks[0].pos[1], color: '#34d399', size: 180 },
    ...namedPads.map((pad) => ({
      text: 'Recarga de drones',
      x: pad.pos[0],
      z: pad.pos[1],
      y: pad.y + 24,
      color: '#a78bfa',
      size: 130,
    })),
    ...terminals.terminals.map((terminal) => ({
      text: terminal.name,
      x: docks[terminal.dock].pos[0],
      z: docks[terminal.dock].pos[1],
      y: 62,
      color: '#fb7185',
      size: 150,
    })),
    ...waterbusNetwork.docks.slice(0, 2).map((pier) => ({
      text: 'Estação TVA',
      x: pier.pos[0],
      z: pier.pos[1],
      y: 36,
      color: '#38bdf8',
      size: 130,
    })),
  ]);
  scene.add(labels.group);

  const agents = new Agents(600, drones.drones.length, peds.pool.length, ferries.ferries.length + 6);
  scene.add(agents.group);

  // ---- layer filters ----
  const layers: Layers = {
    base: true,
    vehicles: true,
    traffic: true,
    drones: true,
    energy: true,
    ferries: true,
    terminals: true,
    waterbus: true,
    heat: true,
  };
  const applyLayers = (): void => {
    city.group.visible = layers.base;
    agents.vehiclesGroup.visible = layers.vehicles;
    agents.pedsGroup.visible = layers.traffic;
    markers.signalsGroup.visible = layers.traffic;
    agents.dronesGroup.visible = layers.drones;
    markers.dronesGroup.visible = layers.drones;
    infra.group.visible = layers.energy;
    agents.ferriesGroup.visible = layers.ferries;
    markers.ferriesGroup.visible = layers.ferries;
    terminalMeshes.visible = layers.terminals;
    waterbusView.group.visible = layers.waterbus;
    heatView.group.visible = layers.heat;
  };
  mountFilters(filterHost, layers, applyLayers);
  applyLayers();

  controls.target.set(focus[0], 0, focus[1]);
  camera.position.set(focus[0] + span * 0.18, span * 0.16, focus[1] + span * 0.2);
  controls.update();

  hud.textContent = [
    `${city.stats.roads.toLocaleString()} road ways · ${city.stats.buildings.toLocaleString()} buildings`,
    `${graph.lanes.length.toLocaleString()} lanes · ${signals.controllers.length.toLocaleString()} signals`,
    `heat cells ${heat.cells.length} over ${districts.map((d) => d.name).join(', ')}`,
    `terminals ${terminals.terminals.length} · built in ${city.stats.ms.toFixed(0)} ms`,
  ].join('\n');

  let simTime = 0;
  let hourNow = 10;
  let gridState: GridState = power.step(0, hourNow, 0);
  let hudTimer = 0;
  let pvTimer = 0;
  let heatTimer = 0;
  let adaptTimer = 0;
  const pedPoints: [number, number][] = [];

  let transitFactor = 0.4 + 0.85 * activityAt(hourNow);

  mountWidget(phone, {
    onBuyFerry: (routeIndex) => {
      const route = routes[routeIndex];
      if (route) docks[route.docks[0]].waiting += 1;
    },
    getStats: () => ({
      clock: clockString(hourNow),
      vehicles: traffic.active,
      drones: drones.drones.length,
      charging: drones.charging,
      passengers: Math.round(ferries.ferries.reduce((sum, f) => sum + f.onboard, 0)),
    }),
    getTerminals: () => ({
      count: terminals.terminals.length,
      buses: terminals.busCount,
      riders: terminals.terminals.reduce((sum, t) => sum + t.riders, 0),
    }),
    getTva: () => ({
      lines: waterbusNetwork.lines.map((line, i) => ({
        name: line.name,
        next: waterbusService.nextDeparture(i, transitFactor),
      })),
    }),
  });

  const clock = new THREE.Clock();
  let manualHour: number | null = null;
  const timeSlider = mountTimeSlider(
    need('time'),
    hourNow,
    (hour) => {
      manualHour = hour;
    },
    () => {
      manualHour = null;
    },
  );
  const STEP = 1 / 30;
  let accumulator = 0;

  const render = (): void => {
    const dt = Math.min(clock.getDelta(), 0.2);
    accumulator += dt;

    while (accumulator >= STEP) {
      simTime += STEP;
      // advance the clock before stepping so transit timetables never lag a frame
      hourNow = manualHour ?? (10 + simTime / 60) % 24;
      transitFactor = 0.4 + 0.85 * activityAt(hourNow);
      signals.step(STEP);
      traffic.step(STEP);
      peds.step(STEP);
      drones.step(STEP, power.throttle());
      ferries.step(STEP, transitFactor);
      waterbusService.step(STEP, transitFactor);
      terminals.step(STEP, transitFactor);
      accumulator -= STEP;
    }

    const chargeLoad = (drones.charging * 3.2 + ferries.ferries.length * 40) / 1000;
    gridState = power.step(dt, hourNow, chargeLoad);

    markers.update();

    // adaptive signal timing from live foot traffic (waiting + walkers nearby)
    adaptTimer += dt;
    if (adaptTimer > 0.5) {
      adaptTimer = 0;
      const CELL = 50;
      const buckets = new Map<string, { x: number; z: number }[]>();
      const buf: [number, number] = [0, 0];
      for (let i = 0; i < peds.active; i++) {
        const ped = peds.pool[i];
        peds.position(ped, buf);
        const key = `${Math.floor(buf[0] / CELL)}:${Math.floor(buf[1] / CELL)}`;
        const list = buckets.get(key);
        if (list) list.push({ x: buf[0], z: buf[1] });
        else buckets.set(key, [{ x: buf[0], z: buf[1] }]);
      }

      const demand = new Map<number, number>();
      for (let i = 0; i < peds.active; i++) {
        const ped = peds.pool[i];
        if (ped.state !== 'wait') continue;
        const controller = signals.controllerForLane(ped.lane);
        if (controller) demand.set(controller.id, (demand.get(controller.id) ?? 0) + 2);
      }

      for (const controller of signals.controllers) {
        const cx = Math.floor(controller.pos[0] / CELL);
        const cz = Math.floor(controller.pos[1] / CELL);
        let near = 0;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            const list = buckets.get(`${cx + dx}:${cz + dz}`);
            if (!list) continue;
            for (const p of list) {
              if (Math.hypot(p.x - controller.pos[0], p.z - controller.pos[1]) < 55) near++;
            }
          }
        }
        if (near > 0) demand.set(controller.id, (demand.get(controller.id) ?? 0) + near);
      }

      signals.setPedDemand(demand);
    }

    // heatmap sampling
    heatTimer += dt;
    if (heatTimer > 0.3) {
      heatTimer = 0;
      if (layers.heat) {
        pedPoints.length = 0;
        for (let i = 0; i < peds.active; i++) {
          const ped = peds.pool[i];
          const p: [number, number] = [0, 0];
          peds.position(ped, p);
          pedPoints.push(p);
        }
        heat.update(pedPoints);
        heatView.refresh();
      }
    }

    pvTimer += dt;
    if (pvTimer > 0.25) {
      pvTimer = 0;
      const sunFactor = power.irradiance(hourNow);
      city.setPv(sunFactor);
      infra.setSolar(sunFactor);
      sun.intensity = 0.25 + 1.75 * sunFactor;
      hemi.intensity = 0.45 + 0.9 * sunFactor;
      // sky, fog and lights follow the hour, so the slider changes mood and contrast
      const sky = new THREE.Color().setHSL(0.58, 0.28, 0.07 + 0.16 * sunFactor);
      scene.background = sky;
      if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(sky);

      // cars and walkers both follow the daily demand curve
      const activity = activityAt(hourNow);
      traffic.setDemand(activity);
      peds.setDemand(activity);
      ferries.setService(transitFactor);
      waterbusService.setService(transitFactor);
      timeSlider.sync(hourNow);
    }

    agents.update(traffic, drones, peds, ferries);
    waterbusView.update(waterbusService);
    smartMarkers.update(simTime);

    hudTimer += dt;
    if (hudTimer > 0.25) {
      hudTimer = 0;
      const g = gridState;
      gridPanel.innerHTML = [
        `<div class="row"><span class="lbl">relógio</span><span class="val">${clockString(hourNow)}</span></div>`,
        bar('demanda', `${g.demandMW.toFixed(0)} MW`, g.demandMW / 1000, '#e0a458'),
        bar('nuclear', `${g.nuclearMW.toFixed(0)} MW`, g.nuclearMW / 1000, '#8fd0a8'),
        bar('solar', `${g.solarMW.toFixed(0)} MW`, g.solarMW / 1000, '#f2d06b'),
        bar('bateria', `${g.socMWh.toFixed(0)} MWh`, g.socMWh / 200, '#7fb3e8'),
        g.shedMW > 0
          ? `<div style="color:#ff8f7a">corte de carga ${g.shedMW.toFixed(0)} MW · carregadores limitados a ${(
              power.throttle() * 100
            ).toFixed(0)}%</div>`
          : '<div style="color:#8fd0a8">malha equilibrada</div>',
        `<div style="color:#8fa6b8">nuclear 620 MW seguindo a carga · solar 180 MW usina + 42 MW telhados</div>`,
      ].join('');
      const suspendedTvaLines =
        waterbusService.routes.length - new Set(waterbusService.ferries.map((f) => f.route)).size;
      hud.textContent = [
        `${traffic.active}/${traffic.fleetSize} veículos da frota · ${peds.active} pedestres`,
        `TVA: ${waterbusService.ferries.length} barcos · barco a cada ${headwayText(
          waterbusService.headway(transitFactor),
        )} por estação${suspendedTvaLines > 0 ? ` · ${suspendedTvaLines} linhas suspensas` : ''}`,
        `balsas: ${ferries.ferries.length} barcos · barco a cada ${headwayText(
          ferries.headway(transitFactor),
        )}`,
        `ônibus a cada ${headwayText(terminals.headwayFor(transitFactor))} nos terminais`,
        `${signals.adaptiveCount()} semáforos com prioridade a pedestres · ${signals.greenCount()} verdes`,
        layers.heat
          ? `calor de pedestres: ${heat.activePeople} caminhantes · pico ${heat.peak}/${heat.peakDistrict}`
          : 'calor de pedestres: desligado (ligue “Mapa de Calor de Pedestres · centro”)',
        `${terminals.terminals.length} terminais de integração · ${terminals.busCount} ônibus chegando`,
        `TVA ${waterbusNetwork.lines.length} linhas · ${waterbusNetwork.docks.length} estações`,
        `TVA passageiros ${waterbusService.ferries.reduce((sum, f) => sum + Math.round(f.onboard), 0)}`,
        `${smartMarkers.count} marcadores 3D`,
        `${heat.cells.length} células de calor`,
        `balsas ${ferries.ferries.map((f) => `${Math.round(f.onboard)} passageiros`).join('/')} · atracadouros ${docks.length}`,
        `drones ${drones.drones.length} (${drones.charging} carregando) · simulação ${simTime.toFixed(0)} s`,
      ].join('\n');
    }

    controls.update();
    renderer.render(scene, camera);
  };

  renderer.setAnimationLoop(render);

  // debug hook for tooling / console inspection
  (window as unknown as { recife: unknown }).recife = {
    scene,
    camera,
    renderer,
    graph,
    signals,
    traffic,
    peds,
    drones,
    ferries,
    power,
    markers,
    layers,
    heat,
    heatView,
    terminals,
    waterbusNetwork,
    waterbusService,
    waterbusView,
    smartMarkers,
    labels,
    centro,
    setHour: (hour: number | null): void => {
      manualHour = hour;
    },
    transit: (): number => transitFactor,
  };
}

load().catch((err: unknown) => {
  hud.textContent = `failed: ${String(err)}\nRun: npm run fetch`;
  console.error(err);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

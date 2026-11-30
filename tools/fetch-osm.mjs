import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ENDPOINT = 'https://overpass-api.de/api/interpreter';
const ORIGIN = [-8.0578, -34.8829]; // Recife centre as [lat, lon]
const AREA = '["name"="Recife"]["boundary"="administrative"]["admin_level"="8"]';
const PAUSE_MS = 10000;
const OUT_DIR = fileURLToPath(new URL('../public/osm/', import.meta.url));
const OUT_FILE = fileURLToPath(new URL('../public/osm/city.json', import.meta.url));

const LAYERS = [
  { name: 'roads', selectors: ['way["highway"]'] },
  { name: 'water', selectors: ['way["waterway"~"river|canal"]', 'way["natural"="water"]'] },
  {
    name: 'landuse',
    selectors: ['way["landuse"~"residential|commercial|industrial|farmland"]', 'way["leisure"="park"]'],
  },
  { name: 'buildings', selectors: ['way["building"]'] },
  { name: 'terminals', selectors: ['node["amenity"="ferry_terminal"]'] },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function buildQuery(selectors) {
  const body = selectors.map((s) => `  ${s}(area.city);`).join('\n');
  return `[out:json][timeout:240];\narea${AREA}->.city;\n(\n${body}\n);\nout geom qt;`;
}

async function overpass(selectors, attempt = 1) {
  process.stdout.write(`overpass attempt ${attempt}… `);
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'user-agent': 'recife-smart-city/0.1 (local development)',
    },
    body: new URLSearchParams({ data: buildQuery(selectors) }),
  });
  if (!res.ok) {
    console.log(`${res.status} ${res.statusText}`);
    if (attempt < 4) {
      await sleep(15000 * attempt);
      return overpass(selectors, attempt + 1);
    }
    throw new Error(`overpass ${res.status} ${res.statusText}`);
  }
  const json = await res.json();
  console.log(`${json.elements.length} elements`);
  return json.elements;
}

const round = (n) => Math.round(n * 1e6) / 1e6;
const ring = (el) => (el.geometry ?? []).map((p) => [round(p.lon), round(p.lat)]);

function height(tags = {}) {
  const raw = tags.height ?? tags['building:levels'];
  if (raw != null) {
    const n = parseFloat(String(raw).replace(',', '.'));
    if (Number.isFinite(n)) return tags.height != null ? n : n * 3;
  }
  return 8;
}

const city = { origin: ORIGIN, roads: [], water: [], landuse: [], buildings: [], terminals: [] };

for (const layer of LAYERS) {
  process.stdout.write(`fetching ${layer.name}… `);
  const elements = await overpass(layer.selectors);
  let kept = 0;

  for (const el of elements) {
    if (layer.name === 'terminals') {
      if (el.type === 'node' && Number.isFinite(el.lon) && Number.isFinite(el.lat)) {
        city.terminals.push([round(el.lon), round(el.lat)]);
        kept++;
      }
      continue;
    }
    if (el.type !== 'way' || !el.geometry || el.geometry.length < 2) continue;
    const t = el.tags ?? {};
    if (layer.name === 'roads') {
      city.roads.push({
        k: t.highway,
        w: t.oneway === 'yes' || t.oneway === '1' ? 1 : undefined,
        s: t.maxspeed ? parseFloat(t.maxspeed) : undefined,
        g: ring(el),
      });
    } else if (layer.name === 'water') {
      city.water.push({ k: t.waterway ?? t.natural ?? 'water', g: ring(el) });
    } else if (layer.name === 'landuse') {
      city.landuse.push({ k: t.landuse ?? t.leisure ?? 'park', g: ring(el) });
    } else {
      const g = ring(el);
      if (g.length < 4) continue;
      city.buildings.push({ h: height(t), g });
    }
    kept++;
  }
  console.log(`${kept} kept`);
  await sleep(PAUSE_MS);
}

await mkdir(OUT_DIR, { recursive: true });
const json = JSON.stringify(city);
await writeFile(OUT_FILE, json);
console.log(`wrote ${OUT_FILE} — ${(json.length / 1e6).toFixed(1)} MB`);
console.log(
  `roads ${city.roads.length} · water ${city.water.length} · landuse ${city.landuse.length} · buildings ${city.buildings.length} · terminals ${city.terminals.length}`,
);

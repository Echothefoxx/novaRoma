import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ENDPOINT = 'https://overpass-api.de/api/interpreter';
const AREA = '["name"="Recife"]["boundary"="administrative"]["admin_level"="8"]';
const NAMES = ['Santo Antônio', 'Santo Amaro', 'São José'];
const OUT_DIR = fileURLToPath(new URL('../public/osm/', import.meta.url));
const OUT_FILE = fileURLToPath(new URL('../public/osm/districts.json', import.meta.url));

const QUERY = `[out:json][timeout:180];
area${AREA}->.city;
(
  relation["boundary"="administrative"]["admin_level"="10"]["name"~"^(${NAMES.join('|')})$"](area.city);
);
out geom;`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round = (n) => Math.round(n * 1e7) / 1e7;

async function overpass(attempt = 1) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'user-agent': 'recife-smart-city/0.1 (local development)',
    },
    body: new URLSearchParams({ data: QUERY }),
  });
  if (!res.ok) {
    if (attempt < 3) {
      await sleep(15000 * attempt);
      return overpass(attempt + 1);
    }
    throw new Error(`overpass ${res.status} ${res.statusText}`);
  }
  return (await res.json()).elements;
}

const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;

/** Chain relation member ways into closed rings. */
function stitch(segments) {
  const rest = segments.filter((s) => s.length >= 2).map((s) => s.slice());
  const rings = [];
  while (rest.length > 0) {
    let ring = rest.shift();
    let extended = true;
    while (extended) {
      extended = false;
      for (let i = 0; i < rest.length; i++) {
        const s = rest[i];
        if (same(ring[ring.length - 1], s[0])) {
          ring = ring.concat(s.slice(1));
        } else if (same(ring[ring.length - 1], s[s.length - 1])) {
          ring = ring.concat(s.slice(0, -1).reverse());
        } else if (same(ring[0], s[s.length - 1])) {
          ring = s.slice(0, -1).concat(ring);
        } else if (same(ring[0], s[0])) {
          ring = s.slice(1).reverse().concat(ring);
        } else {
          continue;
        }
        rest.splice(i, 1);
        extended = true;
        break;
      }
    }
    if (ring.length >= 4) rings.push(ring);
  }
  return rings;
}

const elements = await overpass();
const districts = [];

for (const el of elements) {
  if (el.type !== 'relation') continue;
  const outer = (el.members ?? [])
    .filter((m) => m.type === 'way' && m.role !== 'inner' && Array.isArray(m.geometry))
    .map((m) => m.geometry.map((p) => [round(p.lon), round(p.lat)]));
  const rings = stitch(outer);
  console.log(`${el.tags?.name ?? el.id}: ${outer.length} ways -> ${rings.length} rings`);
  if (rings.length > 0) districts.push({ name: el.tags?.name ?? 'unknown', rings });
}

await mkdir(OUT_DIR, { recursive: true });
await writeFile(OUT_FILE, JSON.stringify({ districts }));
console.log(`wrote ${OUT_FILE} — ${districts.length} districts`);
